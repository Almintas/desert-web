/** Shop name (header, metadata, OG, emails). */
export const SHOP_NAME = 'Vincento Macarons';

/**
 * The only payment method (no online payments for now). One text in the order
 * form, the confirmation page and customer emails.
 */
export const PAYMENT_TEXT = 'Apmokėjimas atsiimant.';

export const SELLER_FIELDS = ['name', 'businessId', 'address', 'email', 'phone'] as const;
export type SellerField = (typeof SELLER_FIELDS)[number];
export type SellerDetails = Readonly<Record<SellerField, string>>;

/** Social networks whose icons the footer can show (this order = display order). */
export const SOCIAL_NETWORKS = ['facebook', 'instagram', 'tiktok'] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];
/** Each network's profile URL; an empty string hides that icon. */
export type SocialLinks = Readonly<Record<SocialNetwork, string>>;

export const SOCIAL_LABELS: Record<SocialNetwork, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
};

/** Which domain's address can be entered for each network (with or without www). */
export const SOCIAL_DOMAINS: Record<SocialNetwork, string> = {
  facebook: 'facebook.com',
  instagram: 'instagram.com',
  tiktok: 'tiktok.com',
};

/**
 * Shop info the admin changes in settings (without a deploy): seller details,
 * social networks and home page texts. An empty string means "not shown".
 */
export interface ShopInfo {
  seller: SellerDetails;
  social: SocialLinks;
  texts: Readonly<{ tagline: string; subtagline: string }>;
}

/**
 * Default values: apply until the shop info is saved in settings
 * (and in web when the API is unreachable). The values themselves are changed in admin settings, not here.
 */
export const DEFAULT_SHOP_INFO: ShopInfo = {
  seller: {
    /** First and last name (sole trader) or company name. */
    name: 'Ieva Speciūtė',
    /** Sole trader certificate No. or company code: only the number (the label is added when displayed). */
    businessId: '',
    address: 'Kovo 11-osios g. 33, Kaunas',
    /** Email for customers (and Reply-To in emails). */
    email: 'ieva@vincentomacarons.lt',
    phone: '',
  },
  social: {
    // Only profile addresses are shown: until set, there are no network icons.
    facebook: '',
    instagram: '',
    tiktok: '',
  },
  texts: {
    tagline: 'Tokių macarons niekur kitur nerasite.',
    subtagline: 'Rankų darbo, kepami mažais kiekiais – tik pardavimo dienomis.',
  },
};

/**
 * Pickup: one location and one time for all windows (free text, changed in admin
 * settings). Customers see "Atsiėmimas: {location}, {hours}" (see formatPickupInfo).
 */
export interface PickupInfo {
  location: string;
  hours: string;
}

/** Default location when settings have neither a pickup location nor a seller address. */
export const DEFAULT_PICKUP_LOCATION = 'Kovo 11-osios g. 33, Kaunas';
/** Default pickup time (until saved in settings). */
export const DEFAULT_PICKUP_HOURS = '17:00–20:00';

/**
 * Default pickup: the location is the seller's address (empty: DEFAULT_PICKUP_LOCATION),
 * the time is DEFAULT_PICKUP_HOURS.
 */
export function defaultPickupInfo(seller: Pick<SellerDetails, 'address'>): PickupInfo {
  return {
    location: seller.address.trim() || DEFAULT_PICKUP_LOCATION,
    hours: DEFAULT_PICKUP_HOURS,
  };
}

/** Until the settings are saved or when the API is unreachable (web). */
export const DEFAULT_PICKUP_INFO: PickupInfo = defaultPickupInfo(DEFAULT_SHOP_INFO.seller);

const PICKUP_HOURS_RANGE = /^\s*(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})\s*$/;

/**
 * Pickup time from settings if it is exactly "HH:MM–HH:MM" (hyphen, en dash or
 * minus, spaces allowed): { from: '17:00', to: '20:00' }. Otherwise (e.g. "Pirm.–penkt.
 * 17:00–20:00", a non-existent time or an end not later than the start) null.
 */
export function parsePickupHours(hours: string): { from: string; to: string } | null {
  const m = PICKUP_HOURS_RANGE.exec(hours);
  if (!m) return null;
  const [fh, fm, th, tm] = m.slice(1).map(Number) as [number, number, number, number];
  if (fh > 23 || th > 23 || fm > 59 || tm > 59) return null;
  if (th * 60 + tm <= fh * 60 + fm) return null;
  const hhmm = (h: number, min: number) =>
    `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  return { from: hhmm(fh, fm), to: hhmm(th, tm) };
}

/** "Kovo 11-osios g. 33, Kaunas, 17:00–20:00" (after the "Atsiėmimas:" label). */
export function formatPickupInfo(pickup: PickupInfo): string {
  return `${pickup.location}, ${pickup.hours}`;
}

export const SELLER_FIELD_LABELS: Record<SellerField, string> = {
  name: 'Pardavėjas',
  businessId: 'Individualios veiklos pažymos Nr. / įmonės kodas',
  address: 'Adresas',
  email: 'El. paštas',
  phone: 'Telefonas',
};

/** Short businessId label before the number (footer, privacy page). */
export const SELLER_BUSINESS_ID_LABEL = 'IV pažymos Nr.';

/** Seller fields not filled in yet (for the overview warning). */
export function sellerTodoFields(seller: SellerDetails): SellerField[] {
  return SELLER_FIELDS.filter((field) => seller[field].trim().length === 0);
}

/** Seller name for display: until it is filled in, the shop name is shown. */
export function sellerDisplayName(seller: SellerDetails): string {
  return seller.name.trim() || SHOP_NAME;
}

/** `tel:` link from a displayed phone number ("+370 600 12345" → "tel:+37060012345"). */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/**
 * Lithuanian phone number for display: "+370 612 34567" (from "+37061234567", "861234567",
 * "8 612 34567" etc.). Other numbers are returned as entered. For a link: telHref.
 */
export function formatPhone(phone: string): string {
  const raw = phone.trim();
  const digits = raw.replace(/\D/g, '');
  let national: string | null = null;
  if (digits.startsWith('370') && digits.length === 11) national = digits.slice(3);
  else if (digits.startsWith('8') && digits.length === 9 && !raw.startsWith('+')) {
    national = digits.slice(1);
  } else if (digits.length === 8 && !raw.startsWith('+')) national = digits;
  if (!national) return raw;
  return `+370 ${national.slice(0, 3)} ${national.slice(3)}`;
}
