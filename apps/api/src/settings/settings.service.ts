import {
  type AdminSettingsInput,
  DEFAULT_SHOP_INFO,
  DEFAULT_SPECIAL_ORDER_SETTINGS,
  defaultPickupInfo,
  type PickupInfo,
  SELLER_FIELDS,
  type ShopInfo,
  type ShopInfoWithPickup,
  SOCIAL_NETWORKS,
  type SettingsDto,
  type SpecialOrderSettings,
} from '@desert-web/shared';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model } from 'mongoose';
import { GLOBAL_SETTINGS_ID, Settings } from './settings.schema';

/** Stored values with defaults in place of missing ones (lean documents have no defaults). */
function specialOrdersOf(settings: Pick<Settings, 'specialOrders'> | null): SpecialOrderSettings {
  const stored = settings?.specialOrders;
  return {
    enabled: stored?.enabled ?? DEFAULT_SPECIAL_ORDER_SETTINGS.enabled,
    leadTimeDays: stored?.leadTimeDays ?? DEFAULT_SPECIAL_ORDER_SETTINGS.leadTimeDays,
    maxDaysAhead: stored?.maxDaysAhead ?? DEFAULT_SPECIAL_ORDER_SETTINGS.maxDaysAhead,
  };
}

/** Stored shop info; every missing field is replaced with the default. */
export function shopInfoOf(settings: Pick<Settings, 'shop'> | null): ShopInfo {
  const stored = settings?.shop;
  const pick = <K extends string>(
    keys: readonly K[],
    values: Partial<Record<K, string>> | undefined,
    defaults: Readonly<Record<K, string>>,
  ) => Object.fromEntries(keys.map((k) => [k, values?.[k] ?? defaults[k]])) as Record<K, string>;
  return {
    seller: pick(SELLER_FIELDS, stored?.seller, DEFAULT_SHOP_INFO.seller),
    social: pick(SOCIAL_NETWORKS, stored?.social, DEFAULT_SHOP_INFO.social),
    texts: pick(['tagline', 'subtagline'] as const, stored?.texts, DEFAULT_SHOP_INFO.texts),
  };
}

/**
 * Stored pickup; missing fields are defaults: the location is the seller's address (empty:
 * DEFAULT_PICKUP_LOCATION), the time is DEFAULT_PICKUP_HOURS.
 */
export function pickupOf(settings: Pick<Settings, 'shop' | 'pickup'> | null): PickupInfo {
  const defaults = defaultPickupInfo(shopInfoOf(settings).seller);
  return {
    location: settings?.pickup?.location || defaults.location,
    hours: settings?.pickup?.hours || defaults.hours,
  };
}

function toSettingsDto(settings: Settings | null): SettingsDto {
  return {
    specialOrders: specialOrdersOf(settings),
    shop: shopInfoOf(settings),
    pickup: pickupOf(settings),
    updatedAt: settings?.updatedAt?.toISOString() ?? null,
  };
}

@Injectable()
export class SettingsService {
  constructor(@InjectModel(Settings.name) private readonly settingsModel: Model<Settings>) {}

  /**
   * Special order settings at the time of the request. Read-only (no upsert), so it works both for
   * a public request and in a transaction: while the document does not exist, the defaults are returned.
   */
  async specialOrders(session?: ClientSession): Promise<SpecialOrderSettings> {
    const query = this.settingsModel.findById(GLOBAL_SETTINGS_ID, { specialOrders: 1 });
    if (session) query.session(session);
    return specialOrdersOf(await query.lean<Settings>().exec());
  }

  /**
   * Shop info with pickup (public GET /shop-info and emails). Read-only: while
   * the document or fields are missing, the defaults.
   */
  async shopInfo(): Promise<ShopInfoWithPickup> {
    const settings = await this.settingsModel
      .findById(GLOBAL_SETTINGS_ID, { shop: 1, pickup: 1 })
      .lean<Settings>()
      .exec();
    return { ...shopInfoOf(settings), pickup: pickupOf(settings) };
  }

  /** Admin GET: creates the document with the default values if it does not exist yet. */
  async getOrCreate(): Promise<SettingsDto> {
    const settings = await this.settingsModel
      .findOneAndUpdate(
        { _id: GLOBAL_SETTINGS_ID },
        { $setOnInsert: { specialOrders: { ...DEFAULT_SPECIAL_ORDER_SETTINGS } } },
        { upsert: true, new: true, lean: true },
      )
      .exec();
    return toSettingsDto(settings as Settings | null);
  }

  /** Admin PUT (owner only): the sent parts are replaced in full (upsert). */
  async update(input: AdminSettingsInput): Promise<SettingsDto> {
    const $set: Partial<Pick<Settings, 'specialOrders' | 'shop' | 'pickup'>> = {};
    if (input.specialOrders) $set.specialOrders = input.specialOrders;
    if (input.shop) $set.shop = input.shop;
    if (input.pickup) $set.pickup = input.pickup;
    const settings = await this.settingsModel
      .findOneAndUpdate(
        { _id: GLOBAL_SETTINGS_ID },
        {
          $set,
          // When something other than the special orders part is saved for the first time: special orders get the defaults.
          ...(input.specialOrders
            ? {}
            : { $setOnInsert: { specialOrders: { ...DEFAULT_SPECIAL_ORDER_SETTINGS } } }),
        },
        { upsert: true, new: true, lean: true, runValidators: true },
      )
      .exec();
    return toSettingsDto(settings as Settings | null);
  }
}
