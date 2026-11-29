'use client';

/**
 * An error in the layout itself: a standalone version with its own <html>, without globals.css and
 * fonts, so the styles are inlined.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="lt">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: '#fbf6f0',
          color: '#3a2a24',
          fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
          padding: '24px 16px',
          boxSizing: 'border-box',
        }}
      >
        <main style={{ maxWidth: 440, textAlign: 'center' }} role="alert">
          <svg viewBox="0 0 24 19" width="72" height="57" aria-hidden="true">
            <path d="M1.5 8.6C1.5 3.9 6.2 1 12 1s10.5 2.9 10.5 7.6Z" fill="#f2a0b5" />
            <path d="M2.6 8.6h18.8a1.4 1.4 0 0 1 0 2.8H2.6a1.4 1.4 0 0 1 0-2.8Z" fill="#fff1f4" />
            <path d="M1.5 11.4h21c0 4.2-4.7 6.6-10.5 6.6S1.5 15.6 1.5 11.4Z" fill="#f2a0b5" />
            <path d="M12 1l-1.5 4 2 2.5-1.5 3" stroke="#fbf6f0" strokeWidth="0.9" fill="none" />
          </svg>
          <h1 style={{ fontFamily: 'Georgia, serif', fontSize: 30, margin: '12px 0 8px' }}>
            Kažkas nepavyko
          </h1>
          <p style={{ margin: '0 0 20px', lineHeight: 1.6 }}>
            Atsiprašome – puslapio parodyti nepavyko. Bandykite dar kartą po akimirkos.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={reset}
              style={{
                minHeight: 48,
                padding: '10px 20px',
                borderRadius: 999,
                border: '1px solid #a3423a',
                background: '#a3423a',
                color: '#fff',
                font: 'inherit',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Bandyti dar kartą
            </button>
            {/* A plain link (not next/link): the layout is broken, so we reload the whole page. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- see above */}
            <a
              href="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 48,
                padding: '10px 20px',
                borderRadius: 999,
                border: '1px solid #e8dbcf',
                background: '#fff',
                color: '#3a2a24',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Į parduotuvę
            </a>
          </div>
          {error.digest ? (
            <p style={{ marginTop: 20, fontSize: 13, color: '#6e5c55' }}>
              Klaidos kodas: {error.digest}
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}
