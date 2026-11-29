import { NextResponse } from 'next/server';

/**
 * The customer's order (/uzsakymas/<accessToken>) and special order request
 * (/specialus-uzsakymas/<accessToken>) pages: the link is a secret key, so
 * it must not end up in the Referer, search engines or any intermediate caches.
 */
export function proxy() {
  const response = NextResponse.next();
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}

// The URL segments (/uzsakymas, /specialus-uzsakymas, /privatumas, /taisykles) and query params
// (?preke=, ?langas=) are Lithuanian on purpose: they are public URLs already sent to customers.
export const config = {
  matcher: ['/uzsakymas/:accessToken', '/specialus-uzsakymas/:accessToken'],
};
