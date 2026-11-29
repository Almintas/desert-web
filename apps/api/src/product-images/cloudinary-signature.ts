import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Cloudinary response signature (as Cloudinary documents it and as their SDK's
 * `verify_api_response_signature` computes it): SHA-1 of `public_id=<id>&version=<v>` + the API secret,
 * hex. The SDK function takes the secret from the global configuration and does not compare in
 * constant time, so we compute it ourselves (verified in tests against the SDK and a known vector).
 */
export function cloudinaryResponseSignature(
  publicId: string,
  version: number | string,
  apiSecret: string,
  algorithm: 'sha1' | 'sha256' = 'sha1',
): string {
  return createHash(algorithm)
    .update(`public_id=${publicId}&version=${version}${apiSecret}`)
    .digest('hex');
}

/** Constant-time comparison. A SHA-256 signature (64 hex) is accepted if the account uses it. */
export function verifyCloudinaryResponseSignature(
  publicId: string,
  version: number,
  signature: string,
  apiSecret: string,
): boolean {
  const algorithm = signature.length === 64 ? 'sha256' : 'sha1';
  const expected = Buffer.from(
    cloudinaryResponseSignature(publicId, version, apiSecret, algorithm),
  );
  const actual = Buffer.from(signature.toLowerCase());
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
