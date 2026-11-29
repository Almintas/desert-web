import { normalizeEmail, normalizePhone } from '@desert-web/shared';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Phone prefix without the country code: digits only (spaces / hyphens allowed) that
 * start with 8, 370 or +370. E.g. "8612" → "612", "+370 612" → "612". Otherwise null.
 */
export function localPhonePrefix(q: string): string | null {
  const compact = q.replace(/[\s\-()]/g, '');
  const match = /^(?:\+370|370|8)(\d+)$/.exec(compact);
  return match ? match[1]! : null;
}

/**
 * Admin search conditions ($or): the document number (`numberField`, e.g. orderNumber),
 * customer name, email (normalized) or phone (normalized). The documents have
 * `customer.name`, `customer.emailNormalized` and `customer.phoneNormalized` (orders and
 * special orders).
 */
export function customerSearchConditions(q: string, numberField: string): Record<string, RegExp>[] {
  const contains = (s: string) => new RegExp(escapeRegex(s), 'i');
  const conditions: Record<string, RegExp>[] = [
    { [numberField]: contains(q) },
    { 'customer.name': contains(q) },
    { 'customer.emailNormalized': contains(normalizeEmail(q)) },
  ];
  const digits = q.replace(/\D/g, '');
  if (digits.length >= 3) {
    conditions.push(
      { 'customer.phoneNormalized': contains(normalizePhone(q)) },
      { 'customer.phoneNormalized': contains(digits) },
    );
    // A Lithuanian number in parts: "8612" or "+370612" finds "+37061234567" (without 8 / 370).
    const local = localPhonePrefix(q);
    if (local) {
      conditions.push({ 'customer.phoneNormalized': new RegExp(`^\\+370${local}`) });
    }
  }
  return conditions;
}
