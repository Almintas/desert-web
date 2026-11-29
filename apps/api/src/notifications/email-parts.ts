import { formatPhone, type SellerDetails, sellerDisplayName, SHOP_NAME } from '@desert-web/shared';

/**
 * Bendros laiškų dalys (užsakymų ir specialių užsakymų šablonams): HTML su inline stiliais,
 * be išorinio CSS ir paveikslėlių, ir tekstinė versija.
 */

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Kiekviena į HTML įterpiama reikšmė (ypač pirkėjo vardas, pastabos, priežastis) eina per čia. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!);
}

/** Pastabos ir priežastis gali būti kelių eilučių: escape, tada <br>. */
export const multiline = (value: string) => escapeHtml(value).replace(/\r?\n/g, '<br>');

/** Antraštėje eilučių lūžių būti negali. */
export const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

export const COLORS = {
  page: '#f6f1eb',
  card: '#ffffff',
  text: '#2b2118',
  muted: '#7a6a5c',
  border: '#eadfd3',
  accent: '#8a4b2a',
  readyBg: '#e7f4e8',
  readyBorder: '#3f8f4a',
  readyText: '#1f5a28',
  cancelBg: '#fbecea',
  cancelBorder: '#c0473a',
  noteBg: '#f6f1eb',
  noteBorder: '#c9a98f',
} as const;

const FONT = 'Arial, Helvetica, sans-serif';

// --- HTML ---

