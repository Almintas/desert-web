import Link from 'next/link';

export default function SpecialOrderNotFound() {
  return (
    <section className="notice">
      <h1>Užklausa nerasta</h1>
      <p>Patikrinkite, ar nuoroda nukopijuota visa.</p>
      <p>
        <Link href="/" className="button secondary">
          Į parduotuvę
        </Link>
      </p>
    </section>
  );
}
