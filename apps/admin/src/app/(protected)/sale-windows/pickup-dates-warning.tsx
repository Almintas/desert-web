import type { AdminSaleWindowDto } from '@desert-web/shared';
import Link from 'next/link';

/** A published (upcoming or running) window without a pickup day: customers do not see when to pick up. */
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
