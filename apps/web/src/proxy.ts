import { NextResponse } from 'next/server';

/**
 * Pirkėjo užsakymo (/uzsakymas/<accessToken>) ir specialaus užsakymo užklausos
 * (/specialus-uzsakymas/<accessToken>) puslapiai: nuoroda yra slaptas raktas, todėl
 * ji neturi patekti į Referer, paieškos sistemas ar jokius tarpinius podėlius.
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
