import { LostNotice } from '@/components/lost-notice';

export default function SpecialOrderNotFound() {
  return (
    <LostNotice title="Užklausa nerasta">
      <p className="lost-lead">Patikrinkite, ar nuoroda nukopijuota visa.</p>
    </LostNotice>
  );
}
