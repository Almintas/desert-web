import type { AdminSaleWindowDto } from '@desert-web/shared';
import { adminApi, createProduct, env, expect, openWindow, test } from './support';

test.describe('SEO and cache', () => {
  test('robots.txt and sitemap.xml', async ({ request }) => {
    const robots = await request.get(`${env.webUrl}/robots.txt`);
    expect(robots.status()).toBe(200);
    const text = await robots.text();
    expect(text).toContain('Disallow: /uzsakymas/');
    expect(text).toContain('Disallow: /specialus-uzsakymas/');
    expect(text).toMatch(/Sitemap: https?:\/\/[^\s]+\/sitemap\.xml/);

    const sitemap = await request.get(`${env.webUrl}/sitemap.xml`);
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    expect(xml).toContain('/privatumas</loc>');
    expect(xml).toContain('/taisykles</loc>');
    expect(xml).not.toContain('/uzsakymas');
  });

  test('Bakery JSON-LD on the home page', async ({ page }) => {
    await page.goto(env.webUrl);
    const json = await page.locator('script[type="application/ld+json"]').first().textContent();
    const data = JSON.parse(json!) as Record<string, unknown>;
    expect(data).toMatchObject({ '@context': 'https://schema.org', '@type': 'Bakery' });
    expect(typeof data.name).toBe('string');
  });

  test('revalidation: 401 without the secret; after an admin change the page is new right away', async ({
    page,
    request,
  }) => {
    const denied = await request.post(`${env.webUrl}/api/revalidate`, {
      data: { tags: ['sale-windows'] },
    });
    expect(denied.status()).toBe(401);
    const wrongTag = await request.post(`${env.webUrl}/api/revalidate`, {
      data: { tags: ['viskas'] },
      headers: { 'X-Internal-Secret': env.internalSecret },
    });
    expect(wrongTag.status()).toBe(400);

    const product = await createProduct(`Talpyklos tortas ${Date.now()}`);
    const w = await openWindow([{ product }]);
    await page.goto(env.webUrl);
    await expect(page.getByRole('heading', { level: 2, name: w.title })).toBeVisible();

    // After the name changes the admin API clears the web cache: after a reload it is new right away (not after 15 s).
    const renamed = `${w.title} (pakeista)`;
    const current = await adminApi<AdminSaleWindowDto>('GET', `/admin/sale-windows/${w.id}`);
    await adminApi('PUT', `/admin/sale-windows/${w.id}`, {
      title: renamed,
      opensAt: current.opensAt,
      closesAt: current.closesAt,
      fulfillment: current.fulfillment,
      giftWrap: current.giftWrap,
      pickupDates: current.pickupDates,
      items: current.items.map((i) => ({
        productId: i.productId,
        variantId: i.variantId,
        priceCents: i.priceCents,
        quantityTotal: i.quantityTotal,
        giftWrapAllowed: i.giftWrapAllowed,
      })),
    });
    await page.reload();
    await expect(page.getByRole('heading', { level: 2, name: renamed })).toBeVisible({
      timeout: 3_000,
    });
  });
});
