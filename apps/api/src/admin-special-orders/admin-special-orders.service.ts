import {
  type AdminDto,
  type AdminSpecialOrderDto,
  type AdminSpecialOrderListQuery,
  type AdminSpecialOrderListResponse,
  type AdminSpecialOrderStatsDto,
  type ConfirmSpecialOrderInput,
  isFinalSpecialOrderStatus,
  objectIdSchema,
  SPECIAL_ORDER_STATUSES,
  type SpecialOrderStatus,
  specialOrderStatusesAllowingTransitionTo,
} from '@desert-web/shared';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type FilterQuery, type Model, Types } from 'mongoose';
import { AdminAccountsService } from '../admin-auth/admin-accounts.service';
import { customerSearchConditions } from '../common/customer-search';
import { SpecialOrderNotificationsService } from '../notifications/special-order-notifications.service';
import { specialOrderError } from '../special-orders/special-order-errors';
import { SpecialOrder } from '../special-orders/special-order.schema';
import {
  adminIdsOf,
  toAdminSpecialOrderDto,
  toAdminSpecialOrderListItemDto,
} from '../special-orders/special-orders.mapper';

/** A status change with that status's data. */
export type SpecialOrderStatusChange =
  | { to: 'confirmed'; confirmation: ConfirmSpecialOrderInput }
  | { to: 'rejected'; reason: string }
  | { to: 'cancelled'; reason?: string }
  | { to: 'completed' };

const notFound = () =>
  specialOrderError(NotFoundException, 'SPECIAL_ORDER_NOT_FOUND', 'Užklausa nerasta');

/** Status word for the "užklausa jau …" sentence. */
const STATUS_WORDS: Record<SpecialOrderStatus, string> = {
  requested: 'pateikta',
  confirmed: 'patvirtinta',
  completed: 'įvykdyta',
  rejected: 'atmesta',
  cancelled: 'atšaukta',
};

/** Why the transition `from -> to` is not allowed (a Lithuanian message). */
function transitionMessage(from: SpecialOrderStatus, to: SpecialOrderStatus): string {
  if (from === to) return `Užklausa jau ${STATUS_WORDS[from]}`;
  if (isFinalSpecialOrderStatus(from)) {
    return `Užklausa jau ${STATUS_WORDS[from]}: jos būsenos keisti nebegalima`;
  }
  if (to === 'completed') return 'Įvykdyti galima tik patvirtintą užklausą';
  return 'Šis veiksmas negalimas: užklausa jau patvirtinta';
}

@Injectable()
export class AdminSpecialOrdersService {
  constructor(
    @InjectModel(SpecialOrder.name) private readonly specialOrderModel: Model<SpecialOrder>,
    private readonly adminAccounts: AdminAccountsService,
    private readonly notifications: SpecialOrderNotificationsService,
  ) {}

  /** Nearest desired dates first. counts are computed without the status filter. */
  async list(query: AdminSpecialOrderListQuery): Promise<AdminSpecialOrderListResponse> {
    const base: FilterQuery<SpecialOrder> = {};
    if (query.desiredFrom || query.desiredTo) {
      base.desiredDate = {
        ...(query.desiredFrom ? { $gte: query.desiredFrom } : {}),
        ...(query.desiredTo ? { $lte: query.desiredTo } : {}),
      };
    }
    if (query.q) base.$or = customerSearchConditions(query.q, 'requestNumber');
    const filter: FilterQuery<SpecialOrder> = query.status?.length
      ? { ...base, status: { $in: query.status } }
      : base;

    const [specialOrders, total, byStatus] = await Promise.all([
      this.specialOrderModel
        .find(filter)
        .sort({ desiredDate: 1, createdAt: 1, _id: 1 })
        .skip((query.page - 1) * query.pageSize)
        .limit(query.pageSize)
        .lean<SpecialOrder[]>()
        .exec(),
      this.specialOrderModel.countDocuments(filter).exec(),
      this.specialOrderModel
        .aggregate<{ _id: SpecialOrderStatus; n: number }>([
          { $match: base },
          { $group: { _id: '$status', n: { $sum: 1 } } },
        ])
        .exec(),
    ]);

    const counts = Object.fromEntries(SPECIAL_ORDER_STATUSES.map((s) => [s, 0])) as Record<
      SpecialOrderStatus,
      number
    >;
    for (const { _id, n } of byStatus) counts[_id] = n;
    return {
      items: specialOrders.map(toAdminSpecialOrderListItemDto),
      total,
      page: query.page,
      pageSize: query.pageSize,
      counts: { ...counts, all: byStatus.reduce((sum, s) => sum + s.n, 0) },
    };
  }

