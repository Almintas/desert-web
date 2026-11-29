'use client';

import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { MacaronSide, PASTEL_MACARONS } from './macaron-art';

const SLOTS = PASTEL_MACARONS.length;
/** How many pixels must be dragged for it to count as a drag, not a click. */
const DRAG_THRESHOLD = 6;

/** Confetti: directions picked in advance (no randomness, so SSR and the browser match). */
const CONFETTI = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * Math.PI * 2;
  const distance = 70 + (i % 3) * 28;
  return {
    x: Math.round(Math.cos(angle) * distance),
    y: Math.round(Math.sin(angle) * distance * 0.7) - 30,
    r: (i * 47) % 360,
    color: PASTEL_MACARONS[i % PASTEL_MACARONS.length]!.shell,
  };
});

interface Drag {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  moved: boolean;
}

/** Slot centers in SVG coordinates (3 columns × 2 rows). */
const slotCenter = (index: number) => ({
  x: 70 + (index % 3) * 80,
  y: 150 + Math.floor(index / 3) * 58,
});

/**
 * The 404 game "Pasiklydęs macaron": macarons are put into the box by dragging (mouse and touch),
 * by clicking or with the keyboard (Enter / Space). When full, the box closes with a ribbon.
 * For screen readers each macaron is a button, and the progress is announced ("3 iš 6").
 */
export function MacaronBoxGame() {
  const [placed, setPlaced] = useState<string[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const boxRef = useRef<SVGSVGElement>(null);
  const trayRef = useRef<HTMLUListElement>(null);
  const resetRef = useRef<HTMLButtonElement>(null);
  /** After a drag the browser still fires a click: we skip it. */
  const suppressClick = useRef(false);
  const full = placed.length === SLOTS;

  const place = useCallback((id: string) => {
    setPlaced((list) => (list.includes(id) || list.length >= SLOTS ? list : [...list, id]));
  }, []);

  // When full (the last macaron disappeared together with the focus): focus goes to "Pradėti iš naujo".
  useEffect(() => {
    if (!full) return;
    const active = document.activeElement;
    if (!active || active === document.body) resetRef.current?.focus();
  }, [full]);

  function overBox(clientX: number, clientY: number): boolean {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return false;
    return (
      clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
    );
  }

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
      moved: false,
    });
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const moved = drag.moved || Math.hypot(dx, dy) > DRAG_THRESHOLD;
    setDrag({ ...drag, dx, dy, moved });
  }

  function onPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved) {
      suppressClick.current = true;
      if (overBox(event.clientX, event.clientY)) place(drag.id);
    }
    setDrag(null);
  }

  function onClick(id: string, event: React.MouseEvent<HTMLButtonElement>) {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    // Focus moves to the next macaron before this one disappears.
    const next = [...(trayRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (b) => b !== event.currentTarget,
    );
    place(id);
    next?.focus();
  }

  function reset() {
    setPlaced([]);
    requestAnimationFrame(() =>
      trayRef.current?.querySelector<HTMLButtonElement>('button')?.focus(),
    );
  }

  const loose = PASTEL_MACARONS.filter((m) => !placed.includes(m.id));

  return (
    <div className={`macaron-game${full ? ' is-full' : ''}`}>
      <div className="macaron-box-wrap">
        <svg
          ref={boxRef}
          className="macaron-box"
          viewBox="0 0 300 260"
          role="img"
          aria-label={`Dovanų dėžutė: ${placed.length} iš ${SLOTS} macarons`}
        >
          {/* Open lid (behind the box) */}
          <g className="macaron-box-lid-open">
            <rect
              x="38"
              y="36"
              width="224"
              height="40"
              rx="10"
              fill="#e8c9c3"
              transform="rotate(-7 150 56)"
            />
          </g>
          <rect
            x="24"
            y="104"
            width="252"
            height="146"
            rx="16"
            fill="#f6ece2"
            stroke="#e1cbbb"
            strokeWidth="3"
          />
          {Array.from({ length: SLOTS }, (_, i) => {
            const c = slotCenter(i);
            return <ellipse key={i} cx={c.x} cy={c.y} rx="32" ry="22" fill="#ead9cb" />;
          })}
          {placed.map((id, i) => {
            const m = PASTEL_MACARONS.find((x) => x.id === id)!;
            const c = slotCenter(i);
            return (
              <g
                key={id}
                className="macaron-in-box"
                transform={`translate(${c.x - 28} ${c.y - 24})`}
              >
                <MacaronSide shell={m.shell} filling={m.filling} width={56} />
              </g>
            );
          })}
          {/* Closed lid with a ribbon (comes down when full) */}
          <g className="macaron-box-lid-closed">
            <rect
              x="18"
              y="98"
              width="264"
              height="158"
              rx="18"
              fill="#f3d9d3"
              stroke="#e1bdb4"
              strokeWidth="3"
            />
            <rect x="136" y="98" width="28" height="158" fill="#a3423a" />
            <rect x="18" y="162" width="264" height="26" fill="#a3423a" />
            <path
              d="M150 168c-26-30-58-22-50 2 6 16 34 8 50-2Zm0 0c26-30 58-22 50 2-6 16-34 8-50-2Z"
              fill="#c25b52"
            />
            <circle cx="150" cy="170" r="9" fill="#8a352e" />
          </g>
        </svg>
        {full ? (
          <div className="confetti" aria-hidden="true">
            {CONFETTI.map((c, i) => (
              <span
                key={i}
                style={
                  {
                    '--x': `${c.x}px`,
                    '--y': `${c.y}px`,
                    '--r': `${c.r}deg`,
                    background: c.color,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        ) : null}
      </div>

      <p className="visually-hidden" role="status" aria-live="polite">
        {placed.length > 0 ? `${placed.length} iš ${SLOTS}` : ''}
      </p>

      {full ? (
        <div className="macaron-game-done">
          <p className="macaron-game-done-text">
            Dėžutė pilna! Tikri macarons laukia parduotuvėje.
          </p>
          <button ref={resetRef} type="button" className="link-button" onClick={reset}>
            Pradėti iš naujo
          </button>
        </div>
      ) : (
        <>
          <p className="macaron-game-hint">
            Nutempkite macaron į dėžutę arba tiesiog paspauskite jį.
          </p>
          <ul ref={trayRef} className="macaron-tray" aria-label="Macarons">
            {loose.map((m, i) => {
              const dragging = drag?.id === m.id && drag.moved;
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    className={`macaron-piece${dragging ? ' dragging' : ''}`}
                    style={
                      {
                        '--delay': `${(i * 0.37) % 1.6}s`,
                        ...(dragging
                          ? { transform: `translate(${drag.dx}px, ${drag.dy}px) scale(1.12)` }
                          : {}),
                      } as React.CSSProperties
                    }
                    aria-label={`${m.label} macaron: įdėti į dėžutę`}
                    onPointerDown={(e) => onPointerDown(e, m.id)}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={() => setDrag(null)}
                    onClick={(e) => onClick(m.id, e)}
                  >
                    <MacaronSide shell={m.shell} filling={m.filling} width={60} />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
