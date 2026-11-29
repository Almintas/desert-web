import {
  formatEur,
  formatPackages,
  formatPhone,
  formatPickupLine,
  type FulfillmentMethod,
  PAYMENT_TEXT,
  type PickupInfo,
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
  textDoc,
  type TotalRow,
} from './email-parts';

export { escapeHtml, type RenderedEmail } from './email-parts';

/** Everything the order emails need (from the order, its window and the configuration). */
export interface OrderEmailData {
  orderId: string;
  orderNumber: string;
  customer: { name: string; email: string; phone: string };
  items: {
    productName: string;
    variantName: string;
    quantity: number;
    /** Items only, without wrapping. */
    lineTotalCents: number;
    /** How many units to gift-wrap (0: not wrapped). */
    giftWrapQuantity: number;
  }[];
  /** Items total (without wrapping). */
  itemsTotalCents: number;
  /** Gift wrapping total (0: not wrapped). */
  giftWrapTotalCents: number;
  /** itemsTotalCents + giftWrapTotalCents. */
  totalCents: number;
  fulfillment: { method: FulfillmentMethod; address: string | null; notes: string | null };
  /** Pickup location and time from settings (shared by all windows). */
  pickup: PickupInfo;
  /** Pickup day "YYYY-MM-DD" (the order's copy); old orders: null. */
  pickupDate: string | null;
  cancellationReason: string | null;
  /** `${WEB_URL}/uzsakymas/<accessToken>`; null if WEB_URL is not set. */
  orderUrl: string | null;
  /** `${ADMIN_URL}/orders/<id>`; null if ADMIN_URL is not set. */
  adminOrderUrl: string | null;
  /** Seller details from settings (the email footer; empty fields are skipped). */
  seller: SellerDetails;
}

/** Statuses we email the customer about (pending and completed have no email). */
export const CUSTOMER_STATUS_EMAILS = ['confirmed', 'ready', 'cancelled'] as const;
export type CustomerStatusEmail = (typeof CUSTOMER_STATUS_EMAILS)[number];

const FOOTER_REASON = 'pateikėte užsakymą';

// --- Helper functions ---

const giftWrapLine = (i: OrderEmailData['items'][number]) =>
  i.giftWrapQuantity > 0 ? `Supakuoti kaip dovaną: ${formatPackages(i.giftWrapQuantity)}` : null;

const giftWrapCount = (data: OrderEmailData) =>
  data.items.reduce((sum, i) => sum + i.giftWrapQuantity, 0);

const itemLines = (data: OrderEmailData): ItemLine[] =>
  data.items.map((i) => ({
    label: `${i.productName} ${i.variantName}`,
    quantity: i.quantity,
    amount: formatEur(i.lineTotalCents),
    note: giftWrapLine(i),
  }));

/**
 * Total rows: with wrapping it is split (Prekės / Dovanų pakavimas / Iš viso), otherwise only
 * "Iš viso".
 */
function totalRows(data: OrderEmailData): TotalRow[] {
  const total: TotalRow = ['Iš viso', formatEur(data.totalCents), true];
  if (data.giftWrapTotalCents <= 0) return [total];
  return [
    ['Prekės', formatEur(data.itemsTotalCents), false],
    [
      `Dovanų pakavimas (${formatPackages(giftWrapCount(data))})`,
      formatEur(data.giftWrapTotalCents),
      false,
    ],
    total,
  ];
}

const orderTableHtml = (data: OrderEmailData) => itemsTableHtml(itemLines(data), totalRows(data));
const orderText = (data: OrderEmailData) => itemsText(itemLines(data), totalRows(data));

/** Pickup (or delivery) rows: [label, value]. */
function fulfillmentRows(data: OrderEmailData): [string, string][] {
  if (data.fulfillment.method === 'delivery') {
    return [['Pristatymo adresas', data.fulfillment.address ?? 'Bus patikslintas']];
  }
  // "gruodžio 23 d. (antradienį), 17:00–20:00, vieta"; without a day: location and time.
  return [['Atsiėmimas', formatPickupLine(data.pickupDate, data.pickup)]];
}

// --- To the customer: order received ---

