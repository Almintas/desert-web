import { addToCart, createProduct, env, expect, openWindow, test } from './support';

test.describe('Pirkimo taisyklės ir privatumas', () => {
  test('poraštėje nuorodos; taisyklės ir privatumas su teisiniais skyriais', async ({ page }) => {
    await page.goto(`${env.webUrl}/privatumas`);
    const footer = page.locator('.site-footer');
    await expect(footer.getByRole('link', { name: 'Privatumas' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Kuo remdamiesi tvarkome duomenis' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Kiek laiko saugome' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Jūsų teisės' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'vdai.lrv.lt' })).toHaveAttribute(
      'href',
      'https://vdai.lrv.lt',
    );

    await footer.getByRole('link', { name: 'Pirkimo taisyklės' }).click();
    await expect(page).toHaveURL(/\/taisykles$/);
    await expect(page).toHaveTitle(/Pirkimo taisyklės/);
    await expect(page.getByRole('heading', { level: 1, name: 'Pirkimo taisyklės' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Teisė atsisakyti sutarties' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'vvtat.lt' })).toHaveAttribute(
      'href',
      'https://vvtat.lt',
    );
    // ES ginčų sprendimo internetu platforma uždaryta 2025 m.: nuorodos nėra.
    await expect(page.locator('a[href*="ec.europa.eu/consumers/odr"]')).toHaveCount(0);
  });

  test('užsakymo formoje sutikimas su taisyklėmis ir nuoroda', async ({ page }) => {
    const cake = await createProduct(`Taisyklių tortas ${Date.now()}`);
    const w = await openWindow([{ product: cake, quantity: 5 }]);
    await page.goto(env.webUrl);
    await addToCart(page, w.items[0]!, 1);
    await page.goto(`${env.webUrl}/uzsakymas`);
    const line = page.locator('.privacy-line');
    await expect(line).toContainText('Užsakydami sutinkate su pirkimo taisyklėmis');
    await expect(line.getByRole('link', { name: 'pirkimo taisyklėmis' })).toHaveAttribute(
      'href',
      '/taisykles',
    );
  });
});
