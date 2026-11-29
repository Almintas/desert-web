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
    SettingsModule, // seller details and pickup for emails
  ],
  providers: [
    EmailOutbox,
    OrderNotificationsService,
    SpecialOrderNotificationsService,
    {
      // Without RESEND_API_KEY there is no sender (null): no emails are sent. Tests replace
      // this provider with InMemoryEmailSender.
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
