import type { WebCacheTag } from '@desert-web/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { WEB_REVALIDATE_CLIENT, type WebRevalidateClient } from './web-revalidation.client';

/**
 * Po admin pakeitimų praneša web svetainei, kad išvalytų talpyklą (langai, prekės,
 * nustatymai), ir pirkėjai naujus duomenis matytų iškart, o ne po 15–60 s.
 *
 * Niekada nemeta klaidos: be WEB_URL ar INTERNAL_API_SECRET nieko nedaro, o web klaida ar
 * neatsakymas (ilgiausiai WEB_REVALIDATE_TIMEOUT_MS) tik įrašomas į logą. Svetainė tada
 * atsinaujina pati, kai baigiasi talpinimo laikas.
 */
@Injectable()
export class WebRevalidationService {
  private readonly logger = new Logger(WebRevalidationService.name);
  private readonly webUrl: string | undefined;
  private readonly secret: string | undefined;

  constructor(
    config: ConfigService<Env, true>,
    @Inject(WEB_REVALIDATE_CLIENT) private readonly client: WebRevalidateClient,
  ) {
    this.webUrl = config.get('WEB_URL', { infer: true });
    this.secret = config.get('INTERNAL_API_SECRET', { infer: true });
  }

  async revalidate(tags: readonly WebCacheTag[]): Promise<void> {
    if (!this.webUrl || !this.secret || tags.length === 0) return;
    try {
      await this.client({ webUrl: this.webUrl, secret: this.secret, tags: [...new Set(tags)] });
    } catch (error) {
      this.logger.warn(
        `Web cache revalidation failed (${tags.join(', ')}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
