const DEV_FALLBACK_SECRET = "super-secure-dev-jwt-secret-key-for-stockroom-2026!!";

/** The one place the signing secret is read. The fallback only applies outside production (local dev and tests). */
export function getSigningSecretString(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("JWT_SECRET must be set in production");
  return DEV_FALLBACK_SECRET;
}
