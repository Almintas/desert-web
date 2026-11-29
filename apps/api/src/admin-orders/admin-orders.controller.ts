import {
  type AdminCancelOrderInput,
  adminCancelOrderInputSchema,
  type AdminDto,
  type AdminOrderDto,
  type AdminOrderListQuery,
  adminOrderListQuerySchema,
  type AdminOrderListResponse,
  type AdminOrderBulkStatusInput,
  adminOrderBulkStatusInputSchema,
  type AdminOrderBulkStatusResponse,
  type AdminOrderStatusInput,
  type AdminPickupListQuery,
  adminPickupListQuerySchema,
  type AdminPickupOrderDto,
  adminOrderStatusInputSchema,
  type OrderErrorCode,
} from '@desert-web/shared';
import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminAuthGuard } from '../admin-auth/admin-auth.guard';
import { CurrentAdmin } from '../admin-auth/current-admin.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { RevalidatesWeb } from '../web-revalidation/revalidates-web';
import { AdminOrdersService } from './admin-orders.service';

/** Order management. Allowed for both owner and staff roles. */
@Controller('admin/orders')
@UseGuards(AdminAuthGuard)
export class AdminOrdersController {
  constructor(private readonly orders: AdminOrdersService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(adminOrderListQuerySchema)) query: AdminOrderListQuery,
  ): Promise<AdminOrderListResponse> {
    return this.orders.list(query);
  }

  /** Pickup list (before `:id`, so that "pickup-list" is not treated as an ID). */
  @Get('pickup-list')
  pickupList(
    @Query(new ZodValidationPipe(adminPickupListQuerySchema)) query: AdminPickupListQuery,
  ): Promise<AdminPickupOrderDto[]> {
    return this.orders.pickupList(query.saleWindowId, query.pickupDate);
  }

  @Get(':id')
  findOne(@Param('id') id: string): Promise<AdminOrderDto> {
    return this.orders.findById(id);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  changeStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminOrderStatusInputSchema)) body: AdminOrderStatusInput,
    @CurrentAdmin() admin: AdminDto,
  ): Promise<AdminOrderDto> {
    if (body.status === 'cancelled') {
      // Cancelling returns the quantities and stores the reason, so only via /cancel.
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION' satisfies OrderErrorCode,
        message: 'Užsakymą atšaukti galima tik veiksmu „Atšaukti užsakymą“',
      });
    }
    return this.orders.changeStatus(id, body.status, admin);
  }

  /**
   * Bulk confirm / prepare. Each order separately via changeStatus (history
   * and emails as one at a time), not "all or nothing". Same permissions as `:id/status`.
   */
  @Post('bulk-status')
  @HttpCode(HttpStatus.OK)
  bulkStatus(
    @Body(new ZodValidationPipe(adminOrderBulkStatusInputSchema)) body: AdminOrderBulkStatusInput,
    @CurrentAdmin() admin: AdminDto,
  ): Promise<AdminOrderBulkStatusResponse> {
    return this.orders.bulkChangeStatus(body.ids, body.status, admin);
  }

  /** Cancelling returns quantities: the site must see the new stock. */
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RevalidatesWeb('sale-windows')
  cancel(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminCancelOrderInputSchema)) body: AdminCancelOrderInput,
    @CurrentAdmin() admin: AdminDto,
  ): Promise<AdminOrderDto> {
    return this.orders.changeStatus(id, 'cancelled', admin, { reason: body.reason });
  }
}
