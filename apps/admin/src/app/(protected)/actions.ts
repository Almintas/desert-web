'use server';

import { redirect } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { deleteSessionCookie, getSessionToken } from '@/lib/session';

export async function logoutAction(): Promise<void> {
  const token = await getSessionToken();
  if (token) {
    // Even if the API is unreachable or the session is already invalid, we still delete the local cookie.
    await apiFetch('/admin/auth/logout', { method: 'POST', token }).catch(() => undefined);
  }
  await deleteSessionCookie();
  redirect('/login');
}
