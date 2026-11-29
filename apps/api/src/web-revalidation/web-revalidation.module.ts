import { Global, Module } from '@nestjs/common';
import { RevalidateWebInterceptor } from './revalidates-web';
import { fetchWebRevalidate, WEB_REVALIDATE_CLIENT } from './web-revalidation.client';
import { WebRevalidationService } from './web-revalidation.service';

/** Global: @RevalidatesWeb is used in controllers of different modules. */
@Global()
@Module({
  providers: [
    { provide: WEB_REVALIDATE_CLIENT, useValue: fetchWebRevalidate },
    WebRevalidationService,
    RevalidateWebInterceptor,
  ],
  exports: [WebRevalidationService, RevalidateWebInterceptor],
})
export class WebRevalidationModule {}
