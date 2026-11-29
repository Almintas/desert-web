import { addCalendarDays, shopToday } from '@desert-web/shared';
import type { Page } from '@playwright/test';
import {
  addToCart,
  createProduct,
  env,
  expect,
  expectNoHorizontalScroll,
  openWindow,
  placeOrder,
  publishUpcomingWindow,
  resetWindows,
  setSpecialOrderSettings,
  test,
} from './support';

/**
 * Ekrano nuotraukos peržiūrai (ne palyginimui): `E2E_SCREENSHOTS=1 pnpm e2e -- visual`.
 * Nuotraukos: e2e/screenshots/<plotis>/<pavadinimas>.png. Be kintamojo praleidžiama.
 */
test.skip(process.env.E2E_SCREENSHOTS !== '1', 'tik su E2E_SCREENSHOTS=1');

const VIEWPORTS = [
  { name: '375', width: 375, height: 812, mobile: true },
  { name: '1440', width: 1440, height: 900, mobile: false },
] as const;

const firstDay = () => addCalendarDays(shopToday(new Date(Date.now() + 48 * 3600e3)), 1);

for (const vp of VIEWPORTS) {
  test.describe(`ekrano nuotraukos ${vp.name}`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.mobile,
      hasTouch: vp.mobile,
    });

    const shot = async (page: Page, name: string) => {
      await page.waitForLoadState('networkidle');
      await expectNoHorizontalScroll(page);
      await page.screenshot({
        path: `screenshots/${vp.name}/${name}.png`,
        fullPage: true,
        animations: 'disabled',
      });
    };

    test('pirkėjo puslapiai', async ({ page }) => {
      test.setTimeout(180_000);
      await setSpecialOrderSettings({ enabled: true, leadTimeDays: 3, maxDaysAhead: 60 });
      const macarons = await createProduct(
        'Apelsininiai macarons',
        [
          { name: '6 vnt. dėžutė', priceCents: 1200 },
          { name: '12 vnt. dėžutė', priceCents: 2200 },
        ],
        {
          description: 'Traškūs migdolų sausainiai su apelsinų ganache įdaru.',
          allergens: ['eggs', 'milk', 'nuts'],
          specialOrder: { enabled: true, minQuantity: 10 },
        },
      );
      const cake = await createProduct('Medaus tortas', [{ name: '1 kg', priceCents: 2800 }], {
        description: 'Sluoksniuotas medaus tortas su grietinės kremu.',
        allergens: ['gluten', 'eggs', 'milk'],
      });

      // Nėra prekybos.
      await resetWindows();
      await page.goto(env.webUrl);
      await shot(page, '01-home-nera-prekybos');

      // Būsima prekyba.
      await publishUpcomingWindow(
        [{ product: macarons }, { product: cake }],
        'Kalėdinis pardavimas',
      );
      await page.goto(env.webUrl);
      await shot(page, '02-home-busima');

      // Vyksta prekyba, viena atsiėmimo diena.
      const day = firstDay();
      const one = await openWindow(
        [{ product: macarons }, { product: cake }],
        'Kalėdinis pardavimas',
        {
          pickupDates: [day],
        },
      );
      await page.goto(env.webUrl);
      await shot(page, '03-home-vyksta');
      await addToCart(page, one.items[0]!, 2);
      await page.goto(`${env.webUrl}/uzsakymas`);
      await expect(page.getByRole('heading', { level: 1, name: 'Užsakymas' })).toBeVisible();
      await shot(page, '04-checkout-viena-diena');

      const { accessToken } = await placeOrder(one, [
        { variantId: one.items[0]!.variantId, quantity: 2 },
        { variantId: one.items[1]!.variantId, quantity: 1 },
      ]);
      await page.goto(`${env.webUrl}/uzsakymas/${accessToken}`);
      await shot(page, '05-patvirtinimas');

      // Dvi atsiėmimo dienos.
      const two = await openWindow(
        [{ product: macarons }, { product: cake }],
        'Naujametis pardavimas',
        {
          pickupDates: [day, addCalendarDays(day, 1)],
        },
      );
      await page.goto(env.webUrl);
      await addToCart(page, two.items[1]!, 1);
      await page.goto(`${env.webUrl}/uzsakymas`);
      await expect(page.getByRole('group', { name: 'Atsiėmimo diena' })).toBeVisible();
      await shot(page, '06-checkout-dvi-dienos');

      await page.goto(`${env.webUrl}/specialus-uzsakymas`);
      await shot(page, '07-specialus-uzsakymas');

      await page.goto(`${env.webUrl}/privatumas`);
      await shot(page, '08-privatumas');
      await page.goto(`${env.webUrl}/taisykles`);
      await shot(page, '09-taisykles');

      await page.goto(`${env.webUrl}/nera-tokio-puslapio`);
      await shot(page, '10-404-tuscia');
      const pieces = page.getByRole('button', { name: /macaron: įdėti į dėžutę$/ });
      await pieces.first().focus();
      for (let i = 0; i < 6; i++) await page.keyboard.press('Enter');
      await expect(page.getByText(/Dėžutė pilna!/)).toBeVisible();
      await shot(page, '11-404-pilna');
    });
  });
}

test.describe('pirmas ekranas telefone (390×844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('vykstant prekybai pirmos kortelės viršus ≤ 650 px', async ({ page }) => {
    const cake = await createProduct('Medaus tortas', [{ name: '1 kg', priceCents: 2800 }]);
    await openWindow([{ product: cake }], 'Kalėdinis pardavimas', { pickupDates: [firstDay()] });
    await page.goto(env.webUrl);
    const box = await page.locator('.product-card').first().boundingBox();
    console.log(`[visual] pirmos kortelės viršus: ${Math.round(box!.y)} px`);
    expect(box!.y).toBeLessThanOrEqual(650);
  });
});
