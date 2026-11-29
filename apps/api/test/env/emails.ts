/**
 * Imported FIRST in a spec file: all emails enabled (Resend key, seller address,
 * customer emails). The sender in tests is always InMemoryEmailSender (see helpers.ts).
 */
import { SHOP_NAME } from '@desert-web/shared';

process.env.RESEND_API_KEY = 're_test_not_a_real_key';
process.env.RESEND_FROM_EMAIL = `${SHOP_NAME} <uzsakymai@desertai.example>`;
process.env.ORDER_NOTIFY_EMAIL = 'pardavejas@desertai.example';
process.env.CUSTOMER_EMAILS_ENABLED = 'true';
process.env.WEB_URL = 'https://desertai.example/';
process.env.ADMIN_URL = 'https://admin.desertai.example';
