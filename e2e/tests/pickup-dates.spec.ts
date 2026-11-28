import {
  addCalendarDays,
  DEFAULT_PICKUP_INFO,
  formatPickupDate,
  formatPickupDates,
  formatPickupDay,
  formatPickupDayShort,
  formatPickupLine,
  pickupWeekday,
  shopToday,
} from '@desert-web/shared';
import {
  addToCart,
  createProduct,
  env,
  expect,
  fillCheckout,
  loginAdmin,
  openWindow,
  submitButton,
  test,
} from './support';

/** Dienos po lango uždarymo (support.openWindow uždaro po 48 val.). */
const firstDay = () => addCalendarDays(shopToday(new Date(Date.now() + 48 * 3600e3)), 1);

test.describe('Atsiėmimo dienos pirkėjui', () => {
  test('viena diena: rodoma žingsniuose, užsakyme ir patvirtinime', async ({ page }) => {
    const day = firstDay();
    const cake = await createProduct(`Aguonų pyragas ${Date.now()}`);
    const w = await openWindow([{ product: cake, quantity: 5 }], undefined, { pickupDates: [day] });

    await page.goto(env.webUrl);
    await expect(page.locator('.order-steps')).toContainText(
      `Atsiimkite ${formatPickupLine(day, DEFAULT_PICKUP_INFO)}`,
    );
    await addToCart(page, w.items[0]!, 1);
    await page.getByRole('link', { name: 'Užsakyti', exact: true }).click();

    // Viena diena: pasirinkti nereikia, ji matoma suvestinėje.
    await expect(page.getByRole('group', { name: 'Atsiėmimo diena' })).toHaveCount(0);
    await expect(page.locator('.checkout-facts')).toContainText(
      `Atsiėmimas: ${formatPickupLine(day, DEFAULT_PICKUP_INFO)}`,
    );
    await fillCheckout(page);
    await expect(submitButton(page)).toBeEnabled();
    await submitButton(page).click();

    await expect(page).toHaveURL(/\/uzsakymas\/[A-Za-z0-9_-]{32}$/);
    await expect(page.locator('.pickup-hero')).toContainText(
      `Atsiimkite ${formatPickupDay(day)} (${pickupWeekday(day)}), ${DEFAULT_PICKUP_INFO.hours}`,
    );
    await expect(page.locator('.pickup-hero')).toContainText(DEFAULT_PICKUP_INFO.location);
  });

  test('dvi dienos: diena privaloma, pasirinkta matoma patvirtinime ir atsiėmimo sąraše', async ({
    page,
  }) => {
    const day1 = firstDay();
    const day2 = addCalendarDays(day1, 1);
    const cake = await createProduct(`Medaus tortas ${Date.now()}`);
    const w = await openWindow([{ product: cake, quantity: 5 }], `Šventinis ${Date.now()}`, {
      pickupDates: [day1, day2],
    });

    await page.goto(env.webUrl);
    await expect(page.locator('.order-steps')).toContainText(
      `Atsiimkite ${formatPickupDates([day1, day2])}`,
    );
    await addToCart(page, w.items[0]!, 2);
    await page.getByRole('link', { name: 'Užsakyti', exact: true }).click();

    const choice = page.getByRole('group', { name: 'Atsiėmimo diena' });
    await expect(choice.getByRole('radio')).toHaveCount(2);
    await fillCheckout(page);
    await expect(submitButton(page)).toBeEnabled();
    // Be pasirinkimo nesiunčiama.
    await submitButton(page).click();
    await expect(choice.getByText('Pasirinkite atsiėmimo dieną.')).toBeVisible();
    await expect(page).toHaveURL(/\/uzsakymas$/);

    await choice.getByRole('radio', { name: formatPickupDate(day2) }).check();
    await expect(choice.getByText('Pasirinkite atsiėmimo dieną.')).toHaveCount(0);
    await expect(page.locator('.checkout-facts')).toContainText(
      formatPickupLine(day2, DEFAULT_PICKUP_INFO),
    );
    await submitButton(page).click();
    await expect(page).toHaveURL(/\/uzsakymas\/[A-Za-z0-9_-]{32}$/);
    await expect(page.locator('.pickup-hero')).toContainText(
      `${formatPickupDay(day2)} (${pickupWeekday(day2)})`,
    );

    // Admin: atsiėmimo sąrašas pagal dieną (numatyta artimiausia: pirmoji diena).
    await loginAdmin(page);
    await page.goto(`${env.adminUrl}/sale-windows/${w.id}/pickup`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `Atsiėmimo sąrašas: ${formatPickupDate(day1)}`,
    );
    await expect(page.getByText('Šią dieną užsakymų nėra.')).toBeVisible();
    await page.getByRole('link', { name: formatPickupDate(day2) }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `Atsiėmimo sąrašas: ${formatPickupDate(day2)}`,
    );
    await expect(page.locator('.pickup-card')).toHaveCount(1);
    // Spaudinio antraštėje (ta pati h1) diena; „Visos dienos“ rodo dieną prie užsakymo.
    await page.getByRole('link', { name: 'Visos dienos' }).click();
    await expect(page.locator('.pickup-card').first()).toContainText(formatPickupDayShort(day2));
  });
});
