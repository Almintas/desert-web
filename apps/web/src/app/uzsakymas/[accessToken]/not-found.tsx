import { LostNotice } from '@/components/lost-notice';

export default function OrderNotFound() {
  return (
    <LostNotice title="Užsakymas nerastas">
      <p className="lost-lead">
        Patikrinkite, ar nuoroda nukopijuota visa. Jei užsakymą pateikėte, nuorodą rasite
        patvirtinimo puslapyje.
      </p>
    </LostNotice>
  );
}
