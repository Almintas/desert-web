import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AdminDto } from '@desert-web/shared';
import type { AdminRequest } from './admin-request';

/** The logged-in admin. Use only together with AdminAuthGuard. */
export const CurrentAdmin = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AdminRequest>().admin as AdminDto;
});
