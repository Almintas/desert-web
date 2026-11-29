import 'server-only';
import type { AdminDto } from '@desert-web/shared';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { ApiError, apiFetch } from './api';
import { getSessionToken } from './session';

/**
 * The real authorization check: asks the API whether the session is valid.
 * Use it in every protected layout / page / Server Action.
 * cache() ensures one API call per request.
 */
export const requireAdmin = cache(async (): Promise<AdminDto> => {
  const token = await getSessionToken();
  if (!token) redirect('/login');

  try {
    return await apiFetch<AdminDto>('/admin/auth/me', { token });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      // A Server Component cannot delete cookies, so a Route Handler does it.
      redirect('/auth/clear');
    }
    throw error;
  }
});
