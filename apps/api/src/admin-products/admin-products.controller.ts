import {
  type AdminProductInput,
  adminProductInputSchema,
  type AdminProductDto,
} from '@desert-web/shared';
import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { AdminAuthGuard } from '../admin-auth/admin-auth.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { RevalidatesWeb } from '../web-revalidation/revalidates-web';
import { AdminProductsService } from './admin-products.service';

/** Product management. Allowed for both owner and staff roles. No deletion: archived with isActive=false. */
@Controller('admin/products')
@UseGuards(AdminAuthGuard)
// Window items and special order products are displayed from the product (name, images).
@RevalidatesWeb('sale-windows', 'special-order-config')
export class AdminProductsController {
  constructor(private readonly products: AdminProductsService) {}

  @Get()
  findAll(): Promise<AdminProductDto[]> {
    return this.products.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string): Promise<AdminProductDto> {
    return this.products.findById(id);
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(adminProductInputSchema)) body: AdminProductInput,
  ): Promise<AdminProductDto> {
    return this.products.create(body);
  }

  @Put(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminProductInputSchema)) body: AdminProductInput,
  ): Promise<AdminProductDto> {
    return this.products.update(id, body);
  }
}
