/**
 * Lithuanian plural: pluralLt(n, ['pakuotė', 'pakuotės', 'pakuočių']).
 * 1, 21, 31 … (but not 11): first form; 2–9, 22–29 …: second; 0, 10–20, 30 …: third.
 */
export function pluralLt(n: number, [one, few, many]: readonly [string, string, string]): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 9 && (mod100 < 11 || mod100 > 19)) return few;
  return many;
}

/**
 * "24 pakuotės": quantity in packs. Variant names already contain "vnt." ("30 vnt. dėžutė"),
 * so variant quantities are counted for customers in packs, not "vnt.".
 */
export function formatPackages(n: number): string {
  return `${n.toLocaleString('lt-LT')} ${pluralLt(n, ['pakuotė', 'pakuotės', 'pakuočių'])}`;
}
