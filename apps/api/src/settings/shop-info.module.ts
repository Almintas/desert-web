import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from './settings.module';
import { ShopInfoController } from './shop-info.controller';

/**
 * Viešas GET /shop-info. Atskiras modulis, nes jam reikia ir nustatymų, ir laiškų būsenos
 * (EmailOutbox), o NotificationsModule pats priklauso nuo SettingsModule.
 */
@Module({
  imports: [SettingsModule, NotificationsModule],
  controllers: [ShopInfoController],
})
export class ShopInfoModule {}
