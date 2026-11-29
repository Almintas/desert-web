import { Controller, Get, Param } from '@nestjs/common';
import { ProductsService } from './products.service';

/** Public (customer) endpoints. Admin CRUD will be in a separate admin module with authentication. */
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll() {
    return this.productsService.findActive();
  }

  @Get(':slug')
  findOne(@Param('slug') slug: string) {
    return this.productsService.findBySlug(slug);
  }
}
