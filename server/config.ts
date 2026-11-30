import crypto from 'node:crypto';

export interface ServerConfig {
  port: number;
  host: string;
  apiInternalUrl: string;
  sessionSecret: Buffer;
  allowedOrigins: Set<string>;
  isProduction: boolean;
  cookieName: string;
  biometricCookieName: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const isProduction = env.NODE_ENV === 'production';
  const port = Number(env.PORT || 4173);
  const host = env.HOST || '0.0.0.0';
  const apiInternalUrl = (env.API_INTERNAL_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');

  const rawSecret = env.SESSION_SECRET || '';
  if (isProduction && rawSecret.length < 32) {
    throw new Error('Production requires SESSION_SECRET with at least 32 characters.');
  }

  // Derive a 32-byte AES-256 key deterministically from SESSION_SECRET.
  // Production strictly requires SESSION_SECRET >= 32 chars; local dev uses a fixed fallback so
  // biometric/session cookies survive tsx watch restarts.
  const secretMaterial =
    rawSecret.length >= 32
      ? rawSecret
      : rawSecret || 'moly-pwa-local-dev-session-secret-do-not-use-in-prod';
  const sessionSecret = crypto.createHash('sha256').update(secretMaterial).digest();

  const defaultOrigins = [
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ];
  const configuredOrigins = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

  return {
    port,
    host,
    apiInternalUrl,
    sessionSecret,
    allowedOrigins: new Set([...defaultOrigins, ...configuredOrigins]),
    isProduction,
    cookieName: 'moly_pwa_session',
    biometricCookieName: 'moly_pwa_bio',
  };
}
