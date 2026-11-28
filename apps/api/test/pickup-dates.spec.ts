import {
  addCalendarDays,
  adminSaleWindowInputSchema,
  type AdminSaleWindowDto,
  shopToday,
} from '@desert-web/shared';
import request from 'supertest';
import {
  bodyFrom,
  clearDatabase,
  createProduct,
  createSaleWindow,
  createTestContext,
  dayAfterClose,
  iso,
  item,
  loginAdmin,
  orderBody,
  type ProductFixture,
  type TestContext,
  windowBody,
} from './helpers';

describe('Atsiėmimo dienos (langai ir užsakymai)', () => {
  let ctx: TestContext;
  let token: string;
  let cake: ProductFixture;

  const http = () => request(ctx.app.getHttpServer());
  const auth = (req: request.Test) => req.set('Authorization', `Bearer ${token}`);
  const createWindow = (body: object) => auth(http().post('/admin/sale-windows').send(body));
  const updateWindow = (id: string, body: object) =>
    auth(http().put(`/admin/sale-windows/${id}`).send(body));
  const action = (id: string, name: 'publish' | 'open-now') =>
    auth(http().post(`/admin/sale-windows/${id}/${name}`));

  async function draft(overrides: Parameters<typeof windowBody>[1] = {}) {
    const res = await createWindow(windowBody([item(cake)], overrides));
    expect(res.status).toBe(201);
    return res.body as AdminSaleWindowDto;
  }

  /** Atidarytas langas su nurodytomis dienomis (per admin API). */
  async function openWindow(pickupDates: string[]): Promise<AdminSaleWindowDto> {
    const closesAt = iso(48);
    const w = await draft({ closesAt, pickupDates });
    const res = await action(w.id, 'open-now');
    expect(res.status).toBe(200);
    return res.body as AdminSaleWindowDto;
  }

  const placeOrder = (windowId: string, extra: { pickupDate?: string } = {}) => {
    const body = {
      ...orderBody(windowId, [{ variantId: cake.variantIds[0]!, quantity: 1 }]),
      ...extra,
    };
    return http().post('/orders').send(body);
  };

  beforeAll(async () => {
    ctx = await createTestContext();
    await clearDatabase(ctx.connection);
    token = await loginAdmin(ctx);
    cake = await createProduct(ctx);
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  describe('schema', () => {
    const parse = (pickupDates: unknown) =>
      adminSaleWindowInputSchema.safeParse({ ...windowBody([item(cake)]), pickupDates });

    it('surikiuoja ir leidžia tuščią (juodraščiui)', () => {
      const r = parse(['2030-01-03', '2030-01-01']);
      expect(r.success && r.data.pickupDates).toEqual(['2030-01-01', '2030-01-03']);
      const empty = parse(undefined);
      expect(empty.success && empty.data.pickupDates).toEqual([]);
    });

    it('pasikartojanti, netinkama ir per daug dienų: klaida', () => {
      const dup = parse(['2030-01-01', '2030-01-01']);
      expect(!dup.success && dup.error.issues[0]).toMatchObject({
        path: ['pickupDates', 1],
        message: 'Ši diena jau pridėta',
      });
      expect(parse(['2030-02-30']).success).toBe(false);
      const eight = Array.from({ length: 8 }, (_, i) => addCalendarDays('2030-01-01', i));
      expect(parse(eight).success).toBe(false);
    });
  });

  describe('lango taisyklės', () => {
    it('paskelbti ir atidaryti be dienos negalima: 409 PICKUP_DATE_REQUIRED', async () => {
      const w = await draft({ pickupDates: [] });
      expect(w.pickupDates).toEqual([]);
      for (const name of ['publish', 'open-now'] as const) {
        const res = await action(w.id, name);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('PICKUP_DATE_REQUIRED');
      }
    });

    it('diena prieš uždarymo dieną: 400 PICKUP_DATE_BEFORE_CLOSE; uždarymo diena tinka', async () => {
      const closesAt = iso(72);
      const closeDay = shopToday(closesAt);
      const early = await createWindow(
        windowBody([item(cake)], { closesAt, pickupDates: [addCalendarDays(closeDay, -1)] }),
      );
      expect(early.status).toBe(400);
      expect(early.body).toMatchObject({
        code: 'PICKUP_DATE_BEFORE_CLOSE',
        pickupDate: addCalendarDays(closeDay, -1),
        closesDate: closeDay,
      });
      const sameDay = await draft({ closesAt, pickupDates: [closeDay] });
      expect((await action(sameDay.id, 'publish')).status).toBe(200);
    });

    it('paskelbtame lange pavėlinus uždarymą po atsiėmimo dienos: 400; ištrynus visas dienas: 409', async () => {
      const w = await draft();
      const published = (await action(w.id, 'publish')).body as AdminSaleWindowDto;
      const later = iso(24 * 10);
      const moved = await updateWindow(w.id, bodyFrom(published, { closesAt: later }));
      expect(moved.status).toBe(400);
      expect(moved.body.code).toBe('PICKUP_DATE_BEFORE_CLOSE');
      const none = await updateWindow(w.id, bodyFrom(published, { pickupDates: [] }));
      expect(none.status).toBe(409);
      expect(none.body.code).toBe('PICKUP_DATE_REQUIRED');
      const both = await updateWindow(
        w.id,
        bodyFrom(published, { closesAt: later, pickupDates: [dayAfterClose(later)] }),
      );
      expect(both.status).toBe(200);
    });

    it('atidarytame lange dieną galima pridėti; užsakytos pašalinti negalima', async () => {
      const day1 = dayAfterClose(iso(48));
      const day2 = addCalendarDays(day1, 1);
      const w = await openWindow([day1]);

      const added = await updateWindow(w.id, bodyFrom(w, { pickupDates: [day2, day1] }));
      expect(added.status).toBe(200);
      expect(added.body.pickupDates).toEqual([day1, day2]);

      const order = await placeOrder(w.id, { pickupDate: day1 });
      expect(order.status).toBe(201);
      const current = added.body as AdminSaleWindowDto;

      const removeUsed = await updateWindow(w.id, bodyFrom(current, { pickupDates: [day2] }));
      expect(removeUsed.status).toBe(409);
      expect(removeUsed.body).toMatchObject({
        code: 'PICKUP_DATE_HAS_ORDERS',
        pickupDates: [day1],
      });

      // Nepasirinkta diena šalinama laisvai.
      expect((await updateWindow(w.id, bodyFrom(current, { pickupDates: [day1] }))).status).toBe(
        200,
      );

      // Atšaukus užsakymą, jo dieną pašalinti galima.
      await auth(http().post(`/admin/orders/${order.body.order.id}/cancel`).send({}));
      const again = (await auth(http().get(`/admin/sale-windows/${w.id}`)))
        .body as AdminSaleWindowDto;
      const replaced = await updateWindow(w.id, bodyFrom(again, { pickupDates: [day2] }));
      expect(replaced.status).toBe(200);
    });
  });

  describe('užsakymai', () => {
    it('viena diena: nustatoma automatiškai; matoma užsakyme, peržiūroje ir viešame lange', async () => {
      const day = dayAfterClose(iso(48));
      const w = await openWindow([day]);
      const res = await placeOrder(w.id);
      expect(res.status).toBe(201);
      expect(res.body.order.pickupDate).toBe(day);
      const access = await http().get(`/orders/access/${res.body.accessToken}`);
      expect(access.body.pickupDate).toBe(day);
      const current = await http().get('/sale-windows/current');
      const pub = current.body.openWindows.find((x: { id: string }) => x.id === w.id);
      expect(pub.pickupDates).toEqual([day]);
      // Ta pati (ir vienintelė) diena tinka; kita ne.
      expect((await placeOrder(w.id, { pickupDate: day })).status).toBe(201);
      const wrong = await placeOrder(w.id, { pickupDate: addCalendarDays(day, 5) });
      expect(wrong.status).toBe(400);
      expect(wrong.body.code).toBe('INVALID_PICKUP_DATE');
    });

    it('dvi dienos: privaloma pasirinkti vieną iš jų', async () => {
      const day1 = dayAfterClose(iso(48));
      const day2 = addCalendarDays(day1, 1);
      const w = await openWindow([day1, day2]);

      const missing = await placeOrder(w.id);
      expect(missing.status).toBe(400);
      expect(missing.body).toMatchObject({
        code: 'INVALID_PICKUP_DATE',
        message: 'Pasirinkite atsiėmimo dieną.',
        details: { pickupDates: [day1, day2] },
      });
      const invalid = await placeOrder(w.id, { pickupDate: addCalendarDays(day1, -1) });
      expect(invalid.status).toBe(400);
      expect(invalid.body.code).toBe('INVALID_PICKUP_DATE');
      expect((await placeOrder(w.id, { pickupDate: 'rytoj' })).status).toBe(400);

      const ok = await placeOrder(w.id, { pickupDate: day2 });
      expect(ok.status).toBe(201);
      expect(ok.body.order.pickupDate).toBe(day2);
    });

    it('idempotencija: tas pats clientRequestId ir turinys grąžina tą patį užsakymą', async () => {
      const day1 = dayAfterClose(iso(48));
      const w = await openWindow([day1, addCalendarDays(day1, 1)]);
      const body = {
        ...orderBody(w.id, [{ variantId: cake.variantIds[0]!, quantity: 1 }]),
        pickupDate: day1,
      };
      const first = await http().post('/orders').send(body);
      const replay = await http().post('/orders').send(body);
      expect([first.status, replay.status]).toEqual([201, 200]);
      expect(replay.body.order.id).toBe(first.body.order.id);
      expect(replay.body.order.pickupDate).toBe(day1);
    });

    it('senas langas be dienų: užsakymas be datos, pateikta diena netinka', async () => {
      const legacy = await createSaleWindow(ctx, {
        items: [{ productId: cake.productId, variantId: cake.variantIds[0]! }],
      });
      const current = await http().get('/sale-windows/current');
      const pub = current.body.openWindows.find(
        (x: { id: string }) => x.id === legacy._id.toString(),
      );
      expect(pub.pickupDates).toEqual([]);

      const res = await placeOrder(legacy._id.toString());
      expect(res.status).toBe(201);
      expect(res.body.order.pickupDate).toBeNull();
      const access = await http().get(`/orders/access/${res.body.accessToken}`);
      expect(access.body.pickupDate).toBeNull();
      const withDate = await placeOrder(legacy._id.toString(), { pickupDate: shopToday() });
      expect(withDate.status).toBe(400);
      expect(withDate.body.code).toBe('INVALID_PICKUP_DATE');
    });
  });

  describe('admin užsakymai', () => {
    it('sąrašas ir atsiėmimo sąrašas filtruojami pagal dieną; diena matoma eilutėse', async () => {
      const day1 = dayAfterClose(iso(48));
      const day2 = addCalendarDays(day1, 1);
      const w = await openWindow([day1, day2]);
      const a = await placeOrder(w.id, { pickupDate: day1 });
      const b = await placeOrder(w.id, { pickupDate: day2 });

      const list = await auth(http().get(`/admin/orders?saleWindowId=${w.id}&pickupDate=${day2}`));
      expect(list.status).toBe(200);
      expect(list.body.items.map((o: { id: string }) => o.id)).toEqual([b.body.order.id]);
      expect(list.body.items[0].pickupDate).toBe(day2);

      const all = await auth(http().get(`/admin/orders/pickup-list?saleWindowId=${w.id}`));
      expect(all.body).toHaveLength(2);
      const one = await auth(
        http().get(`/admin/orders/pickup-list?saleWindowId=${w.id}&pickupDate=${day1}`),
      );
      expect(one.body.map((o: { id: string }) => o.id)).toEqual([a.body.order.id]);
      expect(one.body[0].pickupDate).toBe(day1);

      const bad = await auth(http().get(`/admin/orders?pickupDate=2030-02-30`));
      expect(bad.status).toBe(400);

      const detail = await auth(http().get(`/admin/orders/${a.body.order.id}`));
      expect(detail.body.pickupDate).toBe(day1);
      const windows = await auth(http().get('/admin/sale-windows'));
      const listed = windows.body.find((x: { id: string }) => x.id === w.id);
      expect(listed.pickupDates).toEqual([day1, day2]);
    });
  });
});
