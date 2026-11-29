import { notFound } from 'next/navigation';

/** Admin pages not built yet are shown with the side menu (see not-found.tsx next to it). */
export default function MissingPage() {
  notFound();
}
