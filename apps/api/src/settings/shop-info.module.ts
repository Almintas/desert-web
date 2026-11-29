import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from './settings.module';
import { ShopInfoController } from './shop-info.controller';

/**
 * Public GET /shop-info. A separate module because it needs both the settings and the email status
 * (EmailOutbox), and NotificationsModule itself depends on SettingsModule.
 */
@Module({
  imports: [SettingsModule, NotificationsModule],
  controllers: [ShopInfoController],
})
export class ShopInfoModule {}
