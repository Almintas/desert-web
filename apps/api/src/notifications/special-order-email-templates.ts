import {
  formatCalendarDate,
  formatEur,
  formatPhone,
  formatPickupRange,
  PAYMENT_TEXT,
  type SellerDetails,
  SHOP_NAME,
} from '@desert-web/shared';
import {
  boxHtml,
  buttonHtml,
  COLORS,
  customerContactRows,
  customerFooterHtml,
  customerFooterText,
  detailsHtml,
  escapeHtml,
  h1,
  h2,
  type ItemLine,
  itemsTableHtml,
  itemsText,
  labeledBoxHtml,
  layout,
  multiline,
  oneLine,
  p,
  plainRows,
  type RenderedEmail,
  rowsText,
  smallNote,
  textDoc,
  type TotalRow,
} from './email-parts';

/** Viskas, ko reikia specialaus užsakymo laiškams. */
export interface SpecialOrderEmailData {
  id: string;
  /** „SP-2026-0007“ */
  requestNumber: string;
  customer: { name: string; email: string; phone: string };
  /** „YYYY-MM-DD“ (Vilniaus kalendorius). */
  desiredDate: string;
  items: {
    productName: string;
    variantName: string;
    quantity: number;
    estimatedLineTotalCents: number;
  }[];
  estimatedTotalCents: number;
  customerNotes: string | null;
  confirmation: {
    totalCents: number;
    adminMessage: string | null;
    pickupFrom: Date;
    pickupTo: Date;
    pickupLocation: string;
  } | null;
  rejectionReason: string | null;
  cancellationReason: string | null;
  /** `${WEB_URL}/specialus-uzsakymas/<accessToken>`; null, jei WEB_URL nenustatytas. */
  requestUrl: string | null;
  /** `${WEB_URL}/specialus-uzsakymas` (nauja užklausa); null, jei WEB_URL nenustatytas. */
  newRequestUrl: string | null;
  /** `${ADMIN_URL}/special-orders/<id>`; null, jei ADMIN_URL nenustatytas. */
  adminRequestUrl: string | null;
  seller: SellerDetails;
}

/** Būsenos, apie kurias pirkėjui rašom (completed laiško neturi). */
export const SPECIAL_ORDER_STATUS_EMAILS = ['confirmed', 'rejected', 'cancelled'] as const;
export type SpecialOrderStatusEmail = (typeof SPECIAL_ORDER_STATUS_EMAILS)[number];

const FOOTER_REASON = 'pateikėte specialaus užsakymo užklausą';
const ESTIMATE_NOTE =
  'Orientacinė suma apskaičiuota pagal bazines kainas. Galutinę kainą nurodysime patvirtindami užklausą.';
const VIEW_LABEL = 'Peržiūrėti užklausą';

// --- Pagalbinės funkcijos ---

const label = (i: SpecialOrderEmailData['items'][number]) => `${i.productName} ${i.variantName}`;

/** Prekės su orientacinėmis eilučių sumomis ir „Orientacinė suma“. */
function estimateTable(data: SpecialOrderEmailData): [ItemLine[], TotalRow[]] {
  return [
    data.items.map((i) => ({
      label: label(i),
      quantity: i.quantity,
      amount: formatEur(i.estimatedLineTotalCents),
    })),
    [['Orientacinė suma', formatEur(data.estimatedTotalCents), true]],
  ];
}

/**
 * Patvirtintos užklausos prekės: be eilučių sumų (galutinė suma nustatoma visam užsakymui),
 * su orientacine suma tik tada, kai galutinė nuo jos skiriasi.
 */
function finalTable(data: SpecialOrderEmailData, totalCents: number): [ItemLine[], TotalRow[]] {
  const final: TotalRow = ['Galutinė suma', formatEur(totalCents), true];
  return [
    data.items.map((i) => ({ label: label(i), quantity: i.quantity, amount: null })),
    totalCents === data.estimatedTotalCents
      ? [final]
      : [['Orientacinė suma', formatEur(data.estimatedTotalCents), false], final],
  ];
}

const tableHtml = ([lines, totals]: [ItemLine[], TotalRow[]]) => itemsTableHtml(lines, totals);
const tableText = ([lines, totals]: [ItemLine[], TotalRow[]]) => itemsText(lines, totals);

const desiredDateRow = (data: SpecialOrderEmailData): [string, string] => [
  'Pageidaujama data',
  formatCalendarDate(data.desiredDate),
];

/** Patvirtinimo eilutės: galutinė suma, atsiėmimo laikas (Vilniaus) ir vieta. */
function confirmationRows(
  c: NonNullable<SpecialOrderEmailData['confirmation']>,
): [string, string][] {
  return [
    ['Galutinė suma', formatEur(c.totalCents)],
    ['Atsiėmimas', formatPickupRange(c.pickupFrom, c.pickupTo)],
    ['Vieta', c.pickupLocation],
  ];
}

const viewButton = (data: SpecialOrderEmailData) =>
  data.requestUrl ? buttonHtml(data.requestUrl, VIEW_LABEL) : '';

