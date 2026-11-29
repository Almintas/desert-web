import './env/emails';
import {
  DEFAULT_SHOP_INFO,
  formatCalendarDate,
  formatEur,
  formatPhone,
  formatPickupRange,
  SHOP_NAME,
} from '@desert-web/shared';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import {
  clearDatabase,
  createProduct,
  createTestContext,
  loginAdmin,
  type ProductFixture,
  setSpecialOrderSettings,
  specialOrderBody,
  type TestContext,
  uniqueCustomer,
} from './helpers';

const WEB_URL = 'https://desertai.example'; // env: su pabaigos „/“, kuris nukerpamas
const ADMIN_URL = 'https://admin.desertai.example';
const FROM = `${SHOP_NAME} <uzsakymai@desertai.example>`; // kaip env/emails.ts
const SELLER_EMAIL = 'pardavejas@desertai.example';

const HOUR = 3_600_000;
const iso = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR).toISOString();

/** Tekstinė versija be nematomų žodžio jungčių (kaip textDoc). */
const plain = (s: string) => s.replace(/⁠/g, '');

describe('Specialių užsakymų laiškai', () => {
  let ctx: TestContext;
  let token: string;
  let macarons: ProductFixture;

  const http = () => request(ctx.app.getHttpServer());
  const act = (id: string, action: string, body: object = {}) =>
    http()
      .post(`/admin/special-orders/${id}/${action}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const settled = async () => {
    await ctx.notifications.whenIdle();
    return ctx.emails.sent;
  };

  const confirmBody = (overrides: Record<string, unknown> = {}) => ({
    totalCents: 26_000,
    adminMessage: 'Dėžutes supakuosime su kaspinu',
    pickupFrom: iso(24 * 10),
    pickupTo: iso(24 * 10 + 2),
    pickupLocation: 'Gedimino pr. 1, Vilnius',
    ...overrides,
  });

  async function createRequest(
    overrides: Parameters<typeof specialOrderBody>[1] = {},
    quantity = 20,
  ): Promise<{
    id: string;
    requestNumber: string;
    accessToken: string;
    desiredDate: string;
    body: object;
  }> {
    const body = specialOrderBody([{ variantId: macarons.variantIds[0]!, quantity }], overrides);
    const res = await http().post('/special-orders').send(body);
    expect(res.status).toBe(201);
    return { ...res.body.specialOrder, accessToken: res.body.accessToken, body };
  }

  /** Užklausa su jau išsiųstais „gauta“ laiškais (sąrašas išvalytas). */
  async function createRequestQuietly() {
    const created = await createRequest();
    await settled();
    ctx.emails.clear();
    return created;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await clearDatabase(ctx.connection);
    token = await loginAdmin(ctx);
    macarons = await createProduct(ctx, {
      name: 'Makaronai',
      variants: [{ name: '6 vnt.', priceCents: 750 }],
      specialOrder: { enabled: true, minQuantity: 10 },
    });
    await setSpecialOrderSettings(ctx);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await ctx.notifications.whenIdle();
    ctx.emails.clear();
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  describe('nauja užklausa', () => {
    it('laiškas pirkėjui (orientacinė suma, data, nuoroda) ir pardavėjui (kontaktai, admin nuoroda)', async () => {
      const customer = uniqueCustomer();
      const created = await createRequest(
        { customer, customerNotes: 'Krikštynoms, rožinės spalvos' },
        20,
      );
      const sent = await settled();
      expect(sent).toHaveLength(2);
      const date = formatCalendarDate(created.desiredDate);

      const toCustomer = sent.find((m) => m.to === customer.email)!;
      expect(toCustomer).toMatchObject({
        from: FROM,
        replyTo: DEFAULT_SHOP_INFO.seller.email,
        idempotencyKey: `special-order-created/${created.id}`,
        subject: `Gavome jūsų užklausą ${created.requestNumber}`,
      });
      for (const body of [toCustomer.html, toCustomer.text]) {
        expect(body).toContain('Makaronai 6 vnt.');
        expect(body).toContain('× 20');
        expect(body).toContain('Orientacinė suma');
        expect(body).toContain(formatEur(15_000)); // 20 × 7,50 €
        expect(body).toContain(date);
        expect(body).toContain('patvirtinsime galutinę kainą bei atsiėmimo laiką');
        expect(body).toContain('Krikštynoms, rožinės spalvos');
        expect(body).toContain(`${WEB_URL}/specialus-uzsakymas/${created.accessToken}`);
        expect(body).toContain('specialaus užsakymo užklausą parduotuvėje');
      }

      const toSeller = sent.find((m) => m.to === SELLER_EMAIL)!;
      expect(toSeller).toMatchObject({
        from: FROM,
        replyTo: customer.email,
        idempotencyKey: `seller-new-special-order/${created.id}`,
      });
      expect(toSeller.subject).toContain(created.requestNumber);
      for (const body of [toSeller.html, toSeller.text]) {
        expect(body).toContain(customer.name);
        expect(body).toContain(formatPhone(customer.phone));
        expect(body).toContain(customer.email);
        expect(body).toContain(date);
        expect(body).toContain('Makaronai 6 vnt.');
        expect(body).toContain('Krikštynoms, rožinės spalvos');
        expect(body).toContain(`${ADMIN_URL}/special-orders/${created.id}`);
      }
      // Pardavėjo laiške nėra slaptos pirkėjo nuorodos.
      expect(toSeller.html).not.toContain(created.accessToken);
    });

    it('idempotentiškas pakartojimas (tas pats clientRequestId) laiškų nesiunčia', async () => {
      const created = await createRequest();
      expect(await settled()).toHaveLength(2);
      const replay = await http().post('/special-orders').send(created.body);
      expect(replay.status).toBe(200);
      expect(replay.body.specialOrder.id).toBe(created.id);
      expect(await settled()).toHaveLength(2);
    });

    it('atmesta užklausa (per mažas kiekis) laiškų nesiunčia', async () => {
      const res = await http()
        .post('/special-orders')
        .send(specialOrderBody([{ variantId: macarons.variantIds[0]!, quantity: 3 }]));
      expect(res.status).toBe(400);
      expect(await settled()).toHaveLength(0);
    });

    it('laiško klaida užklausos nesugadina: 201, klaida loge', async () => {
      const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      ctx.emails.failWith = new Error('Resend down');
      const created = await createRequest();
      await settled();
      const messages = logged.mock.calls.map((c) => String(c[0]));
      for (const template of ['special-order-created', 'seller-new-special-order']) {
        expect(messages).toContainEqual(
          expect.stringContaining(`special order ${created.id}, template ${template}`),
        );
      }
    });

    it("vartotojo įvestis HTML laiške escape'inama", async () => {
      const customer = { ...uniqueCustomer(), name: '<script>alert(1)</script>' };
      await createRequest({ customer, customerNotes: '<img src=x onerror=alert(2)>' });
      const sent = await settled();
      expect(sent).toHaveLength(2);
      for (const m of sent) {
        expect(m.html).not.toContain('<script>');
        expect(m.html).not.toContain('<img src=x');
        expect(m.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      }
    });
  });

  describe('būsenos keitimas', () => {
    it('confirmed: galutinė suma, atsiėmimas (Vilniaus laiku), vieta, žinutė, apmokėjimas atsiimant', async () => {
      const created = await createRequestQuietly();
      const body = confirmBody();
      expect((await act(created.id, 'confirm', body)).status).toBe(200);

      const sent = await settled();
      expect(sent).toHaveLength(1);
      const [m] = sent;
      expect(m).toMatchObject({
        to: expect.stringMatching(/@example\.com$/),
        replyTo: DEFAULT_SHOP_INFO.seller.email,
        idempotencyKey: `special-order-status/${created.id}/confirmed`,
        subject: `Užklausa ${created.requestNumber} patvirtinta`,
      });
      const range = plain(formatPickupRange(body.pickupFrom, body.pickupTo));
      for (const text of [m!.html, m!.text].map(plain)) {
        expect(text).toContain(formatEur(26_000));
        // Galutinė suma skiriasi nuo orientacinės: rodomos abi.
        expect(text).toContain(formatEur(15_000));
        expect(text).toContain(range);
        expect(text).toContain('Gedimino pr. 1, Vilnius');
        expect(text).toContain('Dėžutes supakuosime su kaspinu');
        expect(text).toContain('Apmokėjimas atsiimant');
        expect(text).toContain(`${WEB_URL}/specialus-uzsakymas/${created.accessToken}`);
      }
    });

    it('confirmed su ta pačia suma: orientacinė suma atskirai nerodoma', async () => {
      const created = await createRequestQuietly();
      const res = await act(created.id, 'confirm', confirmBody({ totalCents: 15_000 }));
      expect(res.status).toBe(200);
      const [m] = await settled();
      expect(m!.text).toContain('Galutinė suma: 150,00');
      expect(m!.text).not.toContain('Orientacinė suma');
    });

    it('rejected: priežastis ir nuoroda', async () => {
      const created = await createRequestQuietly();
      const res = await act(created.id, 'reject', { reason: 'Tą dieną jau <b>užimta</b>' });
      expect(res.status).toBe(200);
      const sent = await settled();
      expect(sent).toHaveLength(1);
      const [m] = sent;
      expect(m!.idempotencyKey).toBe(`special-order-status/${created.id}/rejected`);
      expect(m!.subject).toBe(`Užklausa ${created.requestNumber} atmesta`);
      expect(m!.html).toContain('Tą dieną jau &lt;b&gt;užimta&lt;/b&gt;');
      expect(m!.text).toContain('Priežastis: Tą dieną jau <b>užimta</b>');
      expect(m!.text).toContain(`${WEB_URL}/specialus-uzsakymas/${created.accessToken}`);
      expect(m!.text).toContain(`${WEB_URL}/specialus-uzsakymas\n`);
    });

    it('cancelled su priežastimi ir be jos', async () => {
      const a = await createRequestQuietly();
      expect((await act(a.id, 'cancel', { reason: 'Pirkėjas persigalvojo' })).status).toBe(200);
      let sent = await settled();
      expect(sent).toHaveLength(1);
      expect(sent[0]!.idempotencyKey).toBe(`special-order-status/${a.id}/cancelled`);
      expect(sent[0]!.subject).toBe(`Užklausa ${a.requestNumber} atšaukta`);
      expect(sent[0]!.text).toContain('Priežastis: Pirkėjas persigalvojo');
      expect(sent[0]!.text).toContain(`${WEB_URL}/specialus-uzsakymas/${a.accessToken}`);
      ctx.emails.clear();

      const b = await createRequestQuietly();
      expect((await act(b.id, 'confirm', confirmBody())).status).toBe(200);
      await settled();
      ctx.emails.clear();
      expect((await act(b.id, 'cancel', {})).status).toBe(200);
      sent = await settled();
      expect(sent).toHaveLength(1);
      expect(sent[0]!.text).not.toContain('Priežastis');
      // Patvirtinta užklausa: atšaukimo laiške galutinė suma.
      expect(sent[0]!.text).toContain('Galutinė suma: 260,00');
    });

    it('completed: laiško nėra', async () => {
      const created = await createRequestQuietly();
      expect((await act(created.id, 'confirm', confirmBody())).status).toBe(200);
      await settled();
      ctx.emails.clear();
      expect((await act(created.id, 'complete')).status).toBe(200);
      expect(await settled()).toHaveLength(0);
    });

    it('pakartotas perėjimas (409) antro laiško nesiunčia', async () => {
      const created = await createRequestQuietly();
      expect((await act(created.id, 'confirm', confirmBody())).status).toBe(200);
      expect((await act(created.id, 'confirm', confirmBody())).status).toBe(409);
      expect(await settled()).toHaveLength(1);
      ctx.emails.clear();

      expect((await act(created.id, 'cancel', {})).status).toBe(200);
      expect((await act(created.id, 'cancel', {})).status).toBe(409);
      expect(await settled()).toHaveLength(1);
    });

    it('lygiagretūs perėjimai (patvirtinti ir atmesti vienu metu): vienas laiškas', async () => {
      const created = await createRequestQuietly();
      const results = await Promise.all([
        act(created.id, 'confirm', confirmBody()),
        act(created.id, 'reject', { reason: 'Negalime' }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await settled()).toHaveLength(1);
    });

    it('laiško klaida perėjimo nesugadina', async () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const created = await createRequestQuietly();
      ctx.emails.failWith = new Error('Resend down');
      const res = await act(created.id, 'reject', { reason: 'Negalime' });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('rejected');
      await settled();
    });
  });
});
