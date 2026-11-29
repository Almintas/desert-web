import './env/trust-real-ip';
import { Controller, Get, Req } from '@nestjs/common';
import request from 'supertest';
import type { ClientIpRequest } from '../src/common/client-ip';
import { createTestContext, type TestContext } from './helpers';

@Controller('test-client-ip')
class ClientIpEchoController {
  @Get()
  echo(@Req() req: ClientIpRequest) {
    return { ip: req.clientIp, source: req.clientIpSource };
  }
}

const SECRET = process.env.INTERNAL_API_SECRET!;

/**
 * As behind the Railway edge (TRUST_X_REAL_IP=true, the default in production). For public
 * requests Railway sets X-Real-IP itself (the client IP), while the X-Forwarded-For chain may contain several
 * internal hops: `trust proxy 1` would then give the last (Railway) address.
 * https://docs.railway.com/networking/public-networking/specs-and-limits
 */
describe('req.clientIp behind the Railway proxy (without a trusted X-Client-IP)', () => {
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

  it('X-Real-IP is used, not the last X-Forwarded-For hop', async () => {
    const res = await echo({
      'X-Forwarded-For': '198.51.100.7, 100.64.0.2',
      'X-Real-IP': '198.51.100.7',
    });
    expect(res.body).toEqual({ ip: '198.51.100.7', source: 'direct' });
  });

  it('a client-forged X-Forwarded-For changes nothing (Railway overwrites X-Real-IP)', async () => {
    const res = await echo({ 'X-Forwarded-For': '1.2.3.4', 'X-Real-IP': '198.51.100.8' });
    expect(res.body.ip).toBe('198.51.100.8');
  });

  it('IPv6 X-Real-IP is accepted', async () => {
    const res = await echo({ 'X-Real-IP': '2001:db8::1' });
    expect(res.body.ip).toBe('2001:db8::1');
  });

  it('without X-Real-IP or with an invalid value: req.ip', async () => {
    expect((await echo({ 'X-Forwarded-For': '198.51.100.9' })).body.ip).toBe('198.51.100.9');
    expect((await echo({ 'X-Forwarded-For': '198.51.100.9', 'X-Real-IP': 'ne-ip' })).body.ip).toBe(
      '198.51.100.9',
    );
  });

  it('correct secret + X-Client-IP take precedence over X-Real-IP', async () => {
    const res = await echo({
      'X-Real-IP': '100.64.0.9',
      'X-Internal-Secret': SECRET,
      'X-Client-IP': '203.0.113.9',
    });
    expect(res.body).toEqual({ ip: '203.0.113.9', source: 'forwarded' });
  });
});
