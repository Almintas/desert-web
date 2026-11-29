import { formatPickupLine, type PickupInfo as Pickup } from '@desert-web/shared';
import { KeepTogether } from '@/components/keep-together';

/**
 * "Atsiėmimas: {day}, {hours}, {location}". The location and time come from settings (shared by all
 * windows), the day from the order (old orders without a day: only the location and time).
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
