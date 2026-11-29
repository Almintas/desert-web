import {
  addCalendarDays,
  parsePickupHours,
  type SettingsDto,
  shopToday,
  vilniusLocalToUtc,
} from '@desert-web/shared';
import type { Page } from '@playwright/test';
import {
  adminApi,
  createProduct,
  customer,
  env,
  expect,
  expectNoHorizontalScroll,
  fillCheckout,
  getSpecialOrderByToken,
  loginAdmin,
  placeSpecialOrder,
  setSpecialOrderSettings,
  test,
} from './support';

test.describe('Special orders (admin)', () => {
  test.afterAll(async () => {
    await setSpecialOrderSettings({ enabled: false, leadTimeDays: 7, maxDaysAhead: 90 });
  });

  test('enable in settings → request via the API → confirm → complete', async ({ page }) => {
    await setSpecialOrderSettings({ enabled: false, leadTimeDays: 7, maxDaysAhead: 90 });
    await loginAdmin(page);

    // 1. Settings: enable and change the day limits.
    await page.goto(`${env.adminUrl}/settings`);
    await expect(page.getByRole('heading', { name: 'Nustatymai', level: 1 })).toBeVisible();
    const enabled = page.getByLabel('Priimti specialius užsakymus');
    await expect(enabled).not.toBeChecked();
    await enabled.check();
    await page.getByLabel('Mažiausiai dienų iš anksto').fill('2');
    await page.getByLabel('Daugiausiai dienų į priekį').fill('60');
    await page.getByRole('button', { name: 'Išsaugoti', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Nustatymai išsaugoti.');
    await expect(page.getByLabel('Priimti specialius užsakymus')).toBeChecked();
    const config = await (await fetch(`${env.apiUrl}/special-orders/config`)).json();
    expect(config).toMatchObject({ enabled: true, leadTimeDays: 2, maxDaysAhead: 60 });

    // 2. A request via the API (like the web server).
    const product = await createProduct(
      `Makaronų rinkinys ${Date.now()}`,
      [{ name: '24 vnt.', priceCents: 3000 }],
      { specialOrder: { enabled: true, minQuantity: 5 } },
    );
    const desiredDate = addCalendarDays(shopToday(), 10);
    const who = customer();
    const { specialOrder, accessToken } = await placeSpecialOrder(
      [{ variantId: product.variants[0]!.id, quantity: 8 }],
      desiredDate,
      who,
      'Vestuvėms, be riešutų',
    );

    // 3. In the list (active by default) and in the navigation with the count of new ones.
    await page.goto(`${env.adminUrl}/special-orders`);
    await expect(page.locator('.sidebar .nav-count')).toBeVisible();
    const row = page.getByRole('row').filter({ hasText: specialOrder.requestNumber });
    await expect(row).toContainText('Nauja užklausa');
    await expect(row).toContainText(who.name);
    await expect(row).toContainText('≈ 240,00');
    await row.getByRole('link', { name: specialOrder.requestNumber }).click();
    await expect(
      page.getByRole('heading', { name: `Užklausa ${specialOrder.requestNumber}` }),
    ).toBeVisible();
    await expect(page.getByText('Vestuvėms, be riešutų')).toBeVisible();
    // A new request cannot be completed yet.
    await expect(page.getByRole('button', { name: 'Pažymėti įvykdyta' })).toHaveCount(0);

    // 4. Confirm: the final total, pickup day and time in Vilnius time, location.
    await page.getByRole('button', { name: 'Patvirtinti', exact: true }).click();
    await expect(page.getByLabel('Galutinė suma, €')).toHaveValue('240,00');
    await expect(page.getByLabel('Atsiėmimo diena')).toHaveValue(desiredDate);
    // The location and (if "HH:MM–HH:MM") the time are prefilled from the pickup settings.
    const { pickup } = await adminApi<SettingsDto>('GET', '/admin/settings');
    await expect(page.getByLabel('Atsiėmimo vieta')).toHaveValue(pickup.location);
    const hours = parsePickupHours(pickup.hours);
    if (hours) {
      await expect(page.getByLabel(/^Nuo/)).toHaveValue(hours.from);
      await expect(page.getByLabel(/^Iki/)).toHaveValue(hours.to);
    }
    // Without the time and location: form errors, the status does not change.
    await page.getByLabel(/^Nuo/).fill('');
    await page.getByLabel(/^Iki/).fill('');
    await page.getByLabel('Atsiėmimo vieta').fill('');
    await page.getByRole('button', { name: 'Patvirtinti užklausą' }).click();
    await expect(page.getByText('Patikrink pažymėtus laukus.')).toBeVisible();
    await expect(page.getByText('Įvesk atsiėmimo vietą')).toBeVisible();

    await page.getByLabel('Galutinė suma, €').fill('225,50');
    await page.getByLabel(/^Nuo/).fill('10:00');
    await page.getByLabel(/^Iki/).fill('12:30');
    await page.getByLabel('Atsiėmimo vieta').fill('Gedimino pr. 1, Vilnius');
    await page.getByLabel('Žinutė pirkėjui (neprivaloma)').fill('Kaina su dėžutėmis.');
    await page.getByRole('button', { name: 'Patvirtinti užklausą' }).click();
    await expect(page.getByRole('status')).toHaveText('Užklausa patvirtinta.');
    await expect(page.locator('.page-header .badge')).toHaveText('Patvirtinta');
    await expect(page.getByText('Gedimino pr. 1, Vilnius')).toBeVisible();
    await expect(page.getByText('Kaina su dėžutėmis.')).toBeVisible();

    const confirmed = await getSpecialOrderByToken<{
      status: string;
      confirmation: { totalCents: number; pickupFrom: string; pickupTo: string };
    }>(accessToken);
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.confirmation).toMatchObject({
      totalCents: 22_550,
      pickupFrom: vilniusLocalToUtc(`${desiredDate}T10:00`)!.toISOString(),
      pickupTo: vilniusLocalToUtc(`${desiredDate}T12:30`)!.toISOString(),
    });
    // A confirmed one can no longer be rejected.
    await expect(page.getByRole('button', { name: 'Atmesti' })).toHaveCount(0);

    // 5. Complete: marked as paid.
    await page.getByRole('button', { name: 'Pažymėti įvykdyta' }).click();
    await page.getByRole('button', { name: 'Taip, pažymėti įvykdyta' }).click();
    await expect(page.getByRole('status')).toHaveText('Užklausa pažymėta įvykdyta ir apmokėta.');
    await expect(page.locator('.page-header .badge')).toHaveText('Įvykdyta');
    await expect(page.getByText('Apmokėtas')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Veiksmai' })).toHaveCount(0);
    const history = page.locator('.history li');
    await expect(history).toHaveCount(3);
    await expect(history.nth(1)).toContainText('admin@e2e.test');

    const done = await adminApi<{ status: string; payment: { status: string } }>(
      'GET',
      `/admin/special-orders/${specialOrder.id}`,
    );
    expect(done).toMatchObject({ status: 'completed', payment: { status: 'paid' } });

    // In the active list the completed one is gone; it is in the "Įvykdytos" tab.
    await page.goto(`${env.adminUrl}/special-orders`);
    await expect(page.getByRole('row').filter({ hasText: specialOrder.requestNumber })).toHaveCount(
      0,
    );
    await page.getByRole('link', { name: /^Įvykdytos/ }).click();
    await expect(
      page.getByRole('row').filter({ hasText: specialOrder.requestNumber }),
    ).toBeVisible();
  });
});

test.describe('Special order (customer)', () => {
  const SETTINGS = { enabled: true, leadTimeDays: 3, maxDaysAhead: 60 };
  const quantityField = (page: Page, label: string) =>
    page.getByRole('textbox', { name: `Kiekis: ${label}` });
  const submit = (page: Page) => page.getByRole('button', { name: 'Pateikti užklausą' });

  test.afterAll(async () => {
    await setSpecialOrderSettings({ enabled: false, leadTimeDays: 7, maxDaysAhead: 90 });
  });

  test('request via the form → status page → the admin confirms → the customer sees the price and pickup', async ({
    page,
  }) => {
    await setSpecialOrderSettings(SETTINGS);
    const product = await createProduct(
      `Šventinis tortas ${Date.now()}`,
      [
        { name: '1 kg', priceCents: 2500 },
        { name: '2 kg', priceCents: 4800 },
      ],
      { specialOrder: { enabled: true, minQuantity: 5 }, allergens: ['milk'] },
    );
    const [small, big] = product.variants.map((v) => `${product.name} ${v.name}`) as [
      string,
      string,
    ];

    await page.goto(`${env.webUrl}/specialus-uzsakymas`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Specialus užsakymas' }),
    ).toBeVisible();
    await expect(page.locator('.special-facts')).toContainText(
      'Juos matysite užklausos puslapyje, kurio nuorodą gausite pateikę užklausą.',
    );
    await expect(page.locator('.special-facts')).not.toContainText('el. paštu');
    const card = page.locator('.special-product').filter({ hasText: product.name });
    await expect(card).toContainText('Mažiausias kiekis: 5 pakuotės');
    await expect(card).toContainText('Alergenai: pienas');

    // "+" from 0 jumps straight to the minimum quantity; the total is computed live.
    await card.getByRole('button', { name: `Didinti kiekį: ${small}` }).click();
    await expect(quantityField(page, small)).toHaveValue('5');
    await expect(page.locator('.special-estimate')).toContainText('125,00');

    // Too small a quantity: an error on the line after leaving the field.
    await quantityField(page, big).fill('2');
    await quantityField(page, big).blur();
    await expect(
      card.getByText('Mažiausias kiekis: 5 pakuotės', { exact: true }).last(),
    ).toBeVisible();
    await expect(quantityField(page, big)).toHaveAttribute('aria-invalid', 'true');
    await quantityField(page, big).fill('6');
    await expect(quantityField(page, big)).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('.special-estimate')).toContainText('413,00'); // 125 + 6 × 48

    const desiredDate = addCalendarDays(shopToday(), 10);
    await expect(page.getByLabel('Kada norėtumėte atsiimti?')).toHaveAttribute(
      'min',
      addCalendarDays(shopToday(), 3),
    );
    await page.getByLabel('Kada norėtumėte atsiimti?').fill(desiredDate);
    await page.getByLabel(/Papasakokite apie progą/).fill('Krikštynoms, baltos spalvos');
    const who = await fillCheckout(page);
    await expect(submit(page)).toBeEnabled();
    await submit(page).click();

    await expect(page).toHaveURL(/\/specialus-uzsakymas\/[A-Za-z0-9_-]{32}$/);
    const accessToken = page.url().split('/').pop()!;
    const created = await getSpecialOrderByToken<{
      status: string;
      desiredDate: string;
      customer: { email: string };
      items: { quantity: number }[];
      customerNotes: string;
      estimatedTotalCents: number;
    }>(accessToken);
    expect(created).toMatchObject({
      status: 'requested',
      desiredDate,
      customer: { email: who.email },
      customerNotes: 'Krikštynoms, baltos spalvos',
      estimatedTotalCents: 41_300,
    });
    expect(created.items.map((i) => i.quantity)).toEqual([5, 6]);

    // Status page: received, items with estimated prices, the date, the notes.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Užklausa SP-\d{4}-\d{4}$/);
    const requestNumber = (await page.getByRole('heading', { level: 1 }).textContent())!.replace(
      'Užklausa ',
      '',
    );
    await expect(page.locator('.status-pill')).toHaveText('Užklausa gauta');
    await expect(
      page.getByText('Užklausa gauta, netrukus patvirtinsime kainą ir atsiėmimo laiką.'),
    ).toBeVisible();
    await expect(page.locator('.order-lines')).toContainText('6 × 48,00');
    await expect(page.locator('.cart-total')).toContainText('413,00');
    await expect(page.getByText('Krikštynoms, baltos spalvos')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Išsisaugokite šią nuorodą' })).toBeVisible();
    await expect(page.getByText(who.email).first()).toBeVisible();
    // The E2E API has no RESEND_API_KEY: no customer emails, so we ask to come back via the link.
    const shopInfo = await (await fetch(`${env.apiUrl}/shop-info`)).json();
    expect(shopInfo.customerEmails).toBe(false);
    await expect(
      page.getByText(/Kai patvirtinsime kainą ir atsiėmimo laiką, jie atsiras šiame puslapyje/),
    ).toBeVisible();
    await expect(page.getByText(/parašysime el\. paštu/)).toHaveCount(0);

    // The admin confirms with a different final price.
    const admin = await page.context().newPage();
    await loginAdmin(admin);
    await admin.goto(`${env.adminUrl}/special-orders`);
    await admin
      .getByRole('row')
      .filter({ hasText: requestNumber })
      .getByRole('link', { name: requestNumber })
      .click();
    await admin.getByRole('button', { name: 'Patvirtinti', exact: true }).click();
    await admin.getByLabel('Galutinė suma, €').fill('399,90');
    await admin.getByLabel(/^Nuo/).fill('14:00');
    await admin.getByLabel(/^Iki/).fill('16:00');
    await admin.getByLabel('Atsiėmimo vieta').fill('Laisvės al. 10, Kaunas');
    await admin.getByLabel('Žinutė pirkėjui (neprivaloma)').fill('Tortus supakuosime dėžėse.');
    await admin.getByRole('button', { name: 'Patvirtinti užklausą' }).click();
    await expect(admin.getByRole('status')).toHaveText('Užklausa patvirtinta.');
    await admin.close();

    // The customer sees the final price (and the estimate, because they differ) and the pickup.
    await page.reload();
    await expect(page.locator('.status-pill')).toHaveText('Patvirtinta');
    const pickup = page.locator('.special-confirmation');
    await expect(pickup).toContainText('399,90');
    await expect(pickup).toContainText('orientacinė buvo 413,00');
    await expect(pickup).toContainText('14:00');
    await expect(pickup).toContainText('16:00');
    await expect(pickup).toContainText('Laisvės al. 10, Kaunas');
    await expect(pickup).toContainText('Tortus supakuosime dėžėse.');
    await expect(pickup).toContainText('Apmokėjimas atsiimant');
  });

  test('too small a quantity: an error on the line, the request is not sent', async ({ page }) => {
    await setSpecialOrderSettings(SETTINGS);
    const product = await createProduct(
      `Macarons dėžutė ${Date.now()}`,
      [{ name: '24 vnt.', priceCents: 3000 }],
      { specialOrder: { enabled: true, minQuantity: 10 } },
    );
    const label = `${product.name} ${product.variants[0]!.name}`;

    await page.goto(`${env.webUrl}/specialus-uzsakymas`);
    const card = page.locator('.special-product').filter({ hasText: product.name });
    await quantityField(page, label).fill('4');
    await quantityField(page, label).blur();
    const error = card.locator('.field-error');
    await expect(error).toHaveText('Mažiausias kiekis: 10 pakuočių');
    await expect(quantityField(page, label)).toHaveAttribute('aria-invalid', 'true');

    // On submit: stays in the form, focus on the first invalid field.
    await page.getByLabel('Kada norėtumėte atsiimti?').fill(addCalendarDays(shopToday(), 10));
    await fillCheckout(page);
    await expect(submit(page)).toBeEnabled();
    await submit(page).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Patikrinkite pažymėtus laukus.' }),
    ).toBeVisible();
    await expect(quantityField(page, label)).toBeFocused();
    await expect(page).toHaveURL(/\/specialus-uzsakymas$/);

    // "−" from too small a quantity goes back to 0: the error is gone.
    await card.getByRole('button', { name: `Mažinti kiekį: ${label}` }).click();
    await expect(quantityField(page, label)).toHaveValue('');
    await expect(error).toHaveCount(0);
  });

  test('the header link follows the settings; when disabled the form shows a notice', async ({
    page,
  }) => {
    // The header uses a cached (up to 60 s) config, so it is checked by reloading.
    test.setTimeout(240_000);
    const headerLink = page.locator('.site-header').getByRole('link', {
      name: 'Specialus užsakymas',
    });
    // The home page block (the text depends on the sale state).
    const homeLink = page.locator('main a[href="/specialus-uzsakymas"]');
    const reloadUntil = (count: number) =>
      expect(async () => {
        await page.reload();
        await expect(headerLink).toHaveCount(count, { timeout: 1_000 });
      }).toPass({ timeout: 100_000, intervals: [2_000, 5_000] });

    await setSpecialOrderSettings(SETTINGS);
    await createProduct(`Tortas šventei ${Date.now()}`, undefined, {
      specialOrder: { enabled: true, minQuantity: 2 },
    });

    // Enabled: the link fits in the 360 px header next to the logo and leads to the form.
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(env.webUrl);
    await reloadUntil(1);
    await expectNoHorizontalScroll(page);
    const [link, header, wordmark] = await Promise.all([
      headerLink.boundingBox(),
      page.locator('.site-header-inner').boundingBox(),
      page.locator('.site-header .wordmark').boundingBox(),
    ]);
    expect(link!.x + link!.width).toBeLessThanOrEqual(header!.x + header!.width);
    expect(link!.x).toBeGreaterThanOrEqual(wordmark!.x + wordmark!.width);
    await expect(homeLink).toBeVisible();
    await headerLink.click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Specialus užsakymas' }),
    ).toBeVisible();

    // Disabled: the form shows a notice right away, the header link and the block disappear.
    await setSpecialOrderSettings({ ...SETTINGS, enabled: false });
    await page.goto(`${env.webUrl}/specialus-uzsakymas`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Šiuo metu specialių užsakymų nepriimame' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Į parduotuvę' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pateikti užklausą' })).toHaveCount(0);
    await page.goto(env.webUrl);
    await reloadUntil(0);
    await expect(homeLink).toHaveCount(0);
  });
});
