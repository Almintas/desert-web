import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminAuthModule } from './admin-auth/admin-auth.module';
import { AdminOrdersModule } from './admin-orders/admin-orders.module';
import { AdminProductsModule } from './admin-products/admin-products.module';
import { AdminSaleWindowsModule } from './admin-sale-windows/admin-sale-windows.module';
import { AdminSpecialOrdersModule } from './admin-special-orders/admin-special-orders.module';
import { type Env, validateEnv } from './config/env';
import { HealthModule } from './health/health.module';
import { OrdersModule } from './orders/orders.module';
import { ProductImagesModule } from './product-images/product-images.module';
import { ProductsModule } from './products/products.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { SaleWindowsModule } from './sale-windows/sale-windows.module';
import { SettingsModule } from './settings/settings.module';
import { ShopInfoModule } from './settings/shop-info.module';
import { SpecialOrdersModule } from './special-orders/special-orders.module';
import { WebRevalidationModule } from './web-revalidation/web-revalidation.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
        dbName: config.get('MONGODB_DB_NAME', { infer: true }),
        // Indexes are created automatically only in development; in production we create them deliberately.
        autoIndex: config.get('NODE_ENV', { infer: true }) !== 'production',
      }),
    }),
    RateLimitModule,
    WebRevalidationModule,
    HealthModule,
    ProductsModule,
    SaleWindowsModule,
    OrdersModule,
    SpecialOrdersModule,
    SettingsModule,
    ShopInfoModule,
    AdminAuthModule,
    AdminProductsModule,
    AdminSaleWindowsModule,
    AdminOrdersModule,
    AdminSpecialOrdersModule,
    ProductImagesModule,
  ],
})
export class AppModule {}
