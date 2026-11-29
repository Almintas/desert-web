import type { AdminDto } from '@desert-web/shared';
import type { Request } from 'express';
import type { Types } from 'mongoose';

/** A request that passed AdminAuthGuard. */
export interface AdminRequest extends Request {
  admin?: AdminDto;
  adminSessionId?: Types.ObjectId;
}