export function layout(options: {
  title: string;
  preheader: string;
  body: string;
  footer: string;
  /** Užsakymo ar užklausos numeris (DW-2026-0042, SP-2026-0007): nelūžta per brūkšnelį. */
  number: string;
}) {
  const number = escapeHtml(options.number);
  const body = options.body.replaceAll(
    number,
    `<span style="white-space:nowrap;">${number}</span>`,
  );
  return `<!doctype html>
<html lang="lt">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.title)}</title>
</head>
<body style="margin:0;padding:0;background:${COLORS.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(options.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.page};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${COLORS.card};border-radius:8px;border:1px solid ${COLORS.border};">
<tr><td style="padding:24px 20px;font-family:${FONT};font-size:16px;line-height:1.5;color:${COLORS.text};">
<p style="margin:0 0 16px;font-size:14px;color:${COLORS.muted};">${escapeHtml(SHOP_NAME)}</p>
${body}
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
<tr><td style="padding:16px 20px;font-family:${FONT};font-size:13px;line-height:1.5;color:${COLORS.muted};">
${options.footer}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}

export const h1 = (text: string) =>
  `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:${COLORS.text};">${escapeHtml(text)}</h1>`;

export const h2 = (text: string) =>
  `<h2 style="margin:24px 0 8px;font-size:17px;line-height:1.3;color:${COLORS.text};">${escapeHtml(text)}</h2>`;

/** `html` jau turi būti saugus (escape'intas). */
export const p = (html: string) => `<p style="margin:0 0 12px;">${html}</p>`;

/** Smulkus pilkas paaiškinimas (escape'inamas). */
export const smallNote = (text: string) =>
  `<p style="margin:0 0 12px;font-size:13px;color:${COLORS.muted};">${escapeHtml(text)}</p>`;

export interface ItemLine {
  label: string;
  quantity: number;
  /** null: eilutė be sumos (pvz., patvirtintos užklausos prekės, kai yra tik galutinė suma). */
  amount: string | null;
  /** Papildoma eilutė po prekės (akcento spalva), pvz., dovanų pakavimas. */
  note?: string | null;
}

/** Sumos eilutė: [etiketė, suma, ar paryškinta]. */
export type TotalRow = [string, string, boolean];

export function itemsTableHtml(lines: ItemLine[], totals: TotalRow[]): string {
  const rows = lines
    .map((i) => {
      const noteHtml = i.note
        ? `<br><span style="font-size:13px;color:${COLORS.accent};">${escapeHtml(i.note)}</span>`
        : '';
      const amount = i.amount === null ? '' : escapeHtml(i.amount);
      return `<tr>
<td style="padding:8px 0;border-bottom:1px solid ${COLORS.border};">${escapeHtml(i.label)} <span style="color:${COLORS.muted};white-space:nowrap;">× ${i.quantity}</span>${noteHtml}</td>
<td align="right" valign="top" style="padding:8px 0 8px 12px;border-bottom:1px solid ${COLORS.border};white-space:nowrap;">${amount}</td>
</tr>`;
    })
    .join('\n');
  const sums = totals
    .map(([label, amount, bold], index) => {
      const weight = bold ? 'font-weight:bold;' : `color:${COLORS.muted};`;
      // Pirma sumų eilutė atskiriama nuo prekių šiek tiek didesniu tarpu.
      const top = index === 0 ? 10 : 4;
      const bottom = index === totals.length - 1 ? 10 : 4;
      return `<tr>
<td style="padding:${top}px 0 ${bottom}px;${weight}">${escapeHtml(label)}</td>
<td align="right" style="padding:${top}px 0 ${bottom}px 12px;${weight}white-space:nowrap;">${escapeHtml(amount)}</td>
</tr>`;
    })
    .join('\n');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;">
${rows}
${sums}
</table>`;
}

/** Etiketė / reikšmė. Reikšmės HTML jau saugus. */
export function detailsHtml(rows: [string, string][]): string {
  const cells = rows
    .map(
      ([label, valueHtml]) => `<tr>
<td valign="top" style="padding:4px 12px 4px 0;color:${COLORS.muted};white-space:nowrap;">${escapeHtml(label)}</td>
<td valign="top" style="padding:4px 0;">${valueHtml}</td>
</tr>`,
    )
    .join('\n');
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:15px;">
${cells}
</table>`;
}

export const plainRows = (rows: [string, string][]): [string, string][] =>
  rows.map(([label, value]) => [label, multiline(value)]);

export function buttonHtml(url: string, label: string): string {
  const href = escapeHtml(url);
  return `<p style="margin:24px 0 8px;"><a href="${href}" style="display:inline-block;background:${COLORS.accent};color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold;">${escapeHtml(label)}</a></p>
<p style="margin:0 0 12px;font-size:13px;color:${COLORS.muted};word-break:break-all;">${href}</p>`;
}

export function boxHtml(colors: { bg: string; border: string }, html: string): string {
  return `<div style="margin:0 0 16px;padding:16px;background:${colors.bg};border-left:4px solid ${colors.border};border-radius:4px;">${html}</div>`;
}

/** Langelis su pilka etikete ir kelių eilučių tekstu (priežastis, pardavėjo žinutė). */
export function labeledBoxHtml(
  colors: { bg: string; border: string },
  label: string,
  value: string,
): string {
  return boxHtml(
    colors,
    `<p style="margin:0 0 4px;color:${COLORS.muted};font-size:14px;">${escapeHtml(label)}</p><p style="margin:0;">${multiline(value)}</p>`,
  );
}

/** Pardavėjo kontaktai laiško poraštėje (neužpildyti laukai praleidžiami). */
function sellerContactsHtml(seller: SellerDetails): string {
  const parts = [
    seller.email
      ? `<a href="mailto:${escapeHtml(seller.email)}" style="color:${COLORS.muted};">${escapeHtml(seller.email)}</a>`
      : '',
    seller.phone ? escapeHtml(formatPhone(seller.phone)) : '',
  ].filter(Boolean);
  return parts.length > 0 ? `${parts.join(' · ')}<br>\n` : '';
}

/** Kodėl pirkėjas gavo laišką: „Šį laišką gavote, nes {reason} parduotuvėje …“. */
export type FooterReason = 'pateikėte užsakymą' | 'pateikėte specialaus užsakymo užklausą';

const footerSentence = (reason: FooterReason) =>
  `Šį laišką gavote, nes ${reason} parduotuvėje ${SHOP_NAME}. Klausimų turite? Tiesiog atsakykite į šį laišką.`;

export function customerFooterHtml(seller: SellerDetails, reason: FooterReason): string {
  return `${escapeHtml(sellerDisplayName(seller))}<br>
${sellerContactsHtml(seller)}${escapeHtml(footerSentence(reason))}`;
}

/** `tel:` nuorodos reikšmė. */
export const phoneHref = (phone: string) => phone.replace(/[^\d+]/g, '');

/** Pirkėjo kontaktai pardavėjo laiške: HTML (su tel: ir mailto:) ir teksto eilutės. */
export function customerContactRows(
  customer: { name: string; email: string; phone: string },
  notes: string | null,
): { html: [string, string][]; text: [string, string][] } {
  return {
    html: [
      ['Vardas', escapeHtml(customer.name)],
      [
        'Telefonas',
        `<a href="tel:${escapeHtml(phoneHref(customer.phone))}" style="color:${COLORS.accent};">${escapeHtml(formatPhone(customer.phone))}</a>`,
      ],
      [
        'El. paštas',
        `<a href="mailto:${escapeHtml(customer.email)}" style="color:${COLORS.accent};">${escapeHtml(customer.email)}</a>`,
      ],
      ...(notes ? [['Pastabos', multiline(notes)] as [string, string]] : []),
    ],
    text: [
      ['Vardas', customer.name],
      ['Telefonas', formatPhone(customer.phone)],
      ['El. paštas', customer.email],
      ...(notes ? [['Pastabos', notes] as [string, string]] : []),
    ],
  };
}

// --- Tekstas ---

export function itemsText(lines: ItemLine[], totals: TotalRow[]): string {
  const rows = lines.flatMap((i) => {
    const line =
      i.amount === null
        ? `- ${i.label} × ${i.quantity}`
        : `- ${i.label} × ${i.quantity}: ${i.amount}`;
    return i.note ? [line, `  ${i.note}`] : [line];
  });
  const sums = totals.map(([label, amount]) => `${label}: ${amount}`);
  return [...rows, ...sums].join('\n');
}

export const rowsText = (rows: [string, string][]) =>
  rows.map(([label, value]) => `${label}: ${value}`).join('\n');

export function customerFooterText(seller: SellerDetails, reason: FooterReason): string {
  return [
    '--',
    sellerDisplayName(seller),
    [seller.email, seller.phone && formatPhone(seller.phone)].filter(Boolean).join(' · '),
    footerSentence(reason),
  ]
    .filter((line) => line.length > 0)
    .join('\n');
}

/** Tekstinė versija: be nematomų žodžio jungčių (U+2060), kurias naudoja datų formatai. */
export const textDoc = (parts: (string | null | false)[]) =>
  `${parts
    .filter((x): x is string => typeof x === 'string' && x.length > 0)
    .join('\n\n')
    .replace(/⁠/g, '')}\n`;
