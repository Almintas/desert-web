import type { ShopInfoDto } from '@desert-web/shared';
import { Controller, Get } from '@nestjs/common';
import { EmailOutbox } from '../notifications/email-outbox';
import { SettingsService } from './settings.service';

/**
 * Public shop info and pickup (footer, privacy page, order form,
 * home page). No authentication: returns only the public fields, not all settings.
 * `customerEmails` is set from the environment (EmailOutbox), not from settings.
 */
@Controller('shop-info')
export class ShopInfoController {
  constructor(
    private readonly settings: SettingsService,
    private readonly outbox: EmailOutbox,
  ) {}

  @Get()
  async get(): Promise<ShopInfoDto> {
    return {
      ...(await this.settings.shopInfo()),
      customerEmails: this.outbox.customerEmailsSent(),
    };
  }
}
