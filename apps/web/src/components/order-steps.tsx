import {
  formatPickupDates,
  formatPickupDay,
  formatPickupInfo,
  type PickupInfo,
  pickupWeekday,
  type PublicSaleWindowDto,
} from '@desert-web/shared';
import { formatDateTime, formatOnDateTime } from '@/lib/format';
import { KeepTogether } from '@/components/keep-together';

/**
 * A short "kaip tai veikia": three steps with the selected window's data and pickup from
 * settings. Replaces the pickup info block on the home page.
 */
export function OrderSteps({
  saleWindow,
  pickup,
  upcoming = false,
}: {
  saleWindow: PublicSaleWindowDto;
  /** Pickup location and time (shared by all windows). */
  pickup: PickupInfo;
  /** An upcoming window: the second step says when the sale starts. */
  upcoming?: boolean;
}) {
  return (
    <ol className="order-steps" aria-label="Kaip užsakyti">
      <li>
        <span>Išsirinkite desertus</span>
      </li>
      <li>
        <span>
          {upcoming ? (
            <>
              Prekyba prasidės <strong>{formatOnDateTime(saleWindow.opensAt)}</strong>
            </>
          ) : (
            <>
              Užsakykite iki <strong>{formatDateTime(saleWindow.closesAt)}</strong>
            </>
          )}
        </span>
      </li>
      <li>
        <span>
          <PickupStep dates={saleWindow.pickupDates ?? []} pickup={pickup} />
        </span>
      </li>
    </ol>
  );
}

/**
 * The third step: when and where to pick up. Several days: the day is chosen when ordering.
 * Old windows without days: only the location and time.
 */
function PickupStep({ dates, pickup }: { dates: string[]; pickup: PickupInfo }) {
  if (dates.length === 0) {
    return (
      <>
        Atsiėmimas:{' '}
        <strong>
          <KeepTogether text={formatPickupInfo(pickup)} parts={[pickup.hours]} />
        </strong>
        . Sumokėsite vietoje
      </>
    );
  }
  if (dates.length === 1) {
    const date = dates[0]!;
    return (
      <>
        Atsiimkite{' '}
        <strong>
          {formatPickupDay(date)} ({pickupWeekday(date)}),{' '}
          <span className="nowrap">{pickup.hours}</span>
        </strong>
        , {pickup.location}. Sumokėsite vietoje
      </>
    );
  }
  return (
    <>
      Atsiimkite <strong>{formatPickupDates(dates)}</strong> (
      <span className="nowrap">{pickup.hours}</span>), {pickup.location}. Dieną pasirinksite
      užsakydami, sumokėsite vietoje
    </>
  );
}
