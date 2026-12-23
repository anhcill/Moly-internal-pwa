import crypto from 'node:crypto';

export interface EncryptedSessionPayload {
  sid: string;
  refreshToken: string;
}

export interface AccessTokenEntry {
  educationUnitId?: string;
  accessToken: string;
  expiresAtMs: number;
}

const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

export function encryptJsonCookie<T>(payload: T, key: Buffer): string {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
}

export function decryptJsonCookie<T>(rawCookie: string | undefined, key: Buffer): T | null {
  if (!rawCookie) return null;
  try {
    const buf = Buffer.from(rawCookie, 'base64url');
    if (buf.length <= IV_LENGTH + AUTH_TAG_LENGTH) return null;
    const iv = buf.subarray(0, IV_LENGTH);
    const authTag = buf.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const ciphertext = buf.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

export function encryptSessionCookie(payload: EncryptedSessionPayload, key: Buffer): string {
  return encryptJsonCookie(payload, key);
}

export function decryptSessionCookie(
  rawCookie: string | undefined,
  key: Buffer,
): EncryptedSessionPayload | null {
  const parsed = decryptJsonCookie<Partial<EncryptedSessionPayload>>(rawCookie, key);
  if (!parsed?.sid || !parsed?.refreshToken) return null;
  return { sid: parsed.sid, refreshToken: parsed.refreshToken };
}

/**
 * Keeps short-lived access tokens strictly in server memory keyed by opaque session id
 * and deduplicates concurrent refresh-token rotations across multiple browser tabs.
 */
export class SessionTokenStore {
  private readonly accessTokens = new Map<string, AccessTokenEntry>();
  private readonly inflightRefreshes = new Map<
    string,
    Promise<{ accessToken: string; refreshToken: string; expiresAtMs: number } | null>
  >();

  setAccessToken(sid: string, accessToken: string, expiresAtIso: string, educationUnitId?: string): void {
    const parsedMs = Date.parse(expiresAtIso);
    const expiresAtMs = Number.isFinite(parsedMs) ? parsedMs : Date.now() + 14 * 60 * 1000;
    this.accessTokens.set(sid, { accessToken, expiresAtMs, educationUnitId });
  }

  getEducationUnit(sid: string) {
    return this.accessTokens.get(sid)?.educationUnitId;
  }

  getValidAccessToken(sid: string, skewMs = 30_000): string | null {
    const entry = this.accessTokens.get(sid);
    if (!entry) return null;
    if (Date.now() + skewMs >= entry.expiresAtMs) {
      return null;
    }
    return entry.accessToken;
  }

  clear(sid: string): void {
    this.accessTokens.delete(sid);
    this.inflightRefreshes.delete(sid);
  }

  async refreshSingleFlight(
    sid: string,
    refreshFn: () => Promise<{ accessToken: string; refreshToken: string; expiresAt: string; educationUnitId?: string } | null>,
  ): Promise<{ accessToken: string; refreshToken: string; expiresAtMs: number } | null> {
    const existing = this.inflightRefreshes.get(sid);
    if (existing) {
      return existing;
    }

    const promise = (async () => {
      try {
        const refreshed = await refreshFn();
        if (!refreshed) {
          this.accessTokens.delete(sid);
          return null;
        }
        const parsedMs = Date.parse(refreshed.expiresAt);
        const expiresAtMs = Number.isFinite(parsedMs) ? parsedMs : Date.now() + 14 * 60 * 1000;
        this.accessTokens.set(sid, { accessToken: refreshed.accessToken, expiresAtMs, educationUnitId: refreshed.educationUnitId });
        return {
          accessToken: refreshed.accessToken,
          refreshToken: refreshed.refreshToken,
          expiresAtMs,
        };
      } finally {
        this.inflightRefreshes.delete(sid);
      }
    })();

    this.inflightRefreshes.set(sid, promise);
    return promise;
  }
}