const viewText = (data: SpecialOrderEmailData) =>
  data.requestUrl && `Užklausa internete:\n${data.requestUrl}`;

const footerHtml = (data: SpecialOrderEmailData) => customerFooterHtml(data.seller, FOOTER_REASON);
const footerText = (data: SpecialOrderEmailData) => customerFooterText(data.seller, FOOTER_REASON);

// --- Pirkėjui: užklausa gauta ---

export function renderCustomerSpecialOrderReceived(data: SpecialOrderEmailData): RenderedEmail {
  const num = data.requestNumber;
  const subject = `Gavome jūsų užklausą ${num}`;
  const intro = `Sveiki, ${data.customer.name}! Gavome jūsų specialaus užsakymo užklausą ${num}.`;
  const next =
    'Tai dar ne galutinis užsakymas: peržiūrėsime užklausą ir patvirtinsime galutinę kainą bei atsiėmimo laiką. Kai patvirtinsime, parašysime dar kartą.';
  const details: [string, string][] = [
    desiredDateRow(data),
    ['Apmokėjimas', 'atsiimant'],
    ...(data.customerNotes ? [['Jūsų pastabos', data.customerNotes] as [string, string]] : []),
  ];
  const table = estimateTable(data);

  const html = layout({
    title: subject,
    preheader: `Užklausa ${num}. Galutinę kainą ir atsiėmimo laiką patvirtinsime atskiru laišku.`,
    body: [
      h1('Ačiū, užklausą gavome!'),
      p(escapeHtml(intro)),
      p(escapeHtml(next)),
      h2('Užklausa'),
      tableHtml(table),
      smallNote(ESTIMATE_NOTE),
      h2('Data ir apmokėjimas'),
      detailsHtml(plainRows(details)),
      viewButton(data),
    ].join('\n'),
    footer: footerHtml(data),
    number: num,
  });

  const text = textDoc([
    intro,
    next,
    `Užklausa:\n${tableText(table)}`,
    ESTIMATE_NOTE,
    rowsText(details),
    data.requestUrl && `Užklausos būseną bet kada galite pasitikrinti čia:\n${data.requestUrl}`,
    footerText(data),
  ]);
  return { subject, html, text };
}

// --- Pirkėjui: būsena pasikeitė ---

export function renderCustomerSpecialOrderStatus(
  data: SpecialOrderEmailData,
  status: SpecialOrderStatusEmail,
): RenderedEmail {
  switch (status) {
    case 'confirmed':
      return renderConfirmed(data);
    case 'rejected':
      return renderRejected(data);
    case 'cancelled':
      return renderCancelled(data);
  }
}

function renderConfirmed(data: SpecialOrderEmailData): RenderedEmail {
  const c = data.confirmation;
  if (!c) throw new Error(`Special order ${data.id} has no confirmation`);
  const num = data.requestNumber;
  const subject = `Užklausa ${num} patvirtinta`;
  const intro = `Sveiki, ${data.customer.name}! Jūsų specialaus užsakymo užklausą ${num} patvirtinome.`;
  const pay = `${PAYMENT_TEXT} Atsiimdami sumokėsite ${formatEur(c.totalCents)}.`;
  const rows = confirmationRows(c);
  const table = finalTable(data, c.totalCents);

  const box = boxHtml(
    { bg: COLORS.readyBg, border: COLORS.readyBorder },
    `<p style="margin:0 0 8px;font-size:22px;font-weight:bold;line-height:1.3;color:${COLORS.readyText};">Patvirtinta</p>
${detailsHtml(rows.map(([l, value]) => [l, `<strong>${multiline(value)}</strong>`]))}`,
  );

  const html = layout({
    title: subject,
    preheader: `Užklausa ${num} patvirtinta: ${formatEur(c.totalCents)}, ${rows[1]![1]}.`,
    body: [
      h1('Užklausa patvirtinta'),
      box,
      p(escapeHtml(intro)),
      c.adminMessage
        ? labeledBoxHtml(
            { bg: COLORS.noteBg, border: COLORS.noteBorder },
            'Pardavėjo žinutė',
            c.adminMessage,
          )
        : '',
      p(escapeHtml(pay)),
      h2('Užsakymas'),
      tableHtml(table),
      detailsHtml(plainRows([desiredDateRow(data)])),
      viewButton(data),
    ].join('\n'),
    footer: footerHtml(data),
    number: num,
  });

  const text = textDoc([
    'PATVIRTINTA',
    rowsText(rows),
    intro,
    c.adminMessage && `Pardavėjo žinutė:\n${c.adminMessage}`,
    pay,
    `Užsakymas:\n${tableText(table)}`,
    rowsText([desiredDateRow(data)]),
    viewText(data),
    footerText(data),
  ]);
  return { subject, html, text };
}

