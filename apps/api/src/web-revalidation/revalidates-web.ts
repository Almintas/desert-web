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
 * Po sėkmingo ne GET kreipinio išvalo nurodytas web talpyklos žymes. Ant controllerio klasės
 * (visiems metodams) arba ant metodo (pakeičia klasės žymes).
 */
export const RevalidatesWeb = (...tags: WebCacheTag[]) =>
  applyDecorators(SetMetadata(REVALIDATES_WEB, tags), UseInterceptors(RevalidateWebInterceptor));

/**
 * Atsakymas grąžinamas tik po revalidacijos (ilgiausiai WEB_REVALIDATE_TIMEOUT_MS, klaidos
 * tik loge): adminas, išsaugojęs ir atsidaręs parduotuvę, jau mato pakeitimus.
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
