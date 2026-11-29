import { MACARON_PATHS, MACARON_VIEWBOX } from '@/lib/wordmark';

/** Pastel macarons (for the 404 game and illustrations). */
export const PASTEL_MACARONS = [
  { id: 'aviečių', label: 'Aviečių', shell: '#f2a0b5', filling: '#fff1f4' },
  { id: 'pistacijų', label: 'Pistacijų', shell: '#a9cf9b', filling: '#f3f9ef' },
  { id: 'citrinų', label: 'Citrinų', shell: '#f0d46a', filling: '#fffbe6' },
  { id: 'levandų', label: 'Levandų', shell: '#c4b0e3', filling: '#f7f2ff' },
  { id: 'šokolado', label: 'Šokolado', shell: '#a87a68', filling: '#f0e2da' },
  { id: 'vanilės', label: 'Vanilės', shell: '#ecd5a6', filling: '#fffaf0' },
] as const;
export type PastelMacaron = (typeof PASTEL_MACARONS)[number];

/** A macaron from the side (the same shape as the dot of the logo "i"). Decorative. */
export function MacaronSide({
  shell,
  filling,
  className,
  width = 56,
}: {
  shell: string;
  filling: string;
  className?: string;
  width?: number;
}) {
  return (
    <svg
      className={className}
      viewBox={MACARON_VIEWBOX}
      width={width}
      height={Math.round((width * 19) / 24)}
      aria-hidden="true"
      focusable="false"
    >
      <path d={MACARON_PATHS.top} fill={shell} />
      <path d={MACARON_PATHS.filling} fill={filling} />
      <path d={MACARON_PATHS.bottom} fill={shell} />
    </svg>
  );
}

/** An empty open box with 6 slots (a static illustration for error pages). */
export function EmptyBoxArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 300 200" aria-hidden="true" focusable="false">
      <rect
        x="40"
        y="18"
        width="220"
        height="34"
        rx="8"
        fill="#e8c9c3"
        transform="rotate(-6 150 35)"
      />
      <rect
        x="30"
        y="60"
        width="240"
        height="130"
        rx="14"
        fill="#f6ece2"
        stroke="#e1cbbb"
        strokeWidth="3"
      />
      {[0, 1, 2].flatMap((col) =>
        [0, 1].map((row) => (
          <ellipse
            key={`${col}-${row}`}
            cx={70 + col * 80}
            cy={98 + row * 56}
            rx="30"
            ry="20"
            fill="#ead9cb"
          />
        )),
      )}
    </svg>
  );
}

/** A cracked macaron (for the error page): two shell halves with a crack. */
export function CrackedMacaronArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 190" aria-hidden="true" focusable="false">
      <ellipse cx="120" cy="176" rx="86" ry="9" fill="#ead9cb" />
      <g transform="translate(-6 0) rotate(-5 120 95)">
        <path d="M18 86C18 40 64 12 120 12v0l-10 22 14 16-12 18 10 18Z" fill="#f2a0b5" />
        <path d="M28 86h98l-6 26H28a13 13 0 0 1 0-26Z" fill="#fff1f4" />
        <path d="M18 114h102l-4 52C64 166 18 142 18 114Z" fill="#f2a0b5" />
      </g>
      <g transform="translate(8 6) rotate(6 120 95)">
        <path d="M120 12c56 0 102 28 102 74H122l-10-18 12-18-14-16Z" fill="#ee93ab" />
        <path d="M130 86h82a13 13 0 0 1 0 26h-88Z" fill="#ffe6ec" />
        <path d="M124 114h98c0 28-46 52-104 52Z" fill="#ee93ab" />
      </g>
    </svg>
  );
}
