// Route group: skeletas (loading.tsx) tik pagrindiniam puslapiui, ne visai svetainei (kitur 404 turi likti 404).
import { ProductCardSkeleton, SkeletonLine } from '@/components/skeleton';

/**
 * Pagrindinio puslapio skeletas (rodomas tik kol laukiama API; dažniausiai langai jau talpykloje).
 * Išdėstymas kaip vykstant prekybai: kompaktiškas šūkis, lango antraštė, žingsniai, prekės.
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
