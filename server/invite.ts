import crypto from 'crypto';

export class InviteSecretMissingError extends Error {
  constructor(message = 'INVITE_LINK_SECRET is missing or shorter than 32 characters') {
    super(message);
    this.name = 'InviteSecretMissingError';
  }
}

/**
 * Gets the invite link signing secret from environment.
 * Throws InviteSecretMissingError if missing or under 32 characters.
 */
export function getInviteLinkSecret(): string {
  const secret = process.env.INVITE_LINK_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new InviteSecretMissingError();
  }
  return secret;
}

/**
 * Builds a deterministic 43-character base64url token for a wedding.
 * Token = base64url( HMAC_SHA256(INVITE_LINK_SECRET, weddingId + ":" + version) )
 */
export function buildInviteToken(weddingId: string, version: number): string {
  const secret = getInviteLinkSecret();
  const payload = `${weddingId}:${version}`;
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(payload);
  return hmac.digest('base64url');
}

/**
 * Computes SHA-256 hex hash of plain invite token.
 * Only this hash is stored in MongoDB.
 */
export function hashInviteToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Validates token string format (must be 43 base64url characters).
 */
export function isWellFormedToken(token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/**
 * Builds the full invitation URL.
 */
export function buildInviteUrl(origin: string, token: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/i/${token}`;
}
