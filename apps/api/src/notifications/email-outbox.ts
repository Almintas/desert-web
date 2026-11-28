import type { SellerDetails } from '@desert-web/shared';
import { Inject, Injectable, Logger, type OnApplicationShutdown, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { EMAIL_SENDER, type EmailMessage, type EmailSender } from './email-sender';
import type { RenderedEmail } from './email-parts';

/** Kiek ilgiausiai laukti neišsiųstų laiškų stabdant aplikaciją (Railway SIGTERM). */
const SHUTDOWN_WAIT_MS = 10_000;

/** Ko reikia bet kuriam laiškui: kam jis siunčiamas ir kam atsakyti. */
export interface EmailRecipientData {
  customer: { email: string };
  seller: SellerDetails;
}

export interface PlannedEmail<D> {
  template: string;
  audience: 'customer' | 'seller';
  render: (data: D) => RenderedEmail;
  /** Resend idempotency key, pvz., `order-created/<id>`. */
  idempotencyKey: string;
}

/**
 * Laiškų siuntimas fone (užsakymams ir specialiems užsakymams). Kviečiama tik PO sėkmingos
 * DB operacijos ir niekada nemeta klaidų: HTTP atsakymas Resend nelaukia, o nepavykęs
 * laiškas tik užrašomas į logą (įrašo ID, šablonas, Resend klaida).
 */
@Injectable()
export class EmailOutbox implements OnApplicationShutdown {
  private readonly logger = new Logger(EmailOutbox.name);
  private readonly pending = new Set<Promise<void>>();

  private readonly nodeEnv: Env['NODE_ENV'];
  private readonly apiKeySet: boolean;
  private readonly from: string;
  private readonly sellerEmail: string | undefined;
  private readonly customerEmailsEnabled: boolean;

  constructor(
    config: ConfigService<Env, true>,
    @Optional() @Inject(EMAIL_SENDER) private readonly sender: EmailSender | null,
  ) {
    this.nodeEnv = config.get('NODE_ENV', { infer: true });
    this.apiKeySet = config.get('RESEND_API_KEY', { infer: true }) !== undefined;
    this.from = config.get('RESEND_FROM_EMAIL', { infer: true });
    this.sellerEmail = config.get('ORDER_NOTIFY_EMAIL', { infer: true });
    this.customerEmailsEnabled = config.get('CUSTOMER_EMAILS_ENABLED', { infer: true });

    if (this.nodeEnv === 'production') {
      if (!this.apiKeySet) {
        this.logger.warn('RESEND_API_KEY is not set: no order emails will be sent.');
      } else if (!this.sellerEmail) {
        this.logger.warn('ORDER_NOTIFY_EMAIL is not set: seller new-order emails are disabled.');
      }
      if (this.apiKeySet && !this.customerEmailsEnabled) {
        this.logger.log('Customer emails are disabled (CUSTOMER_EMAILS_ENABLED=false).');
      }
    }
  }

  /**
   * Suplanuoja laiškus fone. `ref` atsiduria loguose („order <id>“, „special order <id>“),
   * `load` užkrauna šablonų duomenis tik tada, kai yra ką siųsti.
   */
  dispatch<D extends EmailRecipientData>(
    ref: string,
    planned: PlannedEmail<D>[],
    load: () => Promise<D>,
  ): void {
    const task = this.run(ref, planned, load)
      .catch((error: unknown) => {
        // run() pats gaudo kiekvieno laiško klaidas; čia tik netikėtos (pvz., DB skaitymas).
        this.logger.error(`Emails failed (${ref}): ${describeError(error)}`);
      })
      .finally(() => this.pending.delete(task));
    this.pending.add(task);
  }

  /**
   * Ar pirkėjų laiškai tikrai siunčiami: įjungti (CUSTOMER_EMAILS_ENABLED) ir yra siuntėjas
   * (RESEND_API_KEY). Tos pačios sąlygos, pagal kurias run() ir deliver() siunčia laišką
   * pirkėjui; viešai skelbiama per GET /shop-info (customerEmails).
   */
  customerEmailsSent(): boolean {
    return this.customerEmailsEnabled && this.activeSender() !== null;
  }

  /** Testams ir sustabdymui: palaukia, kol bus apdoroti visi fone siunčiami laiškai. */
  async whenIdle(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.pending.size === 0) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      this.whenIdle(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, SHUTDOWN_WAIT_MS);
      }),
    ]);
    clearTimeout(timer);
  }

  private async run<D extends EmailRecipientData>(
    ref: string,
    planned: PlannedEmail<D>[],
    load: () => Promise<D>,
  ): Promise<void> {
    const emails = planned.filter((email) => {
      if (email.audience === 'customer' && !this.customerEmailsEnabled) {
        this.logger.debug(
          `Email skipped (${ref}, template ${email.template}): customer emails disabled.`,
        );
        return false;
      }
      if (email.audience === 'seller' && !this.sellerEmail) {
        this.logger.debug(
          `Email skipped (${ref}, template ${email.template}): ORDER_NOTIFY_EMAIL not set.`,
        );
        return false;
      }
      return true;
    });
    if (emails.length === 0) return;
    // Be rakto laiškai nesiunčiami; vystant juos parodom loge, kitur tylim (įspėjimas paleidžiant).
    if (!this.activeSender() && this.nodeEnv !== 'development') return;

    const data = await load();
    for (const email of emails) {
      const rendered = email.render(data);
      const message: EmailMessage = {
        from: this.from,
        to: email.audience === 'customer' ? data.customer.email : this.sellerEmail!,
        // Pardavėjo el. paštas iš nustatymų; kol jis tuščias, pirkėjui Reply-To nenustatomas.
        replyTo:
          email.audience === 'customer' ? data.seller.email || undefined : data.customer.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: email.idempotencyKey,
      };
      await this.deliver(ref, email.template, message);
    }
  }

  /** Siuntėjas tik tada, kai nustatytas RESEND_API_KEY. */
  private activeSender(): EmailSender | null {
    return this.apiKeySet ? this.sender : null;
  }

  private async deliver(ref: string, template: string, message: EmailMessage) {
    const sender = this.activeSender();
    if (!sender) {
      this.logger.log(
        `RESEND_API_KEY not set, email not sent (${ref}, template ${template}).\n` +
          `To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}`,
      );
      return;
    }
    try {
      await sender.send(message);
      this.logger.log(`Email sent (${ref}, template ${template}).`);
    } catch (error) {
      this.logger.error(`Email failed (${ref}, template ${template}): ${describeError(error)}`);
    }
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    const extra = error as Error & { code?: string; statusCode?: number | null };
    const meta = [extra.code, extra.statusCode].filter((v) => v !== undefined && v !== null);
    return `${error.name}${meta.length ? ` (${meta.join(', ')})` : ''}: ${error.message}`;
  }
  return String(error);
}
