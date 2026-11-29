import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from '@/lib/session-cookie';

/**
 * Deletes the cookie of an expired session and redirects to /login.
 * requireAdmin() redirects here when the API responds 401 (a Server Component cannot change cookies).
 */
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL('/login', request.url));
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
