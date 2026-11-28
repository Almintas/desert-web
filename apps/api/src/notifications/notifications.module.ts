import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import type { Env } from '../config/env';
import { SettingsModule } from '../settings/settings.module';
import { EmailOutbox } from './email-outbox';
import { EMAIL_SENDER, type EmailSender } from './email-sender';
import { OrderNotificationsService } from './order-notifications.service';
import { ResendEmailSender } from './resend-email-sender';
import { SpecialOrderNotificationsService } from './special-order-notifications.service';

@Module({
  imports: [
    SettingsModule, // pardavėjo duomenys ir atsiėmimas laiškams
  ],
  providers: [
    EmailOutbox,
    OrderNotificationsService,
    SpecialOrderNotificationsService,
    {
      // Be RESEND_API_KEY siuntėjo nėra (null): laiškai nesiunčiami. Testai pakeičia
      // šį providerį InMemoryEmailSender.
      provide: EMAIL_SENDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): EmailSender | null => {
        const apiKey = config.get('RESEND_API_KEY', { infer: true });
        return apiKey ? new ResendEmailSender(new Resend(apiKey)) : null;
      },
    },
  ],
  exports: [EmailOutbox, OrderNotificationsService, SpecialOrderNotificationsService],
})
export class NotificationsModule {}