  /** For the navigation badge: how many new (not yet reviewed) requests. */
  async stats(): Promise<AdminSpecialOrderStatsDto> {
    return { requested: await this.specialOrderModel.countDocuments({ status: 'requested' }) };
  }

  async findById(id: string): Promise<AdminSpecialOrderDto> {
    if (!objectIdSchema.safeParse(id).success) throw notFound();
    const specialOrder = await this.specialOrderModel.findById(id).lean<SpecialOrder>().exec();
    if (!specialOrder) throw notFound();
    return this.toDto(specialOrder);
  }

  private async toDto(specialOrder: SpecialOrder): Promise<AdminSpecialOrderDto> {
    const emails = await this.adminAccounts.emailsByIds(adminIdsOf(specialOrder));
    return toAdminSpecialOrderDto(specialOrder, emails);
  }

  /**
   * The only place where a special order's status changes (confirm, reject, cancel,
   * complete). Allowed transitions: SPECIAL_ORDER_TRANSITIONS (shared).
   *
   * A single conditional findOneAndUpdate: `status` is still one of the statuses that can
   * move to `to`. The document update is atomic, so if two admins confirm and reject at the
   * same time, only one wins and the other gets 409 INVALID_STATUS_TRANSITION.
   * The status data and the history entry with adminId are saved in the same write.
   */
  async changeStatus(
    id: string,
    change: SpecialOrderStatusChange,
    admin: AdminDto,
  ): Promise<AdminSpecialOrderDto> {
    if (!objectIdSchema.safeParse(id).success) throw notFound();
    const adminId = new Types.ObjectId(admin.id);
    const now = new Date();

    const updated = await this.specialOrderModel
      .findOneAndUpdate(
        { _id: id, status: { $in: specialOrderStatusesAllowingTransitionTo(change.to) } },
        {
          $set: { status: change.to, ...this.fieldsFor(change, adminId, now) },
          $push: { statusHistory: { status: change.to, at: now, adminId } },
        },
        { new: true, runValidators: true },
      )
      .lean<SpecialOrder>()
      .exec();

    if (!updated) {
      const existing = await this.specialOrderModel
        .findById(id, { status: 1 })
        .lean<Pick<SpecialOrder, 'status'>>()
        .exec();
      if (!existing) throw notFound();
      throw specialOrderError(
        ConflictException,
        'INVALID_STATUS_TRANSITION',
        transitionMessage(existing.status, change.to),
        {
          status: existing.status,
          requestedStatus: change.to,
          final: isFinalSpecialOrderStatus(existing.status),
        },
      );
    }

    // Only after a successful transition: a failed or repeated one (409) sends no email.
    this.notifications.specialOrderStatusChanged(updated, change.to);
    return this.toDto(updated);
  }

  /** Fields set by a specific transition. */
  private fieldsFor(
    change: SpecialOrderStatusChange,
    adminId: Types.ObjectId,
    now: Date,
  ): Record<string, unknown> {
    switch (change.to) {
      case 'confirmed': {
        const c = change.confirmation;
        return {
          confirmation: {
            totalCents: c.totalCents,
            adminMessage: c.adminMessage,
            pickupFrom: c.pickupFrom,
            pickupTo: c.pickupTo,
            pickupLocation: c.pickupLocation,
            confirmedAt: now,
            confirmedBy: adminId,
          },
        };
      }
      case 'rejected':
        return { rejectionReason: change.reason };
      case 'cancelled':
        return { cancellation: { reason: change.reason, cancelledAt: now, cancelledBy: adminId } };
      case 'completed':
        // Paid on pickup: a completed request means the customer has paid.
        return { 'payment.status': 'paid', 'payment.paidAt': now };
    }
  }
}
