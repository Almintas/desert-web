// Route group: the skeleton (loading.tsx) only for the home page, not the whole site (elsewhere a 404 must stay a 404).
import { ProductCardSkeleton, SkeletonLine } from '@/components/skeleton';

/**
 * Home page skeleton (shown only while waiting for the API; usually the windows are already cached).
 * Layout as during a sale: compact tagline, window header, steps, items.
 */
export default function HomeLoading() {
  return (
    <div className="loading-page" aria-busy="true">
      <p className="visually-hidden" role="status">
        Įkeliami desertai…
      </p>
      <div aria-hidden="true">
        <section className="hero compact">
          <SkeletonLine width="min(22rem, 80%)" className="skeleton-hero" />
          <SkeletonLine width="min(16rem, 60%)" />
        </section>
        <header className="window-header">
          <SkeletonLine width="7rem" />
          <SkeletonLine width="min(18rem, 70%)" className="skeleton-heading" />
        </header>
        <div className="order-steps skeleton-steps">
          <SkeletonLine width="16rem" />
          <SkeletonLine width="14rem" />
          <SkeletonLine width="18rem" />
        </div>
        <ul className="product-grid">
          <ProductCardSkeleton />
          <ProductCardSkeleton />
          <ProductCardSkeleton />
        </ul>
      </div>
    </div>
  );
}
