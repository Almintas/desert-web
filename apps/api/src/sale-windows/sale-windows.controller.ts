import { Controller, Get } from '@nestjs/common';
import { SaleWindowsService } from './sale-windows.service';

@Controller('sale-windows')
export class SaleWindowsController {
  constructor(private readonly saleWindowsService: SaleWindowsService) {}

  /** For the customer page: whether ordering is possible now, and when the next sale is. */
  @Get('current')
  getCurrent() {
    return this.saleWindowsService.getCurrent();
  }
}
