import type { WebCacheTag } from '@desert-web/shared';
import {
  applyDecorators,
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { from, mergeMap, type Observable } from 'rxjs';
import { WebRevalidationService } from './web-revalidation.service';

const REVALIDATES_WEB = 'revalidatesWeb';

/**
 * After a successful non-GET request clears the given web cache tags. On a controller class
 * (for all methods) or on a method (replaces the class's tags).
 */
export const RevalidatesWeb = (...tags: WebCacheTag[]) =>
  applyDecorators(SetMetadata(REVALIDATES_WEB, tags), UseInterceptors(RevalidateWebInterceptor));

/**
 * The response is returned only after revalidation (at most WEB_REVALIDATE_TIMEOUT_MS, errors
 * only in the log): an admin who saved and opened the shop already sees the changes.
 */
@Injectable()
export class RevalidateWebInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly revalidation: WebRevalidationService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const method = context.switchToHttp().getRequest<Request>().method;
    const tags = this.reflector.getAllAndOverride<WebCacheTag[] | undefined>(REVALIDATES_WEB, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (method === 'GET' || method === 'HEAD' || !tags?.length) return next.handle();
    return next
      .handle()
      .pipe(mergeMap((body) => from(this.revalidation.revalidate(tags).then(() => body))));
  }
}
