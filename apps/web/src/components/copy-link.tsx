'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The page's secret link with a "Kopijuoti nuorodą" button (no Clipboard API: it selects the text).
 * Used on the order and special order pages.
 */
export function CopyLink({ label = 'Užsakymo nuoroda' }: { label?: string }) {
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState<'yes' | 'manual' | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- window.location is available only after hydration
    setUrl(window.location.href.split('#')[0]!);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('yes');
    } catch {
      inputRef.current?.select();
      setCopied('manual');
    }
  }

  return (
    <div className="copy-link">
      <label htmlFor="order-link" className="visually-hidden">
        {label}
      </label>
      <input
        ref={inputRef}
        id="order-link"
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
      />
      <button type="button" className="button primary" onClick={copy} disabled={!url}>
        Kopijuoti nuorodą
      </button>
      <p className="copy-status" role="status" aria-live="polite">
        {copied === 'yes'
          ? 'Nuoroda nukopijuota.'
          : copied === 'manual'
            ? 'Nepavyko nukopijuoti automatiškai: nuoroda pažymėta, nukopijuokite ją patys.'
            : ''}
      </p>
    </div>
  );
}
