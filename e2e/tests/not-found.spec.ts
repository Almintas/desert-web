import { env, expect, test } from './support';

test.describe('404 "Pasiklydęs macaron"', () => {
  test('unknown address: 404, a Lithuanian heading, "Į parduotuvę" works', async ({ page }) => {
    const response = await page.goto(`${env.webUrl}/sio-puslapio-nera`);
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle(/Puslapis nerastas/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Šio puslapio dėžutėje nėra' }),
    ).toBeVisible();
    // The button is visible right away, playing is optional.
    const home = page.getByRole('main').getByRole('link', { name: 'Į parduotuvę' });
    await expect(home).toBeInViewport();
    await home.click();
    await expect(page).toHaveURL(new RegExp(`^${env.webUrl}/?$`));
  });

  test('6 macarons with the keyboard: "Dėžutė pilna", "Pradėti iš naujo" returns the macarons', async ({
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

  test('dragging with the mouse puts a macaron in the box', async ({ page }) => {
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
