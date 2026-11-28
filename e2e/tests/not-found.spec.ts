import { env, expect, test } from './support';

test.describe('404 „Pasiklydęs macaron“', () => {
  test('nežinomas adresas: 404, lietuviška antraštė, „Į parduotuvę“ veikia', async ({ page }) => {
    const response = await page.goto(`${env.webUrl}/sio-puslapio-nera`);
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle(/Puslapis nerastas/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Šio puslapio dėžutėje nėra' }),
    ).toBeVisible();
    // Mygtukas matomas iš karto, žaisti nebūtina.
    const home = page.getByRole('main').getByRole('link', { name: 'Į parduotuvę' });
    await expect(home).toBeInViewport();
    await home.click();
    await expect(page).toHaveURL(new RegExp(`^${env.webUrl}/?$`));
  });

  test('6 macarons klaviatūra: „Dėžutė pilna“, „Pradėti iš naujo“ grąžina macarons', async ({
    page,
  }) => {
    await page.goto(`${env.webUrl}/nera-tokio-puslapio`);
    const pieces = page.getByRole('button', { name: /macaron: įdėti į dėžutę$/ });
    await expect(pieces).toHaveCount(6);
    await pieces.first().focus();
    for (let i = 1; i <= 6; i++) {
      await page.keyboard.press(i % 2 === 0 ? 'Space' : 'Enter');
      if (i < 6)
        await expect(page.getByRole('status').filter({ hasText: `${i} iš 6` })).toBeAttached();
    }
    await expect(page.getByText('Dėžutė pilna! Tikri macarons laukia parduotuvėje.')).toBeVisible();
    await expect(pieces).toHaveCount(0);
    const restart = page.getByRole('button', { name: 'Pradėti iš naujo' });
    await expect(restart).toBeFocused();
    await restart.click();
    await expect(pieces).toHaveCount(6);
  });

  test('tempiant pele macaron atsiduria dėžutėje', async ({ page }) => {
    await page.goto(`${env.webUrl}/dar-vienas-nezinomas`);
    const piece = page.getByRole('button', { name: /macaron: įdėti į dėžutę$/ }).first();
    const box = page.locator('.macaron-box');
    const from = (await piece.boundingBox())!;
    const to = (await box.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByRole('button', { name: /macaron: įdėti į dėžutę$/ })).toHaveCount(5);
    await expect(box).toHaveAttribute('aria-label', 'Dovanų dėžutė: 1 iš 6 macarons');
  });
});
