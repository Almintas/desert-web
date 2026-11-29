// Route group: skeletas (loading.tsx) tik užsakymo puslapiui, ne /uzsakymas/[accessToken] (ten 404 turi likti 404).
import { SkeletonLine } from '@/components/skeleton';

/** Užsakymo puslapio skeletas: krepšelis ir forma tose pačiose vietose kaip tikrame puslapyje. */
export default function CheckoutLoading() {
  return (
    <div className="checkout-page loading-page" aria-busy="true">
      <p className="visually-hidden" role="status">
        Įkeliamas užsakymas…
      </p>
      <div aria-hidden="true">
        <p className="breadcrumbs">
          <SkeletonLine width="9rem" />
        </p>
        <h1>Užsakymas</h1>
        <div className="checkout">
          <div className="checkout-summary">
            <section className="checkout-section">
              <SkeletonLine width="8rem" className="skeleton-heading" />
              {[0, 1].map((i) => (
                <div key={i} className="skeleton-cart-line">
                  <span className="skeleton skeleton-thumb" />
                  <div>
                    <SkeletonLine width="80%" />
                    <SkeletonLine width="45%" />
                  </div>
                </div>
              ))}
              <SkeletonLine width="50%" className="skeleton-heading" />
            </section>
          </div>
          <div className="checkout-main">
            <section className="checkout-section">
              <SkeletonLine width="10rem" className="skeleton-heading" />
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton-field">
                  <SkeletonLine width="6rem" />
                  <span className="skeleton skeleton-input" />
                </div>
              ))}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
