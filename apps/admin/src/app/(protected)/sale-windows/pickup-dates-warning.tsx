import type { AdminSaleWindowDto } from '@desert-web/shared';
import Link from 'next/link';

/** Paskelbtas (būsimas ar vykstantis) langas be atsiėmimo dienos: pirkėjai nemato, kada atsiimti. */
export function needsPickupDate(w: AdminSaleWindowDto): boolean {
  return (
    w.status === 'published' &&
    (w.phase === 'upcoming' || w.phase === 'open') &&
    (w.pickupDates ?? []).length === 0
  );
}

export function PickupDatesWarning({ saleWindow }: { saleWindow: AdminSaleWindowDto }) {
  if (!needsPickupDate(saleWindow)) return null;
  return (
    <div className="alert warning" role="status">
      <p>
        <strong>Pirkėjai nemato, kada atsiimti – pridėk atsiėmimo dieną.</strong>
      </p>
      <p>
        <Link href={`/sale-windows/${saleWindow.id}/edit`} className="strong">
          Pridėti atsiėmimo dieną →
        </Link>
      </p>
    </div>
  );
}
