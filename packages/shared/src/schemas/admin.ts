import { z } from 'zod';
import { ADMIN_ROLES, type AdminRole } from '../enums';

export const ADMIN_PASSWORD_MIN_LENGTH = 12;

/** Rules for a new password (creating an admin / changing a password). */
export const adminPasswordSchema = z
  .string()
  .min(
    ADMIN_PASSWORD_MIN_LENGTH,
    `Slaptažodis turi būti bent ${ADMIN_PASSWORD_MIN_LENGTH} simbolių`,
  )
  .max(200, 'Slaptažodis per ilgas');

export const adminEmailSchema = z.string().trim().pipe(z.email('Netinkamas el. paštas').max(200));

export const adminRoleSchema = z.enum(ADMIN_ROLES);

/**
 * Login. Password length is not checked here: a wrong password must get the same
 * 401 response, not a 400 that would reveal the rules.
 */
export const adminLoginInputSchema = z.object({
  email: adminEmailSchema,
  password: z.string().min(1, 'Įvesk slaptažodį').max(200, 'Slaptažodis per ilgas'),
});
export type AdminLoginInput = z.infer<typeof adminLoginInputSchema>;

/** POST /admin/admins: the owner creates a new admin. */
export const adminCreateInputSchema = z.object({
  email: adminEmailSchema,
  password: adminPasswordSchema,
  role: adminRoleSchema,
});
export type AdminCreateInput = z.infer<typeof adminCreateInputSchema>;

/** Error codes returned by /admin/admins (the `code` field in the error response). */
export const ADMIN_ERROR_CODES = [
  /** 409: an admin with this email already exists. */
  'ADMIN_EMAIL_TAKEN',
] as const;
export type AdminErrorCode = (typeof ADMIN_ERROR_CODES)[number];

export interface AdminDto {
  id: string;
  email: string;
  role: AdminRole;
  createdAt: string;
}

/** POST /admin/auth/login response. The token is sent as `Authorization: Bearer <token>`. */
export interface AdminLoginResponse {
  token: string;
  /** ISO date when the session expires. */
  expiresAt: string;
  admin: AdminDto;
}
