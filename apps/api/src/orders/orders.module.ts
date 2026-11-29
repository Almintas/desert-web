import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CountersModule } from '../counters/counters.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProductsModule } from '../products/products.module';
import { SaleWindowsModule } from '../sale-windows/sale-windows.module';
import { TurnstileModule } from '../turnstile/turnstile.module';
import { Order, OrderSchema } from './order.schema';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Order.name, schema: OrderSchema }]),
    ProductsModule, // exports the Product model
    SaleWindowsModule, // exports the SaleWindow model
    CountersModule,
    TurnstileModule,
    NotificationsModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [MongooseModule], // Order model (for admin window management)
})
export class OrdersModule {}
