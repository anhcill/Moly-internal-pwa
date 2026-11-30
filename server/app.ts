import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { loadConfig, type ServerConfig } from './config.js';
import {
  decryptJsonCookie,
  decryptSessionCookie,
  encryptJsonCookie,
  encryptSessionCookie,
  SessionTokenStore,
} from './session.js';
import {
  deriveRpId,
  toBase64Url,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  WebAuthnChallengeStore,
  type StoredBiometricCredential,
} from './webauthn.js';

export type FetchLike = typeof fetch;

export interface BuildServerOptions {
  config?: ServerConfig;
  fetchImpl?: FetchLike;
  staticDir?: string;
}

interface UpstreamUserDto {
  id: string;
  username: string;
  fullName: string;
}

interface UpstreamLoginPayload {
  success: boolean;
  data?: {
    accessToken: string;
    refreshToken: string;
    expiresAt: string;
    user: UpstreamUserDto;
  };
  message?: string;
  errors?: Record<string, string[]>;
}

interface UpstreamMePayload {
  success: boolean;
  data?: UpstreamUserDto;
  message?: string;
}

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function setNoStoreHeaders(reply: FastifyReply): void {
  reply.header('Cache-Control', 'no-store, no-cache, max-age=0, must-revalidate');
  reply.header('Pragma', 'no-cache');
}

function getCorrelationId(req: FastifyRequest): string {
  const header = req.headers['x-correlation-id'];
  if (typeof header === 'string' && header.trim().length > 0 && header.length <= 64) {
    return header.trim();
  }
  return crypto.randomUUID();
}

