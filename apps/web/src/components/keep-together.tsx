import { Fragment, type ReactNode } from 'react';

/** Ilgesnės dalys gali laužytis (ilgas laisvas tekstas neturi išlįsti už ekrano). */
const MAX_KEPT_LENGTH = 24;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Tekstas, kuriame nurodytos trumpos dalys nelaužomos per eilutes, pvz., atsiėmimo laikas
 * „17:00–20:00“ (kitaip telefone lūžta ties brūkšniu: „17:00–“ / „20:00“).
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
