/**
 * Imported FIRST in a spec file: the API as in production (NODE_ENV=production). Jest gives each
 * spec file its own copy of process.env, so other files do not see it.
 */
process.env.NODE_ENV = 'production';
process.env.CLOUDINARY_CLOUD_NAME = 'desert-cloud';
process.env.CLOUDINARY_API_KEY = '123456789012345';
process.env.CLOUDINARY_API_SECRET = 'cloudinary-paslaptis-testams';
process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA';
// A lower limit, so we can check that requests without the secret are rate-limited too.
process.env.ORDER_RATE_LIMIT_SHORT = '20';
