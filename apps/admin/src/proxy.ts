import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from '@/lib/session-cookie';

/**
 * An optimistic redirect: without a session cookie straight to /login.
 * This is NOT authorization: the cookie validity is checked by requireAdmin() (lib/dal.ts) via the API.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    // Everything except login, clearing the cookie and static files.
    '/((?!login|auth/clear|_next/static|_next/image|favicon.ico|robots.txt).*)',
  ],
};
