'use client';

import { TURNSTILE_SCRIPT_URL } from '@desert-web/shared';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

/** Cloudflare Turnstile browser API (only what we use). */
interface TurnstileApi {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

/** Loads api.js once (explicit rendering). On failure the next call tries again. */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile not found'));
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error('Failed to load Turnstile'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Starts loading api.js in advance (e.g. when the order page has just mounted, even before
 * the cart is loaded), so the widget is ready when the form appears.
 */
export function preloadTurnstile(): void {
  loadTurnstile().catch(() => {
    // The widget itself will show the error when it tries to load.
  });
}

/** Widget state that decides the text shown under the form. */
export type TurnstileStatus = 'loading' | 'interactive' | 'verified' | 'expired' | 'error';

export interface TurnstileHandle {
  /** A new token for the next attempt (Cloudflare tokens are single-use). */
  reset(): void;
}

interface TurnstileProps {
  siteKey: string;
  /** A new token or null (expired, error, reset). */
  onToken(token: string | null): void;
  /** false: the status text is not shown (e.g. the order has already been submitted). */
  showStatus?: boolean;
}

/**
 * Cloudflare Turnstile widget with a status text.
 *
 * - `appearance: 'interaction-only'`: usually Cloudflare checks invisibly, and the checkbox
 *   appears only when a click from the customer is really needed. While it checks, we show a text.
 * - `size: 'flexible'`: the widget (when visible) is as wide as the order button.
 * - `language: 'lt'`. The "Managed" mode is set in the Cloudflare widget settings.
 * - We refresh an expired token ourselves (`refresh-expired: 'never'` + reset), and after an error
 *   we do not retry automatically (`retry: 'never'`): the customer sees a clear message and a button.
 */
export const Turnstile = forwardRef<TurnstileHandle, TurnstileProps>(function Turnstile(
  { siteKey, onToken, showStatus = true },
  ref,
) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  // eslint-disable-next-line react-hooks/refs -- "latest ref": the latest onToken for calls from the widget callbacks
  onTokenRef.current = onToken;
  const [status, setStatus] = useState<TurnstileStatus>('loading');
  /** When incremented the widget is created again (when loading api.js failed). */
  const [attempt, setAttempt] = useState(0);

  /** A new token: we reset the existing widget, and if there is none, we create a new one. */
  function restart(next: TurnstileStatus = 'loading') {
    onTokenRef.current(null);
    setStatus(next);
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
    else setAttempt((a) => a + 1);
  }
  const restartRef = useRef(restart);
  // eslint-disable-next-line react-hooks/refs -- "latest ref": the latest function for calls from the widget callbacks
  restartRef.current = restart;

  useImperativeHandle(ref, () => ({ reset: () => restartRef.current() }), []);

  useEffect(() => {
    let cancelled = false;
    const fail = () => {
      if (cancelled) return;
      onTokenRef.current(null);
      setStatus('error');
    };
    loadTurnstile()
      .then((api) => {
        if (cancelled || !container.current) return;
        widgetId.current = api.render(container.current, {
          sitekey: siteKey,
          action: 'checkout',
          language: 'lt',
          size: 'flexible',
          appearance: 'interaction-only',
          'refresh-expired': 'never',
          retry: 'never',
          callback: (token: string) => {
            if (cancelled) return;
            onTokenRef.current(token);
            setStatus('verified');
          },
          'before-interactive-callback': () => {
            if (!cancelled) setStatus('interactive');
          },
          'after-interactive-callback': () => {
            if (!cancelled) setStatus('loading');
          },
          'expired-callback': () => {
            if (!cancelled) restartRef.current('expired');
          },
          'error-callback': () => {
            fail();
            // true: the error is handled (Cloudflare no longer writes it to the console).
            return true;
          },
          'unsupported-callback': fail,
        });
      })
      .catch(fail);
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey, attempt]);

  return (
    <div className="turnstile-block">
      <div className="turnstile-status" role="status" data-status={status}>
        {showStatus ? <StatusText status={status} onRetry={() => restart()} /> : null}
      </div>
      <div ref={container} className="turnstile" data-testid="turnstile" />
    </div>
  );
});

function StatusText({ status, onRetry }: { status: TurnstileStatus; onRetry: () => void }) {
  switch (status) {
    case 'loading':
      return <p className="turnstile-text">Tikriname, ar esate ne robotas…</p>;
    case 'interactive':
      return (
        <p className="turnstile-text attention">Pažymėkite langelį, kad galėtumėte užsakyti.</p>
      );
    case 'verified':
      return (
        <p className="turnstile-text verified">
          <span aria-hidden="true">✓</span> Patvirtinta
        </p>
      );
    case 'expired':
      return <p className="turnstile-text">Patvirtinimas baigė galioti, tikriname iš naujo…</p>;
    case 'error':
      return (
        <div className="alert error turnstile-error">
          <p>Nepavyko patikrinti. Atnaujinkite puslapį arba pabandykite kitą naršyklę.</p>
          <button type="button" className="button secondary" onClick={onRetry}>
            Bandyti dar kartą
          </button>
        </div>
      );
  }
}
