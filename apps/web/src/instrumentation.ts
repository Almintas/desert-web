/**
 * When the web server starts (next start, a Vercel function cold start) the environment variables
 * are checked: in production without API_URL the server does not start, and an error with an explanation is visible
 * in the logs (like the API env.ts). Without INTERNAL_API_SECRET or NEXT_TURNSTILE_SITE_KEY the site works,
 * only orders are rejected (see lib/env.ts), so here it is just an error line in the logs.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  const { ordersDisabledReason, validateWebEnv } = await import('./lib/env');
  try {
    const reason = ordersDisabledReason(validateWebEnv());
    if (reason) console.error(`[web] ${reason}`);
  } catch (error) {
    console.error(`[web] ${(error as Error).message}`);
    throw error;
  }
}
