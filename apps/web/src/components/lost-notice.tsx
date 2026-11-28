import Link from 'next/link';
import type { ReactNode } from 'react';
import { EmptyBoxArt } from './macaron-art';

/**
 * Bendras „nerasta“ išdėstymas (ta pati vizualinė kalba kaip 404): tuščia dėžutė, antraštė,
 * paaiškinimas ir „Į parduotuvę“.
 */
export function LostNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="lost-page lost-static">
      <EmptyBoxArt className="lost-art" />
      <div className="lost-text">
        <h1>{title}</h1>
        {children}
        <div className="lost-actions">
          <Link href="/" className="button primary">
            Į parduotuvę
          </Link>
        </div>
      </div>
    </section>
  );
}
