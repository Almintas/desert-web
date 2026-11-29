/**
 * Test Cloudinary settings (not real). Import BEFORE ./helpers, because
 * ConfigModule reads the environment variables when AppModule is loaded.
 * Jest gives each test file a separate process.env, so this does not affect other files.
 */
export const TEST_CLOUDINARY = {
  cloudName: 'desert-test-cloud',
  apiKey: '111122223333444',
  apiSecret: 'testams-skirta-cloudinary-paslaptis',
  folder: 'desert-web/test/products',
};

process.env.CLOUDINARY_CLOUD_NAME = TEST_CLOUDINARY.cloudName;
process.env.CLOUDINARY_API_KEY = TEST_CLOUDINARY.apiKey;
process.env.CLOUDINARY_API_SECRET = TEST_CLOUDINARY.apiSecret;
delete process.env.CLOUDINARY_FOLDER;
