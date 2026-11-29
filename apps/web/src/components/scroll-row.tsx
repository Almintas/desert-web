'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';

/**
 * A horizontally scrollable row (tabs): the active element (`aria-current`) is scrolled into
 * view, and a shadow is shown at the edges if there is more content. Without JS it works as a regular
 * scrollable row.
 */
export function ScrollRow({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ start: false, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const active = el.querySelector<HTMLElement>('[aria-current]');
    if (active) {
      // scrollLeft, not scrollIntoView: the latter can scroll the whole page too.
      const box = el.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      if (item.left < box.left || item.right > box.right) {
        el.scrollLeft += item.left - box.left - (box.width - item.width) / 2;
      }
    }
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      setMore({ start: el.scrollLeft > 1, end: el.scrollLeft < max - 1 });
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, []);

  return (
    <div
      className={`scroll-row${className ? ` ${className}` : ''}`}
      data-more-start={more.start || undefined}
      data-more-end={more.end || undefined}
    >
      <div ref={ref} className="scroll-row-track">
        {children}
      </div>
    </div>
  );
}
