import type { SpecialOrderSettings } from '@desert-web/shared';

/** saveSettingsAction response (on success a redirect happens). */
export interface SettingsFormState {
  error?: string;
  /** Field errors by the API path (e.g. "specialOrders.leadTimeDays"). */
  fieldErrors?: Record<string, string>;
}

export type SettingsFormValues = SpecialOrderSettings;
