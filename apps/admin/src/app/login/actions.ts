'use server';

import { type AdminLoginResponse, adminLoginInputSchema } from '@desert-web/shared';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError, apiFetch } from '@/lib/api';
import { setSessionCookie } from '@/lib/session';

export interface LoginState {
  error?: string;
  email?: string;
}

const MISSING_SECRET_MESSAGE =
  'Admin serveris neteisingai sukonfigūruotas: nenustatytas INTERNAL_API_SECRET. ' +
  'Prisijungimas išjungtas, kol administratorius jo nenustatys.';

class MissingInternalSecretError extends Error {}

/**
 * The browser IP for API rate limiting (see INTERNAL_API_SECRET). Vercel sets x-forwarded-for itself.
 *
 * In production we do not log in without the secret: otherwise the API would count all logins as
 * one admin server IP and anyone could block all admins. It is checked here,
 * on the first login, and not at build time (Vercel may not provide runtime secrets to the build)
 * and not in instrumentation.ts (in a serverless environment the "server start" is every
 * cold start, and an error thrown there would take down the whole admin without a clear message).
 */
async function forwardedClientHeaders(): Promise<Record<string, string>> {
  const secret = process.env.INTERNAL_API_SECRET?.trim();
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      console.error(
        '[admin] INTERNAL_API_SECRET is not set: login is rejected in production. ' +
          'Set the same value as the API (Railway) in the admin project environment (Vercel).',
      );
      throw new MissingInternalSecretError(MISSING_SECRET_MESSAGE);
    }
    return {};
  }
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip')?.trim();
  return ip ? { 'X-Internal-Secret': secret, 'X-Client-IP': ip } : {};
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '');
  const parsed = adminLoginInputSchema.safeParse({
    email,
    password: String(formData.get('password') ?? ''),
  });
  if (!parsed.success) {
    return { email, error: parsed.error.issues[0]?.message ?? 'Patikrink įvestus duomenis' };
  }

  let clientHeaders: Record<string, string>;
  try {
    clientHeaders = await forwardedClientHeaders();
  } catch (error) {
    if (error instanceof MissingInternalSecretError) return { email, error: error.message };
    throw error;
  }

  let session: AdminLoginResponse;
  try {
    session = await apiFetch<AdminLoginResponse>('/admin/auth/login', {
      method: 'POST',
      body: parsed.data,
      headers: clientHeaders,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 429) {
        return {
          email,
          error: 'Per daug bandymų prisijungti. Palauk minutę ir bandyk dar kartą.',
        };
      }
      return { email, error: error.message };
    }
    return { email, error: 'Nepavyko susisiekti su serveriu. Bandyk vėliau.' };
  }

  await setSessionCookie(session.token, new Date(session.expiresAt));
  redirect('/');
}
