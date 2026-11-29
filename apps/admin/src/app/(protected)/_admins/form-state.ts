import type { AdminRole } from '@desert-web/shared';

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: 'Savininkas',
  staff: 'Darbuotojas',
};

/** createAdminAction response for the form. */
export interface CreateAdminState {
  error?: string;
  /** Field errors: email, password, passwordRepeat, role. */
  fieldErrors?: Record<string, string>;
  /** The created admin's email (for the success message). */
  createdEmail?: string;
  /** The entered values, so they do not have to be typed again after an error (passwords are not returned). */
  values?: { email: string; role: string };
  /** Submission count: the form `key`, so it is re-rendered after every response. */
  attempt?: number;
}
