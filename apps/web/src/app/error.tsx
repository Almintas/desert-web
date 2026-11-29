'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { CrackedMacaronArt } from '@/components/macaron-art';

/** An unexpected error on a page: a calm version with a cracked macaron and an error code for support. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="lost-page lost-static" role="alert">
      <CrackedMacaronArt className="lost-art" />
      <div className="lost-text">
        <h1>Kažkas nepavyko</h1>
        <p className="lost-lead">
          Atsiprašome – puslapio parodyti nepavyko. Bandykite dar kartą po akimirkos.
        </p>
        <div className="lost-actions">
          <button type="button" className="button primary" onClick={reset}>
            Bandyti dar kartą
          </button>
          <Link href="/" className="button secondary">
            Į parduotuvę
          </Link>
        </div>
        {error.digest ? <p className="error-digest">Klaidos kodas: {error.digest}</p> : null}
      </div>
    </section>
  );
}
