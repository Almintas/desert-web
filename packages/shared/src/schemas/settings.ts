import { z } from 'zod';
import { type PickupInfo, SOCIAL_DOMAINS, type ShopInfo, type SocialNetwork } from '../shop';

/** Limits checked by both the API and the admin form. */
export const SPECIAL_ORDER_LEAD_TIME_DAYS = { min: 0, max: 60 } as const;
export const SPECIAL_ORDER_MAX_DAYS_AHEAD = { min: 1, max: 365 } as const;

const days = (limits: { min: number; max: number }) =>
  z
    .number({ error: 'Įvesk skaičių' })
    .int('Turi būti sveikasis skaičius')
    .min(limits.min, `Ne mažiau kaip ${limits.min}`)
    .max(limits.max, `Ne daugiau kaip ${limits.max}`);

/**
 * Special order settings. The desired date must be between
 * today + leadTimeDays and today + maxDaysAhead (Vilnius time, inclusive).
 */
export const specialOrderSettingsInputSchema = z
  .object({
    /** Whether customers can submit requests (default: disabled). */
    enabled: z.boolean(),
    /** Minimum number of days in advance (0: today is allowed too). */
    leadTimeDays: days(SPECIAL_ORDER_LEAD_TIME_DAYS),
    /** Maximum number of days ahead. */
    maxDaysAhead: days(SPECIAL_ORDER_MAX_DAYS_AHEAD),
  })
  .refine((s) => s.maxDaysAhead >= s.leadTimeDays, {
    message: 'Turi būti ne mažiau nei „Mažiausiai dienų iš anksto“',
    path: ['maxDaysAhead'],
  });
export type SpecialOrderSettings = z.infer<typeof specialOrderSettingsInputSchema>;

export const DEFAULT_SPECIAL_ORDER_SETTINGS: SpecialOrderSettings = {
  enabled: false,
  leadTimeDays: 7,
  maxDaysAhead: 90,
};

// --- Shop info ---

/** Maximum lengths (also the admin form's maxLength). */
export const SHOP_INFO_MAX_LENGTHS = {
  name: 120,
  businessId: 40,
  address: 200,
  email: 120,
  phone: 30,
  url: 300,
  tagline: 120,
  subtagline: 200,
} as const;

const text = (max: number, label: string) =>
  z.string({ error: 'Įvesk tekstą' }).trim().max(max, `${label}: ne daugiau kaip ${max} simbolių`);

const emailSchema = text(SHOP_INFO_MAX_LENGTHS.email, 'El. paštas').refine(
  (v) => v === '' || z.email().safeParse(v).success,
  'Netinkamas el. pašto adresas',
);

/** Phone as free text: only digits, spaces and a leading "+", 6–15 digits. */
const phoneSchema = text(SHOP_INFO_MAX_LENGTHS.phone, 'Telefonas').refine(
  (v) => v === '' || (/^\+?[\d ]+$/.test(v) && /^\d{6,15}$/.test(v.replace(/\D/g, ''))),
  'Telefonas: tik skaitmenys, tarpai ir „+“ (pvz., +370 600 12345)',
);

/** Whether `value` is an https address on the network's domain (with or without www). */
export function isSocialUrl(network: SocialNetwork, value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const domain = SOCIAL_DOMAINS[network];
  const host = url.hostname.toLowerCase();
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    (host === domain || host === `www.${domain}`)
  );
}

/**
 * Whether `value` is a profile address (on the network's domain and with a path after the domain, e.g.
 * instagram.com/vincentomacarons). The platform's home page alone is not considered a profile.
 */
export function isSocialProfileUrl(network: SocialNetwork, value: string): boolean {
  if (!isSocialUrl(network, value)) return false;
  return new URL(value).pathname.replace(/\/+$/, '').length > 1;
}

const socialUrl = (network: SocialNetwork) =>
  text(SHOP_INFO_MAX_LENGTHS.url, 'Adresas').refine(
    (v) => v === '' || isSocialUrl(network, v),
    `Įvesk https://${SOCIAL_DOMAINS[network]}/… adresą arba palik tuščią`,
  );

