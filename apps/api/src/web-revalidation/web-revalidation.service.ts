import type { WebCacheTag } from '@desert-web/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { WEB_REVALIDATE_CLIENT, type WebRevalidateClient } from './web-revalidation.client';

/**
 * After admin changes tells the web site to clear its cache (windows, items,
 * settings), so customers see the new data immediately rather than after 15–60 s.
 *
 * Never throws: without WEB_URL or INTERNAL_API_SECRET it does nothing, and a web error or
 * no response (at most WEB_REVALIDATE_TIMEOUT_MS) is only logged. The site then
 * refreshes on its own when the cache time runs out.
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
