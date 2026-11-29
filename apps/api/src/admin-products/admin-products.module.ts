import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module';
import { ProductsModule } from '../products/products.module';
import { SaleWindowsModule } from '../sale-windows/sale-windows.module';
import { AdminProductsController } from './admin-products.controller';
import { AdminProductsService } from './admin-products.service';

/**
 * Product management for the admin. A separate module because it also needs the SaleWindow model
 * (SaleWindowsModule itself imports ProductsModule, so ProductsModule cannot import it).
 */
@Module({
  imports: [
    ProductsModule, // exports the Product model
    SaleWindowsModule, // exports the SaleWindow model
    AdminAuthModule,
  ],
  controllers: [AdminProductsController],
  providers: [AdminProductsService],
})
export class AdminProductsModule {}
