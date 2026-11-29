import { SHOP_NAME } from '@desert-web/shared';
import { getShopInfo } from '@/lib/shop-info';

/**
 * The home page tagline: the page h1 in all states. Texts from admin settings
 * (an empty second line is not shown; an empty tagline: the shop name, so the h1 stays).
 * `compact`: smaller during a sale on a phone, so the first item is visible on the first screen.
 */
export async function Hero({ compact = false }: { compact?: boolean }) {
  const { texts } = await getShopInfo();
  return (
    <section className={compact ? 'hero compact' : 'hero'} aria-labelledby="hero-title">
      <h1 id="hero-title" className="hero-title">
        {texts.tagline || SHOP_NAME}
      </h1>
      {texts.subtagline ? <p className="hero-sub">{texts.subtagline}</p> : null}
    </section>
  );
}
