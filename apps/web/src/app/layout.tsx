import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  formatPhone,
  SELLER_BUSINESS_ID_LABEL,
  sellerDisplayName,
  SHOP_NAME,
  telHref,
} from '@desert-web/shared';
import { HeaderCart } from '@/components/header-cart';
import { SocialLinks } from '@/components/social-links';
import { Wordmark } from '@/components/wordmark';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/legal';
import { SHOP_DESCRIPTION } from '@/lib/shop';
import { siteUrl } from '@/lib/site-url';
import { getShopInfo } from '@/lib/shop-info';
import {
  getCachedSpecialOrderConfig,
  SPECIAL_ORDER_PATH,
  specialOrdersOffered,
} from '@/lib/special-orders';
import { loadCachedCurrentWindows } from '@/lib/window';
import { bodyFont, displayFont, headingFont } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: SHOP_NAME, template: `%s · ${SHOP_NAME}` },
  description: SHOP_DESCRIPTION,
  applicationName: SHOP_NAME,
  // Next adds the image and icons itself (opengraph-image.tsx, icon.svg, apple-icon.tsx).
  openGraph: { type: 'website', siteName: SHOP_NAME, locale: 'lt_LT' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Like --bg: the browser bar (Android, Safari) blends with the top of the page.
  themeColor: '#fbf6f0',
  colorScheme: 'light',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Seller details and social networks from admin settings (API error: defaults).
  // The special order link only when they are accepted (cached for 60 s; API error: not shown).
  // For the cart indicator: open windows (cached for 15 s; API error: no indicator).
  const [{ seller, social }, specialConfig, current] = await Promise.all([
    getShopInfo(),
    getCachedSpecialOrderConfig(),
    loadCachedCurrentWindows(),
  ]);
  const specialOffered = specialOrdersOffered(specialConfig);
  const openWindowIds = current?.openWindows.map((w) => w.id) ?? [];
  return (
    <html
      lang="lt"
      className={`${displayFont.variable} ${headingFont.variable} ${bodyFont.variable}`}
    >
      <body>
        <a href="#turinys" className="skip-link">
          Pereiti prie turinio
        </a>
        <header className="site-header">
          <div className="site-header-inner">
            <Wordmark href="/" />
            {specialOffered || openWindowIds.length > 0 ? (
              <nav aria-label="Pagrindinė navigacija" className="header-nav">
                {specialOffered ? (
                  <Link
                    href={SPECIAL_ORDER_PATH}
                    className="header-link"
                    aria-label="Specialus užsakymas"
                  >
                    {/* On a narrow screen a short label on one line. */}
                    <span className="header-link-short" aria-hidden="true">
                      Šventėms
                    </span>
                    <span className="header-link-full" aria-hidden="true">
                      Specialus užsakymas
                    </span>
                  </Link>
                ) : null}
                {openWindowIds.length > 0 ? <HeaderCart windowIds={openWindowIds} /> : null}
              </nav>
            ) : null}
          </div>
        </header>
        <main id="turinys" className="container">
          {children}
        </main>
        <footer className="site-footer">
          <div className="site-footer-inner">
            <p className="footer-shop">{SHOP_NAME}</p>
            {/* Each field on its own line; empty ones are skipped. */}
            <p>
              Parduoda: {sellerDisplayName(seller)}
              {seller.businessId ? (
                <>
                  <br />
                  {SELLER_BUSINESS_ID_LABEL} {seller.businessId}
                </>
              ) : null}
              {seller.address ? (
                <>
                  <br />
                  {seller.address}
                </>
              ) : null}
              {seller.email || seller.phone ? <br /> : null}
              {seller.email ? <a href={`mailto:${seller.email}`}>{seller.email}</a> : null}
              {seller.email && seller.phone ? ' · ' : null}
              {seller.phone ? (
                <a href={telHref(seller.phone)}>{formatPhone(seller.phone)}</a>
              ) : null}
            </p>
            <SocialLinks links={social} />
            <p className="footer-links">
              <Link href={TERMS_PATH}>Pirkimo taisyklės</Link>
              <span aria-hidden="true"> · </span>
              <Link href={PRIVACY_PATH}>Privatumas</Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
