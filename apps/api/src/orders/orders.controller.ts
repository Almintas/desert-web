import {
  type CreateOrderInput,
  type CreateOrderResponse,
  createOrderInputSchema,
  type OrderAccessDto,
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
import { OrdersService } from './orders.service';

/** Public (customer) endpoints. Admin management is in the admin-orders module. */
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  /**
   * An order in an open sale window. Response: CreateOrderResponse, 201 for a new
   * order and 200 if an order with the same clientRequestId has already been created.
   *
   * Called from the web Next.js server (Server Action). The real customer IP is
   * `req.clientIp` (see client-ip.ts) when the request has the correct INTERNAL_API_SECRET.
   *
   * Order: rate limit by IP (every attempt counts) → in production only with
   * INTERNAL_API_SECRET (403 FORBIDDEN_CLIENT) → body validation → idempotency →
   * Turnstile → transaction with quantity reservation.
   */
  @Post()
  // Guards run in the order they are added (decorators are applied from the bottom), so
  // InternalClientGuard is above RateLimit: rate limiting first, then the secret check.
  @UseGuards(InternalClientGuard)
  @RateLimit('order-create-short', 'order-create-daily')
  async create(
    @Body(new ZodValidationPipe(createOrderInputSchema)) body: CreateOrderInput,
    @Req() req: ClientIpRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreateOrderResponse> {
    const { response, created } = await this.ordersService.create(body, {
      clientIp: req.clientIp,
    });
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return response;
  }

  /** The customer's order view by the secret link from the confirmation page. */
  @Get('access/:accessToken')
  @RateLimit('order-access')
  findByAccessToken(@Param('accessToken') accessToken: string): Promise<OrderAccessDto> {
    return this.ordersService.findByAccessToken(accessToken);
  }
}
