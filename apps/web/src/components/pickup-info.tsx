import { formatPickupLine, type PickupInfo as Pickup } from '@desert-web/shared';
import { KeepTogether } from '@/components/keep-together';

/**
 * „Atsiėmimas: {diena}, {laikas}, {vieta}“. Vieta ir laikas iš nustatymų (bendri visiems
 * langams), diena iš užsakymo (seni užsakymai be dienos: tik vieta ir laikas).
 */
export function PickupInfo({ pickup, date = null }: { pickup: Pickup; date?: string | null }) {
  return (
    <dl className="pickup-info">
      <div>
        <dt>Atsiėmimas</dt>
        <dd>
          <KeepTogether text={formatPickupLine(date, pickup)} parts={[pickup.hours]} />
        </dd>
      </div>
    </dl>
  );
}
