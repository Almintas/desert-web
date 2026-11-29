import { Controller, Get, Req } from '@nestjs/common';
import request from 'supertest';
import type { ClientIpRequest } from '../src/common/client-ip';
import { createTestContext, type TestContext } from './helpers';

/** Tests only: returns the client IP the middleware set. */
@Controller('test-client-ip')
class ClientIpEchoController {
  @Get()
  echo(@Req() req: ClientIpRequest) {
    return { ip: req.clientIp, source: req.clientIpSource };
  }
}

const SECRET = process.env.INTERNAL_API_SECRET!;

describe('req.clientIp (X-Client-IP only with INTERNAL_API_SECRET)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({ controllers: [ClientIpEchoController] });
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  const echo = (headers: Record<string, string>) => {
    const req = request(ctx.app.getHttpServer()).get('/test-client-ip');
    for (const [k, v] of Object.entries(headers)) req.set(k, v);
    return req;
  };

  it('without the secret X-Client-IP is ignored: req.ip is used', async () => {
    const res = await echo({ 'X-Forwarded-For': '198.51.100.7', 'X-Client-IP': '203.0.113.9' });
    expect(res.body).toEqual({ ip: '198.51.100.7', source: 'direct' });
  });

  it('with a wrong secret X-Client-IP is ignored', async () => {
    const res = await echo({
      'X-Forwarded-For': '198.51.100.7',
      'X-Client-IP': '203.0.113.9',
      'X-Internal-Secret': `${SECRET.slice(0, -1)}x`,
    });
    expect(res.body).toEqual({ ip: '198.51.100.7', source: 'direct' });
  });

  it('with the correct secret X-Client-IP is used', async () => {
    const res = await echo({
      'X-Forwarded-For': '198.51.100.7',
      'X-Client-IP': '203.0.113.9',
      'X-Internal-Secret': SECRET,
    });
    expect(res.body).toEqual({ ip: '203.0.113.9', source: 'forwarded' });
  });

  it('an invalid IP is ignored even with the secret', async () => {
    const res = await echo({
      'X-Forwarded-For': '198.51.100.7',
      'X-Client-IP': 'ne-ip',
      'X-Internal-Secret': SECRET,
    });
    expect(res.body).toEqual({ ip: '198.51.100.7', source: 'direct' });
  });
});
