import {
  type CreateSpecialOrderInput,
  type CreateSpecialOrderResponse,
  createSpecialOrderInputSchema,
  type SpecialOrderConfigDto,
  type SpecialOrderDto,
} from '@desert-web/shared';
import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ClientIpRequest } from '../common/client-ip';
import { InternalClientGuard } from '../common/internal-client.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { SpecialOrdersService } from './special-orders.service';

/** Public (customer) special order endpoints. Admin management: admin-special-orders. */
@Controller('special-orders')
export class SpecialOrdersController {
  constructor(private readonly specialOrders: SpecialOrdersService) {}

  /**
   * Form data (public, like /products and /sale-windows/current): whether enabled, date limits
   * and eligible products with base prices.
   */
  @Get('config')
  config(): Promise<SpecialOrderConfigDto> {
    return this.specialOrders.config();
  }

  /**
   * A new request. Protection as in POST /orders: rate limit by IP (separate counters, the same
   * limits) → in production only with INTERNAL_API_SECRET → validation → idempotency →
   * Turnstile. 201 for a new request, 200 for a retry with the same clientRequestId.
   */
  @Post()
  @UseGuards(InternalClientGuard)
  @RateLimit('order-create-short', 'order-create-daily')
  async create(
    @Body(new ZodValidationPipe(createSpecialOrderInputSchema)) body: CreateSpecialOrderInput,
    @Req() req: ClientIpRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreateSpecialOrderResponse> {
    const { response, created } = await this.specialOrders.create(body, {
      clientIp: req.clientIp,
    });
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return response;
  }

  /** The customer's request view by the secret link (rate-limited like /orders/access). */
  @Get('access/:accessToken')
  @RateLimit('order-access')
  findByAccessToken(@Param('accessToken') accessToken: string): Promise<SpecialOrderDto> {
    return this.specialOrders.findByAccessToken(accessToken);
  }
}