export function renderCustomerOrderReceived(data: OrderEmailData): RenderedEmail {
  const subject = `Gavome jūsų užsakymą ${data.orderNumber}`;
  const details: [string, string][] = [
    ...fulfillmentRows(data),
    ['Apmokėjimas', 'atsiimant'],
    ...(data.fulfillment.notes
      ? [['Jūsų pastabos', data.fulfillment.notes] as [string, string]]
      : []),
  ];
  const intro = `Sveiki, ${data.customer.name}! Ačiū, jūsų užsakymą gavome. Užsakymo numeris: ${data.orderNumber}.`;
  const next = 'Kai užsakymą patvirtinsime, parašysime dar kartą.';
  const linkIntro = 'Užsakymo būseną bet kada galite pasitikrinti čia:';

  const html = layout({
    title: subject,
    preheader: `Užsakymas ${data.orderNumber}, ${formatEur(data.totalCents)}. ${PAYMENT_TEXT}`,
    body: [
      h1('Ačiū, užsakymą gavome!'),
      p(escapeHtml(intro)),
      p(escapeHtml(next)),
      h2('Užsakymas'),
      orderTableHtml(data),
      h2('Atsiėmimas ir apmokėjimas'),
      detailsHtml(plainRows(details)),
      data.orderUrl ? buttonHtml(data.orderUrl, 'Peržiūrėti užsakymą') : '',
    ].join('\n'),
    footer: customerFooterHtml(data.seller, FOOTER_REASON),
    number: data.orderNumber,
  });

  const text = textDoc([
    intro,
    next,
    `Užsakymas:\n${orderText(data)}`,
    rowsText(details),
    data.orderUrl && `${linkIntro}\n${data.orderUrl}`,
    customerFooterText(data.seller, FOOTER_REASON),
  ]);
  return { subject, html, text };
}

// --- To the customer: status changed ---

export function renderCustomerOrderStatus(
  data: OrderEmailData,
  status: CustomerStatusEmail,
): RenderedEmail {
  switch (status) {
    case 'confirmed':
      return renderConfirmed(data);
    case 'ready':
      return renderReady(data);
    case 'cancelled':
      return renderCancelled(data);
  }
}

function renderConfirmed(data: OrderEmailData): RenderedEmail {
  const subject = `Užsakymas ${data.orderNumber} patvirtintas`;
  const intro = `Sveiki, ${data.customer.name}! Jūsų užsakymą ${data.orderNumber} patvirtinome.`;
  const next = 'Parašysime, kai jis bus paruoštas atsiimti.';
  const details: [string, string][] = [...fulfillmentRows(data), ['Apmokėjimas', 'atsiimant']];

  const html = layout({
    title: subject,
    preheader: `Užsakymas ${data.orderNumber} patvirtintas. ${next}`,
    body: [
      h1('Užsakymas patvirtintas'),
      p(escapeHtml(intro)),
      p(escapeHtml(next)),
      h2('Užsakymas'),
      orderTableHtml(data),
      h2('Atsiėmimas ir apmokėjimas'),
      detailsHtml(plainRows(details)),
      data.orderUrl ? buttonHtml(data.orderUrl, 'Peržiūrėti užsakymą') : '',
    ].join('\n'),
    footer: customerFooterHtml(data.seller, FOOTER_REASON),
    number: data.orderNumber,
  });

  const text = textDoc([
    intro,
    next,
    `Užsakymas:\n${orderText(data)}`,
    rowsText(details),
    data.orderUrl && `Užsakymas internete:\n${data.orderUrl}`,
    customerFooterText(data.seller, FOOTER_REASON),
  ]);
  return { subject, html, text };
}

function renderReady(data: OrderEmailData): RenderedEmail {
  const subject = `Užsakymas ${data.orderNumber} paruoštas atsiimti`;
  const intro = `Sveiki, ${data.customer.name}! Jūsų užsakymas ${data.orderNumber} paruoštas atsiimti.`;
  const pay = `Atsiimdami sumokėsite ${formatEur(data.totalCents)}.`;
  const rows = fulfillmentRows(data);
  const readyHeading =
    data.fulfillment.method === 'delivery' ? 'Užsakymas paruoštas' : 'Paruoštas atsiimti';

  const box = boxHtml(
    { bg: COLORS.readyBg, border: COLORS.readyBorder },
    `<p style="margin:0 0 8px;font-size:22px;font-weight:bold;line-height:1.3;color:${COLORS.readyText};">${escapeHtml(readyHeading)}</p>
${detailsHtml(rows.map(([label, value]) => [label, `<strong>${multiline(value)}</strong>`]))}`,
  );

  const html = layout({
    title: subject,
    preheader: `${readyHeading}: ${rows.map(([, v]) => v).join(', ')}.`,
    body: [
      h1('Užsakymas paruoštas atsiimti'),
      box,
      p(escapeHtml(intro)),
      p(escapeHtml(pay)),
      h2('Užsakymas'),
      orderTableHtml(data),
      data.orderUrl ? buttonHtml(data.orderUrl, 'Peržiūrėti užsakymą') : '',
    ].join('\n'),
    footer: customerFooterHtml(data.seller, FOOTER_REASON),
    number: data.orderNumber,
  });

  const text = textDoc([
    `${readyHeading.toUpperCase()}`,
    rowsText(rows),
    intro,
    pay,
    `Užsakymas:\n${orderText(data)}`,
    data.orderUrl && `Užsakymas internete:\n${data.orderUrl}`,
    customerFooterText(data.seller, FOOTER_REASON),
  ]);
  return { subject, html, text };
}

