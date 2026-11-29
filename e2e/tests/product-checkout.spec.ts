import type { Page } from '@playwright/test';
import {
  addToCart,
  createProduct,
  env,
  expect,
  itemLabel,
  openWindow,
  placeOrder,
  publishUpcomingWindow,
  submitButton,
  test,
  type WindowItem,
} from './support';

/**
 * An item card leads to the order page (`?preke=<variantId>`): the item is shown there with a quantity
 * picker, and the contact fields are locked while the cart is empty.
 */
test.describe('Item on the order page', () => {
  const cardLink = (page: Page, item: WindowItem) =>
    page.getByRole('link', {
      name: `${item.productName}, ${item.variantName} – peržiūrėti ir užsakyti`,
    });
  const panel = (page: Page, item: WindowItem) =>
    page.getByRole('region', { name: item.productName });
  const nameField = (page: Page) => page.getByLabel('Vardas', { exact: true });
  const lockedNote = (page: Page) =>
    page.getByText('Pirmiausia pasirinkite kiekį – tada galėsite įvesti savo duomenis.');

  test('clicking a card opens the item, the form unlocks once a quantity is chosen', async ({
    page,
  }) => {
    const cake = await createProduct(
      `Braškių sūrio pyragas ${Date.now()}`,
      [{ name: 'visas (8 gab.)', priceCents: 3200 }],
      { description: 'Su šviežiomis braškėmis.\nLaikyti šaldytuve.', allergens: ['milk'] },
    );
    const w = await openWindow([{ product: cake, quantity: 10 }]);
    const item = w.items[0]!;

    await page.goto(env.webUrl);
    await cardLink(page, item).click();
    await expect(page).toHaveURL(new RegExp(`/uzsakymas\\?preke=${item.variantId}$`));

    const selected = panel(page, item);
    await expect(selected).toContainText('Su šviežiomis braškėmis.');
    await expect(selected).toContainText('Laikyti šaldytuve.');
    await expect(selected).toContainText('Alergenai: pienas');
    await expect(selected).toContainText('Pasirinkite kiekį');
    await expect(page.getByRole('heading', { level: 2, name: item.productName })).toBeFocused();
    await expect(page.getByText('Krepšelis tuščias.')).toBeVisible();
    await expect(nameField(page)).toBeDisabled();
    await expect(lockedNote(page)).toBeVisible();
    await expect(submitButton(page)).toBeDisabled();
    await expect(submitButton(page)).toHaveText('Užsakyti');

    await selected.getByRole('button', { name: `Didinti kiekį: ${itemLabel(item)}` }).click();
    await expect(nameField(page)).toBeEnabled();
    await expect(lockedNote(page)).toHaveCount(0);
    await expect(selected).not.toContainText('Pasirinkite kiekį');
    const lines = page.locator('.cart-line');
    await expect(lines).toHaveCount(1);
    await expect(lines.first()).toContainText(item.productName);
    await expect(page.locator('.cart-total')).toContainText('32,00');

    // After a reload the same item is shown with the current quantity.
    await page.reload();
    await expect(selected.getByRole('group', { name: `Kiekis: ${itemLabel(item)}` })).toContainText(
      '1',
    );
    await expect(nameField(page)).toBeEnabled();

    await page.getByRole('link', { name: '+ Pridėti kitų desertų' }).click();
    await expect(page).toHaveURL(new RegExp(`^${env.webUrl}/?$`));
    await expect(page.getByRole('region', { name: 'Krepšelis' })).toContainText('1 prekė');
  });

  test('the cart bar summary returns to the last opened item, "Užsakyti" to the order', async ({
    page,
  }) => {
    const first = await createProduct(`Obuolių pyragas ${Date.now()}`);
    const cake = await createProduct(`Aviečių tortas ${Date.now()}`);
    const w = await openWindow([
      { product: first, quantity: 10 },
      { product: cake, quantity: 10 },
    ]);
    const item = w.items.find((i) => i.productName === cake.name)!;

    await page.goto(env.webUrl);
    await cardLink(page, item).click();
    await expect(page).toHaveURL(new RegExp(`/uzsakymas\\?preke=${item.variantId}$`));
    const increase = panel(page, item).getByRole('button', {
      name: `Didinti kiekį: ${itemLabel(item)}`,
    });
    await increase.click();
    await increase.click();
    await page.getByRole('link', { name: '+ Pridėti kitų desertų' }).click();
    await expect(page).toHaveURL(new RegExp(`^${env.webUrl}/?$`));

    const bar = page.getByRole('region', { name: 'Krepšelis' });
    const summary = bar.getByRole('link', { name: /^Peržiūrėti krepšelį: 2 prekės, / });
    const order = bar.getByRole('link', { name: 'Užsakyti', exact: true });
    await expect(summary).toHaveAttribute('href', `/uzsakymas?preke=${item.variantId}`);

    // The summary takes the whole bar left of the button: we click the empty space right next to the button.
    const [summaryBox, orderBox] = [await summary.boundingBox(), await order.boundingBox()];
    expect(summaryBox!.x).toBe(0);
    expect(summaryBox!.x + summaryBox!.width).toBeCloseTo(orderBox!.x, 0);
    await summary.click({ position: { x: summaryBox!.width - 5, y: summaryBox!.height / 2 } });
    await expect(page).toHaveURL(new RegExp(`/uzsakymas\\?preke=${item.variantId}$`));
    await expect(page.getByRole('heading', { level: 2, name: item.productName })).toBeVisible();
    await expect(panel(page, item).getByRole('group')).toContainText('2');

    await page.getByRole('link', { name: '← Atgal į desertus' }).click();
    await order.click();
    await expect(page).toHaveURL(new RegExp(`/uzsakymas$`));
    await expect(page.getByRole('heading', { level: 2, name: item.productName })).toHaveCount(0);
  });

  test('card quantity buttons add without leaving the page, the image opens the item', async ({
    page,
  }) => {
    const cake = await createProduct(`Medaus tortas ${Date.now()}`);
    const w = await openWindow([{ product: cake, quantity: 10 }]);
    const item = w.items[0]!;

    await page.goto(env.webUrl);
    await addToCart(page, item, 2);
    await expect(page).toHaveURL(new RegExp(`^${env.webUrl}/?$`));
    await expect(page.getByRole('region', { name: 'Krepšelis' })).toContainText('2 prekės');

    // The whole card is a link: clicking the image opens the item.
    const card = page.getByRole('listitem').filter({ hasText: item.productName });
    await card.locator('.product-image').click({ force: true });
    await expect(page).toHaveURL(new RegExp(`/uzsakymas\\?preke=${item.variantId}$`));
    await expect(panel(page, item).getByRole('group')).toContainText('2');
    await expect(nameField(page)).toBeEnabled();
  });

  test('a product with two variants: both are shown, the URL variant is highlighted', async ({
    page,
  }) => {
    const pie = await createProduct(`Moliūgų pyragas ${Date.now()}`, [
      { name: '3 vnt.', priceCents: 4000 },
      { name: '6 vnt.', priceCents: 7000 },
    ]);
    const other = await createProduct(`Citrinų tortas ${Date.now()}`);
    const w = await openWindow([
      { product: pie, variant: 0 },
      { product: pie, variant: 1 },
      { product: other },
    ]);
    const small = w.items.find((i) => i.variantId === pie.variants[0]!.id)!;
    const big = w.items.find((i) => i.variantId === pie.variants[1]!.id)!;

    await page.goto(env.webUrl);
    await cardLink(page, big).click();
    const selected = panel(page, big);
    const options = selected.locator('.variant-option');
    await expect(options).toHaveCount(2);
    await expect(options.nth(0)).toContainText('3 vnt.');
    await expect(options.nth(0)).toContainText('40,00');
    await expect(options.nth(1)).toContainText('6 vnt.');
    await expect(options.nth(1)).toContainText('70,00');
    await expect(selected.locator('.variant-option.selected')).toContainText('6 vnt.');
    await expect(selected).not.toContainText(other.name);

    await selected.getByRole('button', { name: `Didinti kiekį: ${itemLabel(small)}` }).click();
    await expect(page.locator('.cart-line')).toHaveCount(1);
    await expect(page.locator('.cart-line')).toContainText('3 vnt.');
    await expect(nameField(page)).toBeEnabled();
  });

  test('an invalid item or an item of another window is ignored', async ({ page }) => {
    const first = await createProduct(`Pirmo lango tortas ${Date.now()}`);
    const second = await createProduct(`Antro lango tortas ${Date.now()}`);
    const w1 = await openWindow([{ product: first }]);
    const w2 = await openWindow([{ product: second }], undefined, { reset: false });

    for (const query of [
      `langas=${w1.id}&preke=nera-tokios`,
      `langas=${w1.id}&preke=${w2.items[0]!.variantId}`,
    ]) {
      await page.goto(`${env.webUrl}/uzsakymas?${query}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Užsakymas');
      await expect(page.locator('.selected-product')).toHaveCount(0);
      await expect(page.getByText('Krepšelis tuščias.')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Rinktis desertus' })).toBeVisible();
      await expect(nameField(page)).toBeDisabled();
      await expect(lockedNote(page)).toBeVisible();
    }
  });

  test('after emptying the cart the form is locked again, the entered data stays', async ({
    page,
  }) => {
    const cake = await createProduct(`Morkų tortas ${Date.now()}`);
    const w = await openWindow([{ product: cake, quantity: 10 }]);
    const item = w.items[0]!;

    await page.goto(`${env.webUrl}/uzsakymas?preke=${item.variantId}`);
    const selected = panel(page, item);
    const plus = selected.getByRole('button', { name: `Didinti kiekį: ${itemLabel(item)}` });
    await plus.click();
    await nameField(page).fill('Ona Onaitė');

    await page.getByRole('button', { name: `Pašalinti: ${itemLabel(item)}` }).click();
    await expect(nameField(page)).toBeDisabled();
    await expect(nameField(page)).toHaveValue('Ona Onaitė');
    await expect(lockedNote(page)).toBeVisible();
    await expect(submitButton(page)).toBeDisabled();
    await expect(selected).toContainText('Pasirinkite kiekį');

    await plus.click();
    await expect(nameField(page)).toBeEnabled();
    await expect(nameField(page)).toHaveValue('Ona Onaitė');
  });

  test('a sold-out item: information and "Išparduota" are shown', async ({ page }) => {
    const cake = await createProduct(`Obuolių pyragas ${Date.now()}`, undefined, {
      description: 'Su cinamonu.',
    });
    const w = await openWindow([{ product: cake, quantity: 1 }]);
    const item = w.items[0]!;
    await placeOrder(w, [{ variantId: item.variantId, quantity: 1 }]);

    await page.goto(env.webUrl);
    await cardLink(page, item).click();
    const selected = panel(page, item);
    await expect(selected).toContainText('Su cinamonu.');
    await expect(selected.locator('.variant-sold-out')).toHaveText('Išparduota');
    await expect(selected.getByRole('group')).toHaveCount(0);
    await expect(selected).not.toContainText('Pasirinkite kiekį');
    await expect(nameField(page)).toBeDisabled();
  });

  test('an upcoming window card is not a link', async ({ page }) => {
    const cake = await createProduct(`Būsimas tortas ${Date.now()}`);
    await publishUpcomingWindow([{ product: cake }]);

    await page.goto(env.webUrl);
    await expect(page.getByText(cake.name)).toBeVisible();
    await expect(page.getByRole('link', { name: /peržiūrėti ir užsakyti/ })).toHaveCount(0);
  });
});
