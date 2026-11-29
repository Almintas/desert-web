import {
  defaultPickupDate,
  formatPickupDate,
  formatPickupInfo,
  shopToday,
} from '@desert-web/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchPickupInfo, fetchPickupList, fetchSaleWindow } from '../../data';
import { PickupList } from './pickup-list';

export const metadata: Metadata = { title: 'Atsiėmimo sąrašas' };

/** `?diena=visos`: orders of all days. */
const ALL_DAYS = 'visos';

export default async function PickupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ diena?: string }>;
}) {
  const [{ id }, { diena }] = await Promise.all([params, searchParams]);
  const w = await fetchSaleWindow(id);
  const dates = w.pickupDates ?? [];
  // Several days: the default is the nearest (today or later), otherwise the last one.
  const selected =
    dates.length <= 1
      ? (dates[0] ?? null)
      : diena === ALL_DAYS
        ? null
        : dates.includes(diena ?? '')
          ? diena!
          : defaultPickupDate(dates, shopToday());
  const [orders, pickup] = await Promise.all([
    fetchPickupList(id, dates.length > 1 ? (selected ?? undefined) : undefined),
    fetchPickupInfo(),
  ]);

  return (
    <>
      <p className="breadcrumbs screen-only">
        <Link href={`/sale-windows/${w.id}`}>← {w.title}</Link>
      </p>
      <div className="page-header pickup-header">
        <h1>Atsiėmimo sąrašas{selected ? `: ${formatPickupDate(selected)}` : ''}</h1>
        <p className="muted">
          {w.title}
          {pickup ? ` · ${formatPickupInfo(pickup)}` : ''}
          {dates.length > 1 && !selected ? ' · visos dienos' : ''}
        </p>
      </div>
      {dates.length > 1 ? (
        <nav className="tabs screen-only" aria-label="Atsiėmimo diena">
          {dates.map((d) => (
            <Link
              key={d}
              href={`/sale-windows/${w.id}/pickup?diena=${d}`}
              className={selected === d ? 'tab active' : 'tab'}
              aria-current={selected === d ? 'page' : undefined}
            >
              {formatPickupDate(d)}
            </Link>
          ))}
          <Link
            href={`/sale-windows/${w.id}/pickup?diena=${ALL_DAYS}`}
            className={selected === null ? 'tab active' : 'tab'}
            aria-current={selected === null ? 'page' : undefined}
          >
            Visos dienos
          </Link>
        </nav>
      ) : null}
      {/* key: switching the day resets the search and filters. */}
      <PickupList
        key={selected ?? ALL_DAYS}
        orders={orders}
        windowId={w.id}
        showDate={dates.length > 1 && !selected}
        emptyText={dates.length > 1 && selected ? 'Šią dieną užsakymų nėra.' : undefined}
      />
    </>
  );
}