function isOriginAllowed(req: FastifyRequest, config: ServerConfig): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;
  const hostHeader = req.headers.host;

  let candidateOrigin: string | null = null;
  if (typeof originHeader === 'string' && originHeader.trim()) {
    candidateOrigin = originHeader.trim();
  } else if (typeof refererHeader === 'string' && refererHeader.trim()) {
    try {
      candidateOrigin = new URL(refererHeader).origin;
    } catch {
      return false;
    }
  }

  if (!candidateOrigin) {
    return false;
  }

  if (config.allowedOrigins.has(candidateOrigin)) {
    return true;
  }

  if (hostHeader) {
    try {
      const parsed = new URL(candidateOrigin);
      if (parsed.host === hostHeader) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

function setSessionCookie(
  req: FastifyRequest,
  reply: FastifyReply,
  config: ServerConfig,
  sid: string,
  refreshToken: string,
): void {
  const isSecure =
    config.isProduction ||
    req.protocol === 'https' ||
    req.headers['x-forwarded-proto'] === 'https';

  const encrypted = encryptSessionCookie({ sid, refreshToken }, config.sessionSecret);
  reply.setCookie(config.cookieName, encrypted, {
    httpOnly: true,
    secure: isSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  });
}

function clearSessionCookie(reply: FastifyReply, config: ServerConfig): void {
  reply.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
}

function setBiometricCookie(
  req: FastifyRequest,
  reply: FastifyReply,
  config: ServerConfig,
  cred: StoredBiometricCredential,
): void {
  const isSecure =
    config.isProduction ||
    req.protocol === 'https' ||
    req.headers['x-forwarded-proto'] === 'https';

  const encrypted = encryptJsonCookie(cred, config.sessionSecret);
  reply.setCookie(config.biometricCookieName, encrypted, {
    httpOnly: true,
    secure: isSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  });
}

function readBiometricCookie(
  req: FastifyRequest,
  config: ServerConfig,
): StoredBiometricCredential | null {
  const parsed = decryptJsonCookie<Partial<StoredBiometricCredential>>(
    req.cookies[config.biometricCookieName],
    config.sessionSecret,
  );
  if (
    !parsed?.credentialId ||
    !parsed?.publicKeySpkiB64 ||
    !parsed?.refreshToken ||
    !parsed?.userId ||
    !parsed?.username
  ) {
    return null;
  }
  return parsed as StoredBiometricCredential;
}

function clearBiometricCookie(reply: FastifyReply, config: ServerConfig): void {
  reply.clearCookie(config.biometricCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
}

function resolveRequestOrigin(req: FastifyRequest): string {
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader.trim()) {
    return originHeader.trim();
  }
  const proto =
    req.headers['x-forwarded-proto'] === 'https' || req.protocol === 'https' ? 'https' : 'http';
  const host = req.headers.host || 'localhost:5173';
  return `${proto}://${host}`;
}

function buildQueryString(query: Record<string, unknown> | undefined, allowedKeys: string[]): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const key of allowedKeys) {
    const val = query[key];
    if (typeof val === 'string' && val.trim() !== '') {
      params.set(key, val.trim());
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      params.set(key, String(val));
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export async function buildServer(options: BuildServerOptions = {}): Promise<FastifyInstance> {
  const config = options.config ?? loadConfig();
  const fetchImpl = options.fetchImpl ?? fetch;
  const tokenStore = new SessionTokenStore();
  const webauthnChallenges = new WebAuthnChallengeStore();

  const app = Fastify({
    logger: {
      level: config.isProduction ? 'info' : 'warn',
      redact: [
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers["set-cookie"]',
        'body.password',
        'body.refreshToken',
      ],
    },
    trustProxy: true,
  });

  await app.register(fastifyCookie);

  // Enforce CSRF Origin check & no-store headers on all /bff/* routes
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/bff/')) return;
    setNoStoreHeaders(reply);
    const correlationId = getCorrelationId(req);
    reply.header('X-Correlation-Id', correlationId);

    if (!isOriginAllowed(req, config)) {
      return reply.status(403).send({
        success: false,
        message: 'Origin không hợp lệ (bảo vệ CSRF).',
      });
    }
  });

  async function resolveAccessToken(
    req: FastifyRequest,
    reply: FastifyReply,
    correlationId: string,
    forceRefresh = false,
  ): Promise<{ sid: string; accessToken: string; refreshToken: string } | null> {
    const session = decryptSessionCookie(req.cookies[config.cookieName], config.sessionSecret);
    if (!session) return null;

    if (!forceRefresh) {
      const cached = tokenStore.getValidAccessToken(session.sid);
      if (cached) {
        return { sid: session.sid, accessToken: cached, refreshToken: session.refreshToken };
      }
    }

    const refreshed = await tokenStore.refreshSingleFlight(session.sid, async () => {
      const res = await fetchImpl(`${config.apiInternalUrl}/api/v1/auth/refresh-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Correlation-Id': correlationId,
        },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });

      if (!res.ok) return null;
      const body = (await res.json()) as UpstreamLoginPayload;
      if (!body.success || !body.data?.accessToken || !body.data?.refreshToken) {
        return null;
      }
      return {
        accessToken: body.data.accessToken,
        refreshToken: body.data.refreshToken,
        expiresAt: body.data.expiresAt,
      };
    });

    if (!refreshed) {
      clearSessionCookie(reply, config);
      return null;
    }

    setSessionCookie(req, reply, config, session.sid, refreshed.refreshToken);

    // Keep biometric credential's refresh token synchronized on rotation so it never triggers token reuse detection
    const existingBio = readBiometricCookie(req, config);
    if (existingBio && existingBio.sid === session.sid) {
      setBiometricCookie(req, reply, config, {
        ...existingBio,
        refreshToken: refreshed.refreshToken,
      });
    }

    return {
      sid: session.sid,
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
    };
  }

  async function proxyAuthorized(
    req: FastifyRequest,
    reply: FastifyReply,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    upstreamPath: string,
    body?: unknown,
  ) {
    const correlationId = getCorrelationId(req);
    const resolved = await resolveAccessToken(req, reply, correlationId, false);
    if (!resolved) {
      return reply.status(401).send({
        success: false,
        message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      });
    }

    const execute = async (accessToken: string) => {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        'X-Correlation-Id': correlationId,
      };
      const init: RequestInit = { method, headers };
      if (body !== undefined && method !== 'GET') {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
      }
      return fetchImpl(`${config.apiInternalUrl}${upstreamPath}`, init);
    };

    try {
      let upstreamRes = await execute(resolved.accessToken);
      if (upstreamRes.status === 401) {
        const retried = await resolveAccessToken(req, reply, correlationId, true);
        if (!retried) {
          return reply.status(401).send({
            success: false,
            message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
          });
        }
        upstreamRes = await execute(retried.accessToken);
      }

      const text = await upstreamRes.text();
      let payload: unknown;
      try {
        payload = text ? JSON.parse(text) : { success: upstreamRes.ok };
      } catch {
        payload = {
          success: upstreamRes.ok,
          message: text || `Lỗi máy chủ (${upstreamRes.status})`,
        };
      }

      return reply.status(upstreamRes.status).send(payload);
    } catch {
      return reply.status(502).send({
        success: false,
        message: 'Không thể kết nối tới InternalManagement API. Vui lòng kiểm tra mạng hoặc thử lại.',
      });
    }
  }

  // ── Health endpoints ──
  app.get('/health', async () => ({
    status: 'ok',
    service: 'internal-management-pwa',
  }));

  app.get('/bff/health/upstream', async (req, reply) => {
    try {
      const res = await fetchImpl(`${config.apiInternalUrl}/health/ready`, {
        headers: { 'X-Correlation-Id': getCorrelationId(req) },
      });
      const text = await res.text();
      return reply.status(res.ok ? 200 : 503).send({
        success: res.ok,
        status: text.trim() || String(res.status),
      });
    } catch {
      return reply.status(502).send({
        success: false,
        status: 'Unreachable',
      });
    }
  });

  // ── Auth BFF endpoints (tokens never sent to browser) ──
  app.post<{ Body: { username?: string; password?: string } }>(
    '/bff/auth/login',
    async (req, reply) => {
      const correlationId = getCorrelationId(req);
      const username = req.body?.username?.trim() || '';
      const password = req.body?.password || '';
      if (!username || !password) {
        return reply.status(400).send({
          success: false,
          message: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.',
        });
      }

      try {
        const res = await fetchImpl(`${config.apiInternalUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Correlation-Id': correlationId,
          },
          body: JSON.stringify({ username, password }),
        });

        const payload = (await res.json()) as UpstreamLoginPayload;
        if (!res.ok || !payload.success || !payload.data) {
          return reply.status(res.status || 401).send({
            success: false,
            message: payload.message || 'Đăng nhập thất bại.',
          });
        }

        const sid = crypto.randomUUID();
        tokenStore.setAccessToken(sid, payload.data.accessToken, payload.data.expiresAt);
        setSessionCookie(req, reply, config, sid, payload.data.refreshToken);

        const existingBio = readBiometricCookie(req, config);
        if (existingBio) {
          if (existingBio.userId === payload.data.user.id) {
            setBiometricCookie(req, reply, config, {
              ...existingBio,
              sid,
              refreshToken: payload.data.refreshToken,
              username: payload.data.user.username,
              fullName: payload.data.user.fullName,
            });
          } else {
            // Different user logged in on this device -> clear previous user's biometric binding
            clearBiometricCookie(reply, config);
          }
        }

        return reply.status(200).send({
          success: true,
          data: {
            user: payload.data.user,
            expiresAt: payload.data.expiresAt,
          },
          message: payload.message || 'Đăng nhập thành công.',
        });
      } catch {
        return reply.status(502).send({
          success: false,
          message: 'Không thể kết nối tới InternalManagement API.',
        });
      }
    },
  );

  app.get('/bff/auth/me', async (req, reply) => {
    return proxyAuthorized(req, reply, 'GET', '/api/v1/auth/me');
  });

  app.post('/bff/auth/lock', async (req, reply) => {
    const session = decryptSessionCookie(req.cookies[config.cookieName], config.sessionSecret);
    if (session) {
      tokenStore.clear(session.sid);
    }
    clearSessionCookie(reply, config);
    return reply.status(200).send({
      success: true,
      message: 'Đã khóa phiên. Dùng Vân tay / Face ID để mở lại nhanh.',
    });
  });

  app.post('/bff/auth/logout', async (req, reply) => {
    const correlationId = getCorrelationId(req);
    const session = decryptSessionCookie(req.cookies[config.cookieName], config.sessionSecret);
    if (session) {
      const token = tokenStore.getValidAccessToken(session.sid, 0);
      if (token) {
        try {
          await fetchImpl(`${config.apiInternalUrl}/api/v1/auth/logout`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'X-Correlation-Id': correlationId,
            },
          });
        } catch {
          // Always clear local BFF session even if upstream fails
        }
      }
      tokenStore.clear(session.sid);
    }
    clearSessionCookie(reply, config);
    clearBiometricCookie(reply, config);
    return reply.status(200).send({
      success: true,
      message: 'Đã đăng xuất hoàn toàn và gỡ phiên sinh trắc học trên thiết bị này.',
    });
  });

  // ── WebAuthn Biometric (Face ID / Touch ID / Fingerprint / Windows Hello) ──
  app.get('/bff/auth/biometric/status', async (req, reply) => {
    const bio = readBiometricCookie(req, config);
    if (!bio) {
      return reply.status(200).send({
        success: true,
        data: { enrolled: false },
      });
    }
    return reply.status(200).send({
      success: true,
      data: {
        enrolled: true,
        username: bio.username,
        fullName: bio.fullName,
        registeredAt: bio.registeredAt,
      },
    });
  });

  app.post('/bff/auth/biometric/register/options', async (req, reply) => {
    const correlationId = getCorrelationId(req);
    const session = decryptSessionCookie(req.cookies[config.cookieName], config.sessionSecret);
    const resolved = await resolveAccessToken(req, reply, correlationId, false);
    if (!session || !resolved) {
      return reply.status(401).send({
        success: false,
        message: 'Vui lòng đăng nhập trước khi bật Vân tay / Face ID.',
      });
    }

    const meRes = await fetchImpl(`${config.apiInternalUrl}/api/v1/auth/me`, {
      headers: {
        Authorization: `Bearer ${resolved.accessToken}`,
        Accept: 'application/json',
        'X-Correlation-Id': correlationId,
      },
    });
    if (!meRes.ok) {
      return reply.status(401).send({
        success: false,
        message: 'Không thể xác minh tài khoản hiện tại.',
      });
    }
    const mePayload = (await meRes.json()) as UpstreamMePayload;
    if (!mePayload.success || !mePayload.data) {
      return reply.status(401).send({
        success: false,
        message: 'Không thể đọc thông tin tài khoản.',
      });
    }

    const origin = resolveRequestOrigin(req);
    const rpId = deriveRpId(origin);
    const challenge = webauthnChallenges.create({
      type: 'register',
      rpId,
      origin,
      sid: session.sid,
    });

    const user = mePayload.data;
    return reply.status(200).send({
      success: true,
      data: {
        challenge,
        rp: {
          name: 'MOLY Internal Management',
          id: rpId,
        },
        user: {
          id: toBase64Url(Buffer.from(user.id, 'utf8')),
          name: user.username,
          displayName: user.fullName || user.username,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256 (Face ID, Touch ID, Android, Windows Hello)
          { type: 'public-key', alg: -257 }, // RS256 fallback
        ],
        timeout: 60_000,
        attestation: 'none',
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
      },
    });
  });

  app.post<{
    Body: {
      challenge?: string;
      credentialId?: string;
      clientDataJSON?: string;
      attestationObject?: string;
      authenticatorData?: string;
      publicKeySpki?: string;
      publicKeyAlgorithm?: number;
    };
  }>('/bff/auth/biometric/register/verify', async (req, reply) => {
    const correlationId = getCorrelationId(req);
    const session = decryptSessionCookie(req.cookies[config.cookieName], config.sessionSecret);
    const resolved = await resolveAccessToken(req, reply, correlationId, false);
    if (!session || !resolved) {
      return reply.status(401).send({
        success: false,
        message: 'Phiên đăng nhập không hợp lệ.',
      });
    }

    const { challenge, credentialId, clientDataJSON, attestationObject, authenticatorData, publicKeySpki, publicKeyAlgorithm } =
      req.body ?? {};
    if (!challenge || !credentialId || !clientDataJSON) {
      return reply.status(400).send({
        success: false,
        message: 'Thiếu dữ liệu xác thực sinh trắc học.',
      });
    }

    const pending = webauthnChallenges.consume(challenge, 'register');
    if (!pending || pending.sid !== session.sid) {
      return reply.status(400).send({
        success: false,
        message: 'Phiên đăng ký Vân tay / Face ID đã hết hạn. Vui lòng thử lại.',
      });
    }

    let verified;
    try {
      verified = verifyRegistrationResponse({
        credentialId,
        clientDataJSON,
        attestationObject,
        authenticatorData,
        publicKeySpki,
        publicKeyAlgorithm,
        expectedChallenge: pending.challenge,
        expectedOrigin: pending.origin,
        expectedRpId: pending.rpId,
      });
    } catch (err) {
      return reply.status(400).send({
        success: false,
        message: err instanceof Error ? err.message : 'Xác minh đăng ký sinh trắc học thất bại.',
      });
    }

    const meRes = await fetchImpl(`${config.apiInternalUrl}/api/v1/auth/me`, {
      headers: {
        Authorization: `Bearer ${resolved.accessToken}`,
        Accept: 'application/json',
        'X-Correlation-Id': correlationId,
      },
    });
    const mePayload = meRes.ok ? ((await meRes.json()) as UpstreamMePayload) : null;
    if (!mePayload?.success || !mePayload.data) {
      return reply.status(401).send({
        success: false,
        message: 'Không thể xác minh tài khoản.',
      });
    }

    // Always bind the latest (possibly just-rotated) refreshToken
    const cred: StoredBiometricCredential = {
      credentialId: verified.credentialId,
      publicKeySpkiB64: verified.publicKeySpkiB64,
      alg: verified.alg,
      signCount: verified.signCount,
      userId: mePayload.data.id,
      username: mePayload.data.username,
      fullName: mePayload.data.fullName,
      sid: resolved.sid,
      refreshToken: resolved.refreshToken,
      registeredAt: new Date().toISOString(),
    };
    setBiometricCookie(req, reply, config, cred);

    return reply.status(200).send({
      success: true,
      data: {
        enrolled: true,
        username: cred.username,
        fullName: cred.fullName,
        registeredAt: cred.registeredAt,
      },
      message: 'Đã bật đăng nhập bằng Vân tay / Face ID trên thiết bị này.',
    });
  });

  app.post('/bff/auth/biometric/login/options', async (req, reply) => {
    const bio = readBiometricCookie(req, config);
    if (!bio) {
      return reply.status(404).send({
        success: false,
        message: 'Thiết bị này chưa bật Vân tay / Face ID.',
      });
    }

    const origin = resolveRequestOrigin(req);
    const rpId = deriveRpId(origin);
    const challenge = webauthnChallenges.create({
      type: 'login',
      rpId,
      origin,
      credentialId: bio.credentialId,
    });

    return reply.status(200).send({
      success: true,
      data: {
        challenge,
        rpId,
        timeout: 60_000,
        userVerification: 'required',
        allowCredentials: [
          {
            type: 'public-key',
            id: bio.credentialId,
            transports: ['internal'],
          },
        ],
      },
    });
  });

  app.post<{
    Body: {
      challenge?: string;
      credentialId?: string;
      clientDataJSON?: string;
      authenticatorData?: string;
      signature?: string;
    };
  }>('/bff/auth/biometric/login/verify', async (req, reply) => {
    const correlationId = getCorrelationId(req);
    const bio = readBiometricCookie(req, config);
    if (!bio) {
      return reply.status(401).send({
        success: false,
        message: 'Thiết bị chưa bật Vân tay / Face ID.',
      });
    }

    const { challenge, credentialId, clientDataJSON, authenticatorData, signature } = req.body ?? {};
    if (!challenge || !credentialId || !clientDataJSON || !authenticatorData || !signature) {
      return reply.status(400).send({
        success: false,
        message: 'Thiếu chữ ký xác thực sinh trắc học.',
      });
    }

    const pending = webauthnChallenges.consume(challenge, 'login');
    if (!pending || pending.credentialId !== bio.credentialId) {
      return reply.status(400).send({
        success: false,
        message: 'Phiên xác thực Vân tay / Face ID đã hết hạn. Vui lòng thử lại.',
      });
    }

    let verified;
    try {
      verified = verifyAuthenticationResponse({
        credentialId,
        clientDataJSON,
        authenticatorData,
        signature,
        stored: bio,
        expectedChallenge: pending.challenge,
        expectedOrigin: pending.origin,
        expectedRpId: pending.rpId,
      });
    } catch (err) {
      return reply.status(401).send({
        success: false,
        message: err instanceof Error ? err.message : 'Xác thực Vân tay / Face ID thất bại.',
      });
    }

    try {
      const refreshRes = await fetchImpl(`${config.apiInternalUrl}/api/v1/auth/refresh-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Correlation-Id': correlationId,
        },
        body: JSON.stringify({ refreshToken: bio.refreshToken }),
      });

      const payload = (await refreshRes.json().catch(() => null)) as UpstreamLoginPayload | null;
      if (!refreshRes.ok || !payload?.success || !payload.data) {
        clearBiometricCookie(reply, config);
        return reply.status(401).send({
          success: false,
          message:
            payload?.message ||
            'Phiên sinh trắc học đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại bằng mật khẩu.',
        });
      }

      const newSid = crypto.randomUUID();
      tokenStore.setAccessToken(newSid, payload.data.accessToken, payload.data.expiresAt);
      setSessionCookie(req, reply, config, newSid, payload.data.refreshToken);
      setBiometricCookie(req, reply, config, {
        ...bio,
        sid: newSid,
        signCount: verified.newSignCount,
        refreshToken: payload.data.refreshToken,
        username: payload.data.user.username,
        fullName: payload.data.user.fullName,
      });

      return reply.status(200).send({
        success: true,
        data: {
          user: payload.data.user,
          expiresAt: payload.data.expiresAt,
        },
        message: 'Đăng nhập bằng Vân tay / Face ID thành công.',
      });
    } catch {
      return reply.status(502).send({
        success: false,
        message: 'Không thể kết nối tới InternalManagement API.',
      });
    }
  });

  app.delete('/bff/auth/biometric', async (_req, reply) => {
    clearBiometricCookie(reply, config);
    return reply.status(200).send({
      success: true,
      message: 'Đã tắt Vân tay / Face ID trên thiết bị này.',
    });
  });

  // ── Allowlisted CSCA Student & Class routes ──
  app.get('/bff/csca/students', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['search']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/csca/students${qs}`);
  });

  app.get('/bff/csca/classes', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'search',
      'batch',
      'status',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/csca/classes${qs}`);
  });

  app.get('/bff/csca/classes/next-code', async (req, reply) => {
    return proxyAuthorized(req, reply, 'GET', '/api/v1/csca/classes/next-code');
  });

  app.get<{ Params: { id: string } }>('/bff/csca/classes/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'GET', `/api/v1/csca/classes/${req.params.id}`);
  });

  app.post('/bff/csca/classes', async (req, reply) => {
    return proxyAuthorized(req, reply, 'POST', '/api/v1/csca/classes', req.body);
  });

  app.put<{ Params: { id: string } }>('/bff/csca/classes/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'PUT', `/api/v1/csca/classes/${req.params.id}`, req.body);
  });

  app.delete<{ Params: { id: string } }>('/bff/csca/classes/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'DELETE', `/api/v1/csca/classes/${req.params.id}`);
  });

  // Schedules
  app.get<{ Params: { id: string } }>('/bff/csca/classes/:id/schedules', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'GET', `/api/v1/csca/classes/${req.params.id}/schedules`);
  });

  app.post<{ Params: { id: string } }>('/bff/csca/classes/:id/schedules', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/csca/classes/${req.params.id}/schedules`,
      req.body,
    );
  });

  app.delete<{ Params: { id: string; scheduleId: string } }>(
    '/bff/csca/classes/:id/schedules/:scheduleId',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id) || !UUID_REGEX.test(req.params.scheduleId)) {
        return reply.status(400).send({ success: false, message: 'Mã lớp hoặc lịch không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'DELETE',
        `/api/v1/csca/classes/${req.params.id}/schedules/${req.params.scheduleId}`,
      );
    },
  );

  // Lesson Sessions & Attendance
  app.get<{ Params: { id: string } }>('/bff/csca/classes/:id/sessions', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
    }
    const qs = buildQueryString(req.query as Record<string, unknown>, ['fromDate', 'toDate']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/csca/classes/${req.params.id}/sessions${qs}`);
  });

  app.post<{ Params: { id: string } }>('/bff/csca/classes/:id/sessions', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/csca/classes/${req.params.id}/sessions`,
      req.body,
    );
  });

  app.post<{ Params: { id: string } }>(
    '/bff/csca/classes/:id/sessions/generate',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/csca/classes/${req.params.id}/sessions/generate`,
        req.body,
      );
    },
  );

  app.post<{ Params: { id: string; sessionId: string } }>(
    '/bff/csca/classes/:id/sessions/:sessionId/cancel',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id) || !UUID_REGEX.test(req.params.sessionId)) {
        return reply.status(400).send({ success: false, message: 'Mã lớp hoặc buổi học không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/csca/classes/${req.params.id}/sessions/${req.params.sessionId}/cancel`,
        req.body,
      );
    },
  );

  app.get<{ Params: { id: string; sessionId: string } }>(
    '/bff/csca/classes/:id/sessions/:sessionId/attendance',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id) || !UUID_REGEX.test(req.params.sessionId)) {
        return reply.status(400).send({ success: false, message: 'Mã lớp hoặc buổi học không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'GET',
        `/api/v1/csca/classes/${req.params.id}/sessions/${req.params.sessionId}/attendance`,
      );
    },
  );

  app.put<{ Params: { id: string; sessionId: string } }>(
    '/bff/csca/classes/:id/sessions/:sessionId/attendance',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id) || !UUID_REGEX.test(req.params.sessionId)) {
        return reply.status(400).send({ success: false, message: 'Mã lớp hoặc buổi học không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'PUT',
        `/api/v1/csca/classes/${req.params.id}/sessions/${req.params.sessionId}/attendance`,
        req.body,
      );
    },
  );

  app.post<{ Params: { id: string } }>('/bff/csca/classes/:id/students', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/csca/classes/${req.params.id}/students`,
      req.body,
    );
  });

  app.put<{ Params: { id: string; studentId: string } }>(
    '/bff/csca/classes/:id/students/:studentId/payment',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id) || !UUID_REGEX.test(req.params.studentId)) {
        return reply.status(400).send({ success: false, message: 'Mã lớp hoặc học viên không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'PUT',
        `/api/v1/csca/classes/${req.params.id}/students/${req.params.studentId}/payment`,
        req.body,
      );
    },
  );

  app.delete<{ Params: { id: string; studentId: string } }>(
    '/bff/csca/classes/:id/students/:studentId',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id) || !UUID_REGEX.test(req.params.studentId)) {
        return reply.status(400).send({ success: false, message: 'Mã lớp hoặc học viên không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'DELETE',
        `/api/v1/csca/classes/${req.params.id}/students/${req.params.studentId}`,
      );
    },
  );

  // ── Allowlisted EdTech Course routes (needed for quick-create course inside enrollment) ──
  app.get('/bff/edtech/courses', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'search',
      'status',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/edtech/courses${qs}`);
  });

  app.post('/bff/edtech/courses', async (req, reply) => {
    return proxyAuthorized(req, reply, 'POST', '/api/v1/edtech/courses', req.body);
  });

  // ── Allowlisted Finance Workspace & Ledger routes ──
  app.get('/bff/finance/workspace', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'from',
      'horizonMonths',
      'collectionPercent',
      'costFactor',
      'openingCash',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/finance/workspace${qs}`);
  });

  app.get('/bff/finance/overview', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['from', 'to']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/finance/overview${qs}`);
  });

  app.get('/bff/finance/cash-flow', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'from',
      'to',
      'businessUnitId',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/finance/cash-flow${qs}`);
  });

  app.get('/bff/finance/transactions', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'from',
      'to',
      'type',
      'businessUnitId',
      'referenceType',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/finance/transactions${qs}`);
  });

  app.post('/bff/finance/transactions', async (req, reply) => {
    return proxyAuthorized(req, reply, 'POST', '/api/v1/finance/transactions', req.body);
  });

  app.get('/bff/finance/categories', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['type', 'includeInactive']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/finance/categories${qs}`);
  });

  app.get('/bff/finance/cash-accounts', async (req, reply) => {
    return proxyAuthorized(req, reply, 'GET', '/api/v1/finance/cash-accounts');
  });

  app.get('/bff/finance/audit-trail', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'from',
      'to',
      'search',
      'take',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/finance/audit-trail${qs}`);
  });

  app.get('/bff/finance/workspace/teachers', async (req, reply) => {
    return proxyAuthorized(req, reply, 'GET', '/api/v1/finance/workspace/teachers');
  });

  app.post('/bff/finance/workspace/teacher-advances', async (req, reply) => {
    return proxyAuthorized(
      req,
      reply,
      'POST',
      '/api/v1/finance/workspace/teacher-advances',
      req.body,
    );
  });

  app.post<{ Params: { id: string } }>(
    '/bff/finance/workspace/teacher-advances/:id/returns',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã khoản ứng không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/finance/workspace/teacher-advances/${req.params.id}/returns`,
        req.body,
      );
    },
  );

  app.post('/bff/finance/workspace/teacher-payments', async (req, reply) => {
    return proxyAuthorized(
      req,
      reply,
      'POST',
      '/api/v1/finance/workspace/teacher-payments',
      req.body,
    );
  });

  app.post('/bff/finance/workspace/planned-movements', async (req, reply) => {
    return proxyAuthorized(
      req,
      reply,
      'POST',
      '/api/v1/finance/workspace/planned-movements',
      req.body,
    );
  });

  app.post<{ Params: { id: string } }>(
    '/bff/finance/workspace/planned-movements/:id/settle',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã kế hoạch không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/finance/workspace/planned-movements/${req.params.id}/settle`,
      );
    },
  );

  app.post<{ Params: { id: string } }>(
    '/bff/finance/workspace/planned-movements/:id/cancel',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã kế hoạch không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/finance/workspace/planned-movements/${req.params.id}/cancel`,
      );
    },
  );

  app.get('/bff/finance/workspace/receivables', async (req, reply) => {
    return proxyAuthorized(req, reply, 'GET', '/api/v1/finance/workspace/receivables');
  });

  app.post<{ Params: { id: string } }>(
    '/bff/finance/workspace/receivables/:id/receipts',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã công nợ không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/finance/workspace/receivables/${req.params.id}/receipts`,
        req.body,
      );
    },
  );

  app.post<{ Params: { id: string } }>(
    '/bff/finance/workspace/receivables/:id/refunds',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã công nợ không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/finance/workspace/receivables/${req.params.id}/refunds`,
        req.body,
      );
    },
  );

  app.put<{ Params: { id: string } }>(
    '/bff/finance/workspace/receivables/:id',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã công nợ không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'PUT',
        `/api/v1/finance/workspace/receivables/${req.params.id}`,
        req.body,
      );
    },
  );

  // ── Static SPA assets (production build) ──
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const resolvedStaticDir = options.staticDir ?? path.resolve(currentDir, '..', 'dist');
  if (fs.existsSync(resolvedStaticDir)) {
    await app.register(fastifyStatic, {
      root: resolvedStaticDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/bff/') || req.url.startsWith('/api/')) {
        setNoStoreHeaders(reply);
        return reply.status(404).send({
          success: false,
          message: 'Endpoint không được hỗ trợ bởi BFF.',
        });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}
