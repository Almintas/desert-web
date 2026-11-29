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
 * Trumpas „kaip tai veikia“: trys žingsniai su pasirinkto lango duomenimis ir atsiėmimu iš
 * nustatymų. Atstoja atsiėmimo informacijos bloką pagrindiniame puslapyje.
 */
export function OrderSteps({
  saleWindow,
  pickup,
  upcoming = false,
}: {
  saleWindow: PublicSaleWindowDto;
  /** Atsiėmimo vieta ir laikas (bendri visiems langams). */
  pickup: PickupInfo;
  /** Būsimas langas: antras žingsnis sako, kada prasidės prekyba. */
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
 * Trečias žingsnis: kada ir kur atsiimti. Kelios dienos: diena pasirenkama užsakant.
 * Seni langai be dienų: tik vieta ir laikas.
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
