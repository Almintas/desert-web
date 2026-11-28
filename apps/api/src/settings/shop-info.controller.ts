import type { ShopInfoDto } from '@desert-web/shared';
import { Controller, Get } from '@nestjs/common';
import { EmailOutbox } from '../notifications/email-outbox';
import { SettingsService } from './settings.service';

/**
 * Vieša parduotuvės informacija ir atsiėmimas (poraštė, privatumo puslapis, užsakymo forma,
 * pagrindinis puslapis). Be autentifikacijos: grąžina tik viešus laukus, ne visus nustatymus.
 * `customerEmails` nustatoma iš aplinkos (EmailOutbox), ne iš nustatymų.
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