function renderRejected(data: SpecialOrderEmailData): RenderedEmail {
  const num = data.requestNumber;
  const subject = `Užklausa ${num} atmesta`;
  const intro = `Sveiki, ${data.customer.name}! Deja, jūsų specialaus užsakymo užklausos ${num} įvykdyti negalime.`;
  const next =
    'Mokėti nieko nereikia. Jei norite, galite pateikti naują užklausą su kita data ar kiekiu.';
  const reason = data.rejectionReason;
  const table = estimateTable(data);

  const html = layout({
    title: subject,
    preheader: `Užklausa ${num} atmesta.${reason ? ` ${oneLine(reason)}` : ''}`,
    body: [
      h1('Užklausa atmesta'),
      p(escapeHtml(intro)),
      reason
        ? labeledBoxHtml({ bg: COLORS.cancelBg, border: COLORS.cancelBorder }, 'Priežastis', reason)
        : '',
      p(
        data.newRequestUrl
          ? `${escapeHtml(next)} <a href="${escapeHtml(data.newRequestUrl)}" style="color:${COLORS.accent};">Nauja užklausa</a>`
          : escapeHtml(next),
      ),
      h2('Užklausa'),
      tableHtml(table),
      detailsHtml(plainRows([desiredDateRow(data)])),
      viewButton(data),
    ].join('\n'),
    footer: footerHtml(data),
    number: num,
  });

  const text = textDoc([
    intro,
    reason && `Priežastis: ${reason}`,
    data.newRequestUrl ? `${next}\n${data.newRequestUrl}` : next,
    `Užklausa:\n${tableText(table)}`,
    rowsText([desiredDateRow(data)]),
    viewText(data),
    footerText(data),
  ]);
  return { subject, html, text };
}

function renderCancelled(data: SpecialOrderEmailData): RenderedEmail {
  const num = data.requestNumber;
  const subject = `Užklausa ${num} atšaukta`;
  const intro = `Sveiki, ${data.customer.name}! Jūsų specialaus užsakymo užklausa ${num} atšaukta.`;
  const charge = 'Mokėti nieko nereikia: specialūs užsakymai apmokami tik atsiimant.';
  const contact = 'Jei turite klausimų, tiesiog atsakykite į šį laišką.';
  const reason = data.cancellationReason;
  const table = data.confirmation
    ? finalTable(data, data.confirmation.totalCents)
    : estimateTable(data);

  const html = layout({
    title: subject,
    preheader: `Užklausa ${num} atšaukta. Mokėti nieko nereikia.`,
    body: [
      h1('Užklausa atšaukta'),
      p(escapeHtml(intro)),
      reason
        ? labeledBoxHtml({ bg: COLORS.cancelBg, border: COLORS.cancelBorder }, 'Priežastis', reason)
        : '',
      p(escapeHtml(charge)),
      p(escapeHtml(contact)),
      h2('Atšaukta užklausa'),
      tableHtml(table),
      detailsHtml(plainRows([desiredDateRow(data)])),
      viewButton(data),
    ].join('\n'),
    footer: footerHtml(data),
    number: num,
  });

  const text = textDoc([
    intro,
    reason && `Priežastis: ${reason}`,
    charge,
    contact,
    `Atšaukta užklausa:\n${tableText(table)}`,
    rowsText([desiredDateRow(data)]),
    viewText(data),
    footerText(data),
  ]);
  return { subject, html, text };
}

// --- Pardavėjui: nauja užklausa ---

export function renderSellerNewSpecialOrder(data: SpecialOrderEmailData): RenderedEmail {
  const { customer } = data;
  const num = data.requestNumber;
  const date = formatCalendarDate(data.desiredDate);
  const subject = oneLine(`Nauja speciali užklausa ${num}: ${customer.name}, ${date}`);
  const contacts = customerContactRows(customer, data.customerNotes);
  const intro = `Gauta nauja specialaus užsakymo užklausa ${num} (orientacinė suma ${formatEur(data.estimatedTotalCents)}). Patvirtink galutinę kainą ir atsiėmimo laiką arba atmesk užklausą admin panelėje.`;
  const table = estimateTable(data);

  const html = layout({
    title: subject,
    preheader: `${customer.name}, ${formatPhone(customer.phone)}, ${date}`,
    body: [
      h1(`Nauja speciali užklausa ${num}`),
      p(escapeHtml(intro)),
      h2('Pirkėjas'),
      detailsHtml(contacts.html),
      h2('Pageidaujama data'),
      p(`<strong>${escapeHtml(date)}</strong>`),
      h2('Prekės'),
      tableHtml(table),
      data.adminRequestUrl ? buttonHtml(data.adminRequestUrl, 'Atidaryti admin panelėje') : '',
    ].join('\n'),
    footer: `${escapeHtml(SHOP_NAME)}: pranešimas apie naują specialaus užsakymo užklausą. Atsakius į šį laišką, atsakymas nueis pirkėjui.`,
    number: num,
  });

  const text = textDoc([
    intro,
    `Pirkėjas:\n${rowsText(contacts.text)}`,
    rowsText([desiredDateRow(data)]),
    `Prekės:\n${tableText(table)}`,
    data.adminRequestUrl && `Admin panelėje:\n${data.adminRequestUrl}`,
  ]);
  return { subject, html, text };
}