function renderCancelled(data: OrderEmailData): RenderedEmail {
  const subject = `Užsakymas ${data.orderNumber} atšauktas`;
  const intro = `Sveiki, ${data.customer.name}! Jūsų užsakymas ${data.orderNumber} atšauktas.`;
  const charge =
    'Nieko nenuskaičiavome: užsakymas turėjo būti apmokamas atsiimant, todėl mokėti nieko nereikia.';
  const contact = 'Jei turite klausimų, tiesiog atsakykite į šį laišką.';
  const reason = data.cancellationReason;

  const html = layout({
    title: subject,
    preheader: `Užsakymas ${data.orderNumber} atšauktas. Mokėti nieko nereikia.`,
    body: [
      h1('Užsakymas atšauktas'),
      p(escapeHtml(intro)),
      reason
        ? labeledBoxHtml({ bg: COLORS.cancelBg, border: COLORS.cancelBorder }, 'Priežastis', reason)
        : '',
      p(escapeHtml(charge)),
      p(escapeHtml(contact)),
      h2('Atšauktas užsakymas'),
      orderTableHtml(data),
      data.orderUrl ? buttonHtml(data.orderUrl, 'Peržiūrėti užsakymą') : '',
    ].join('\n'),
    footer: customerFooterHtml(data.seller, FOOTER_REASON),
    number: data.orderNumber,
  });

  const text = textDoc([
    intro,
    reason && `Priežastis: ${reason}`,
    charge,
    contact,
    `Atšauktas užsakymas:\n${orderText(data)}`,
    data.orderUrl && `Užsakymas internete:\n${data.orderUrl}`,
    customerFooterText(data.seller, FOOTER_REASON),
  ]);
  return { subject, html, text };
}

// --- To the seller: new order ---

export function renderSellerNewOrder(data: OrderEmailData): RenderedEmail {
  const { customer } = data;
  const subject = oneLine(
    `Naujas užsakymas ${data.orderNumber}: ${customer.name}, ${formatEur(data.totalCents)}`,
  );
  const contacts = customerContactRows(customer, data.fulfillment.notes);
  const details: [string, string][] = [...fulfillmentRows(data), ['Apmokėjimas', 'atsiimant']];
  const intro = `Gautas naujas užsakymas ${data.orderNumber} (${formatEur(data.totalCents)}).`;

  const html = layout({
    title: subject,
    preheader: `${customer.name}, ${formatPhone(customer.phone)}, ${formatEur(data.totalCents)}`,
    body: [
      h1(`Naujas užsakymas ${data.orderNumber}`),
      p(escapeHtml(intro)),
      h2('Pirkėjas'),
      detailsHtml(contacts.html),
      h2('Prekės'),
      orderTableHtml(data),
      h2('Atsiėmimas'),
      detailsHtml(plainRows(details)),
      data.adminOrderUrl ? buttonHtml(data.adminOrderUrl, 'Atidaryti admin panelėje') : '',
    ].join('\n'),
    footer: `${escapeHtml(SHOP_NAME)}: pranešimas apie naują užsakymą. Atsakius į šį laišką, atsakymas nueis pirkėjui.`,
    number: data.orderNumber,
  });

  const text = textDoc([
    intro,
    `Pirkėjas:\n${rowsText(contacts.text)}`,
    `Prekės:\n${orderText(data)}`,
    rowsText(details),
    data.adminOrderUrl && `Admin panelėje:\n${data.adminOrderUrl}`,
  ]);
  return { subject, html, text };
}