/** Shop info (admin input and public value). Empty string: not shown. */
export const shopInfoInputSchema = z.object({
  seller: z.object({
    name: text(SHOP_INFO_MAX_LENGTHS.name, 'Pardavėjas'),
    businessId: text(SHOP_INFO_MAX_LENGTHS.businessId, 'Pažymos Nr. / kodas'),
    address: text(SHOP_INFO_MAX_LENGTHS.address, 'Adresas'),
    email: emailSchema,
    phone: phoneSchema,
  }),
  social: z.object({
    facebook: socialUrl('facebook'),
    instagram: socialUrl('instagram'),
    tiktok: socialUrl('tiktok'),
  }),
  texts: z.object({
    tagline: text(SHOP_INFO_MAX_LENGTHS.tagline, 'Šūkis'),
    subtagline: text(SHOP_INFO_MAX_LENGTHS.subtagline, 'Antra eilutė'),
  }),
});
export type ShopInfoInput = z.infer<typeof shopInfoInputSchema>;

const socialProfileUrl = (network: SocialNetwork) =>
  text(SHOP_INFO_MAX_LENGTHS.url, 'Adresas').refine(
    (v) => v === '' || isSocialProfileUrl(network, v),
    `Įvesk profilio adresą, pvz., https://www.${SOCIAL_DOMAINS[network]}/vincentomacarons, arba palik tuščią`,
  );

/**
 * Admin input (PUT /admin/settings): social networks only as profile addresses. Public
 * reading keeps the looser shopInfoInputSchema, so home pages saved earlier
 * do not break the shop info (the site simply does not show them).
 */
export const shopInfoAdminInputSchema = shopInfoInputSchema.extend({
  social: z.object({
    facebook: socialProfileUrl('facebook'),
    instagram: socialProfileUrl('instagram'),
    tiktok: socialProfileUrl('tiktok'),
  }),
});

// --- Pickup ---

export const PICKUP_INFO_MAX_LENGTHS = { location: 200, hours: 100 } as const;

/** Pickup location and time (free text, both required). */
export const pickupInfoInputSchema = z.object({
  location: text(PICKUP_INFO_MAX_LENGTHS.location, 'Atsiėmimo vieta').min(
    1,
    'Įvesk atsiėmimo vietą',
  ),
  hours: text(PICKUP_INFO_MAX_LENGTHS.hours, 'Atsiėmimo laikas').min(1, 'Įvesk atsiėmimo laiką'),
});
export type PickupInfoInput = z.infer<typeof pickupInfoInputSchema>;

/** Shop info with pickup from settings (for the site and emails). */
export interface ShopInfoWithPickup extends ShopInfo {
  pickup: PickupInfo;
}

/**
 * GET /shop-info (public, no authentication): only what the site shows. Until the
 * settings are saved, the default values (DEFAULT_SHOP_INFO, defaultPickupInfo).
 */
export interface ShopInfoDto extends ShopInfoWithPickup {
  /**
   * Whether customers receive emails (RESEND_API_KEY and CUSTOMER_EMAILS_ENABLED=true). Set
   * only from the API environment, not changeable in admin settings. The site does not promise (or deny)
   * emails based on it; when unknown (old API, API unreachable) it is treated as false.
   */
  customerEmails: boolean;
}

// --- The whole settings document ---

/**
 * PUT /admin/settings (owner only). Only the sent parts are updated (specialOrders, shop,
 * pickup), each one in full; at least one is required.
 */
export const adminSettingsInputSchema = z
  .object({
    specialOrders: specialOrderSettingsInputSchema.optional(),
    shop: shopInfoAdminInputSchema.optional(),
    pickup: pickupInfoInputSchema.optional(),
  })
  .refine((s) => s.specialOrders !== undefined || s.shop !== undefined || s.pickup !== undefined, {
    message: 'Nėra ką išsaugoti',
  });
export type AdminSettingsInput = z.infer<typeof adminSettingsInputSchema>;

/** GET / PUT /admin/settings response. */
export interface SettingsDto {
  specialOrders: SpecialOrderSettings;
  shop: ShopInfo;
  /** Until saved: defaultPickupInfo(shop.seller). */
  pickup: PickupInfo;
  /** null: the settings have never been changed (default values). */
  updatedAt: string | null;
}
