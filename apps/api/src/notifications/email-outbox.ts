import type { SellerDetails } from '@desert-web/shared';
import { Inject, Injectable, Logger, type OnApplicationShutdown, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { EMAIL_SENDER, type EmailMessage, type EmailSender } from './email-sender';
import type { RenderedEmail } from './email-parts';

/** How long at most to wait for unsent emails when stopping the application (Railway SIGTERM). */
const SHUTDOWN_WAIT_MS = 10_000;

/** What every email needs: who it is sent to and who to reply to. */
export interface EmailRecipientData {
  customer: { email: string };
  seller: SellerDetails;
}

export interface PlannedEmail<D> {
  template: string;
  audience: 'customer' | 'seller';
  render: (data: D) => RenderedEmail;
  /** Resend idempotency key, e.g. `order-created/<id>`. */
  idempotencyKey: string;
}

/**
 * Sends emails in the background (for orders and special orders). Called only AFTER a successful
 * DB operation and never throws: the HTTP response does not wait for Resend, and a failed
 * email is only logged (record ID, template, Resend error).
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
   * Schedules emails in the background. `ref` ends up in the logs ("order <id>", "special order <id>"),
   * `load` loads the template data only when there is something to send.
   */
  dispatch<D extends EmailRecipientData>(
    ref: string,
    planned: PlannedEmail<D>[],
    load: () => Promise<D>,
  ): void {
    const task = this.run(ref, planned, load)
      .catch((error: unknown) => {
        // run() catches each email's errors itself; here only unexpected ones (e.g. a DB read).
        this.logger.error(`Emails failed (${ref}): ${describeError(error)}`);
      })
      .finally(() => this.pending.delete(task));
    this.pending.add(task);
  }

  /**
   * Whether customer emails are really sent: enabled (CUSTOMER_EMAILS_ENABLED) and there is a sender
   * (RESEND_API_KEY). The same conditions under which run() and deliver() send an email to
   * the customer; announced publicly via GET /shop-info (customerEmails).
   */
  customerEmailsSent(): boolean {
    return this.customerEmailsEnabled && this.activeSender() !== null;
  }

  /** For tests and shutdown: waits until all emails being sent in the background are processed. */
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
    // Without a key no emails are sent; in development we show them in the log, elsewhere we stay silent (warning at startup).
    if (!this.activeSender() && this.nodeEnv !== 'development') return;

    const data = await load();
    for (const email of emails) {
      const rendered = email.render(data);
      const message: EmailMessage = {
        from: this.from,
        to: email.audience === 'customer' ? data.customer.email : this.sellerEmail!,
        // The seller's email from settings; while it is empty, no Reply-To is set for the customer.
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

  /** A sender only when RESEND_API_KEY is set. */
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
