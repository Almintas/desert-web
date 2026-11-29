import { Fragment, type ReactNode } from 'react';

/** Longer parts may break (long free text must not overflow the screen). */
const MAX_KEPT_LENGTH = 24;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Text in which the given short parts do not break across lines, e.g. the pickup time
 * "17:00–20:00" (otherwise on a phone it breaks at the dash: "17:00–" / "20:00").
 */
export function KeepTogether({ text, parts }: { text: string; parts: readonly string[] }) {
  const kept = parts.filter((p) => p.length > 0 && p.length <= MAX_KEPT_LENGTH);
  if (kept.length === 0) return <>{text}</>;
  const pattern = new RegExp(`(${kept.map(escapeRegExp).join('|')})`);
  const nodes: ReactNode[] = text.split(pattern).map((piece, i) =>
    kept.includes(piece) ? (
      <span key={i} className="nowrap">
        {piece}
      </span>
    ) : (
      <Fragment key={i}>{piece}</Fragment>
    ),
  );
  return <>{nodes}</>;
}
