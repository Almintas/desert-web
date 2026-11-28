'use server';

import { type CreateSpecialOrderResponse, createSpecialOrderInputSchema } from '@desert-web/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { forwardedClientHeaders } from '@/lib/client-headers';
import { ordersDisabledReason, webEnv } from '@/lib/env';
import { NETWORK_ERROR_MESSAGE } from '@/lib/order-errors';
import {
  CHECK_FIELDS_MESSAGE,
  fieldErrorsFromIssues,
  NO_DATE_MESSAGE,
  NO_ITEMS_MESSAGE,
  type SpecialOrderFormState,
  stateFromApiError,
} from '@/lib/special-order-form';

/** Serverio konfigūracijos klaida (ne pirkėjo): detalės tik serverio loguose. */
const UNAVAILABLE_MESSAGE = 'Užklausos pateikti nepavyko. Bandykite vėliau.';

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

function parseItems(raw: string): { variantId: string; quantity: number }[] {
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data)
      ? data.map((i: { variantId?: unknown; quantity?: unknown }) => ({
          variantId: String(i?.variantId ?? ''),
          quantity: Number(i?.quantity),
        }))
      : [];
  } catch {
    return [];
  }
}

/**
 * Pateikia specialaus užsakymo užklausą: POST /special-orders iš serverio su pirkėjo IP
 * (X-Client-IP + INTERNAL_API_SECRET), kaip ir užsakymas. clientRequestId sugeneruoja naršyklė
 * vienam pateikimo bandymui ir siunčia tą patį kartojant (viena užklausa).
 */
export async function submitSpecialOrderAction(
  _prev: SpecialOrderFormState,
  formData: FormData,
): Promise<SpecialOrderFormState> {
  // Kaip užsakymai: be INTERNAL_API_SECRET ar Turnstile site key produkcijoje nesiunčiam.
  const disabledReason = ordersDisabledReason(webEnv());
  if (disabledReason) {
    console.error(`[web] ${disabledReason}`);
    return { status: 'error', message: UNAVAILABLE_MESSAGE };
  }

  const input = {
    clientRequestId: text(formData, 'clientRequestId'),
    customer: {
      name: text(formData, 'name'),
      email: text(formData, 'email'),
      phone: text(formData, 'phone'),
    },
    desiredDate: text(formData, 'desiredDate'),
    items: parseItems(text(formData, 'items')),
    customerNotes: text(formData, 'customerNotes'),
    turnstileToken: text(formData, 'turnstileToken').trim() || undefined,
  };

  const parsed = createSpecialOrderInputSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({
      path: i.path.map(String).join('.'),
      message: i.message,
    }));
    const fieldErrors = fieldErrorsFromIssues(issues);
    if (input.items.length === 0) fieldErrors.items = NO_ITEMS_MESSAGE;
    if (input.desiredDate.trim() === '') fieldErrors.desiredDate = NO_DATE_MESSAGE;
    if (Object.keys(fieldErrors).length > 0) {
      return { status: 'error', message: CHECK_FIELDS_MESSAGE, fieldErrors };
    }
    return {
      status: 'error',
      message: `Nepavyko pateikti užklausos (${issues[0]?.message ?? 'netinkami duomenys'}). Atnaujinkite puslapį ir bandykite dar kartą.`,
    };
  }

  let created: CreateSpecialOrderResponse;
  try {
    created = await apiFetch<CreateSpecialOrderResponse>('/special-orders', {
      method: 'POST',
      body: parsed.data,
      headers: await forwardedClientHeaders(),
    });
  } catch (error) {
    // Bet kokia klaida rodoma formoje (niekada ne bendras klaidos puslapis).
    if (!(error instanceof ApiError)) {
      console.error('[web] POST /special-orders failed', error);
      return { status: 'error', message: NETWORK_ERROR_MESSAGE };
    }
    const { state, log } = stateFromApiError({
      status: error.status,
      body: error.body,
      message: error.message,
    });
    if (log) console.error(`[web] ${log}`);
    return state;
  }

  return { status: 'success', accessToken: created.accessToken };
}
