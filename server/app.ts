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
  roles?: string[];
  accessibleBusinessUnits?: Array<{ id: string; code: string }>;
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

// Align education workspace calls with Desktop. Other roles retain their token's unit.
function educationUnit(user?: UpstreamUserDto) {
  if (!user?.roles?.includes('SuperAdmin')) return undefined;
  const unit = user.accessibleBusinessUnits?.find(b => b.code.toUpperCase() === 'CSCA');
  return unit && UUID_REGEX.test(unit.id) ? unit.id : undefined;
}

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
        'body.currentPassword',
        'body.newPassword',
        'body.refreshToken',
      ],
    },
    trustProxy: true,
  });

  await app.register(fastifyCookie);

  // Preserve raw multipart/form-data bytes (up to 16 MB) for transparent binary upload forwarding
  // (e.g. teacher transfer proof images/PDFs to Cloudinary via InternalManagement API).
  app.addContentTypeParser(
    /^multipart\/form-data/i,
    { bodyLimit: 16 * 1024 * 1024 },
    (_req, payload, done) => {
      const chunks: Buffer[] = [];
      let total = 0;
      let tooLarge = false;
      payload.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > 16 * 1024 * 1024) {
          tooLarge = true;
          return;
        }
        chunks.push(chunk);
      });
      payload.on('end', () => {
        if (tooLarge) {
          done(new Error('Tệp tải lên vượt quá giới hạn 15 MB.'));
          return;
        }
        done(null, Buffer.concat(chunks));
      });
      payload.on('error', (err) => done(err));
    },
  );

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

      if (res.status >= 500 || res.status === 408 || res.status === 429) {
        // A transient outage must not invalidate a rotating refresh cookie.
        throw Object.assign(new Error('Máy chủ chưa sẵn sàng. Vui lòng thử lại.'), { statusCode: 503 });
      }
      if (!res.ok) return null;
      const body = (await res.json()) as UpstreamLoginPayload;
      if (!body.success || !body.data?.accessToken || !body.data?.refreshToken) {
        return null;
      }
      return {
        accessToken: body.data.accessToken,
        refreshToken: body.data.refreshToken,
        expiresAt: body.data.expiresAt,
        educationUnitId: educationUnit(body.data.user),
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
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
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
      const unit = tokenStore.getEducationUnit(resolved.sid);
      if (unit && upstreamPath.startsWith('/api/v1/finance/workspace'))
        headers['X-Business-Unit-ID'] = unit;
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
        signal: AbortSignal.timeout(3800),
      });
      if (res.headers.has('X-Maintenance-Mode')) {
        return reply.header('X-Maintenance-Mode', '1').status(503).send({ success: false, status: 'maintenance' });
      }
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
        tokenStore.setAccessToken(sid, payload.data.accessToken, payload.data.expiresAt, educationUnit(payload.data.user));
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

      if (refreshRes.status >= 500 || refreshRes.status === 408 || refreshRes.status === 429) {
        return reply.status(503).send({ success: false, message: 'Máy chủ chưa sẵn sàng. Vui lòng thử lại.' });
      }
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
      tokenStore.setAccessToken(newSid, payload.data.accessToken, payload.data.expiresAt, educationUnit(payload.data.user));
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

  // Financial assumptions and reconciliation keys belong in POST bodies, never in URLs.
  app.post('/bff/dashboard/forecast', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/dashboard/forecast', req.body),
  );
  app.post('/bff/finance/workspace/cash-check', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/finance/workspace/cash-check', req.body),
  );
  app.get('/bff/finance/workspace/tuition-review', async (req, reply) =>
    proxyAuthorized(req, reply, 'GET', '/api/v1/finance/workspace/tuition-review'),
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

  // ── HR Employees, Departments & CSCA Class Staff allowlisted BFF routes ──
  app.get('/bff/employees', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'search',
      'departmentId',
      'status',
      'businessUnitId',
      'businessSegment',
      'segment',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/employees${qs}`);
  });

  app.get('/bff/employees/next-code', async (req, reply) =>
    proxyAuthorized(req, reply, 'GET', '/api/v1/employees/next-code'),
  );

  app.get<{ Params: { id: string } }>('/bff/employees/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã nhân sự không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'GET', `/api/v1/employees/${req.params.id}`);
  });

  app.get<{ Params: { id: string } }>(
    '/bff/employees/:id/payment-details',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã nhân sự không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'GET',
        `/api/v1/employees/${req.params.id}/payment-details`,
      );
    },
  );

  app.post('/bff/employees', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/employees', req.body),
  );

  app.put<{ Params: { id: string } }>('/bff/employees/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã nhân sự không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'PUT', `/api/v1/employees/${req.params.id}`, req.body);
  });

  app.delete<{ Params: { id: string } }>('/bff/employees/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã nhân sự không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'DELETE', `/api/v1/employees/${req.params.id}`);
  });

  app.get('/bff/departments', async (req, reply) =>
    proxyAuthorized(req, reply, 'GET', '/api/v1/departments'),
  );

  app.post('/bff/departments', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/departments', req.body),
  );

  app.post<{ Params: { id: string } }>('/bff/csca/classes/:id/staff', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã lớp học không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/csca/classes/${req.params.id}/staff`,
      req.body,
    );
  });

  app.put<{ Params: { id: string; staffId: string } }>(
    '/bff/csca/classes/:id/staff/:staffId',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id) || !UUID_REGEX.test(req.params.staffId)) {
        return reply.status(400).send({ success: false, message: 'Mã lớp hoặc phân công không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'PUT',
        `/api/v1/csca/classes/${req.params.id}/staff/${req.params.staffId}`,
        req.body,
      );
    },
  );

  app.delete<{ Params: { id: string; staffId: string } }>(
    '/bff/csca/classes/:id/staff/:staffId',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id) || !UUID_REGEX.test(req.params.staffId)) {
        return reply.status(400).send({ success: false, message: 'Mã lớp hoặc phân công không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'DELETE',
        `/api/v1/csca/classes/${req.params.id}/staff/${req.params.staffId}`,
      );
    },
  );

  // ── HR Payroll & Attendance allowlisted BFF routes ──
  app.get('/bff/payroll/periods', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'year',
      'status',
      'businessUnitId',
      'businessSegment',
      'segment',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/payroll/periods${qs}`);
  });

  app.post('/bff/payroll/periods', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/payroll/periods', req.body),
  );

  app.get<{ Params: { id: string } }>('/bff/payroll/periods/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã kỳ lương không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'GET', `/api/v1/payroll/periods/${req.params.id}`);
  });

  app.post<{ Params: { id: string } }>('/bff/payroll/periods/:id/calculate', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã kỳ lương không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/payroll/periods/${req.params.id}/calculate`,
    );
  });

  app.post<{ Params: { id: string } }>(
    '/bff/payroll/periods/:id/submit-review',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã kỳ lương không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/payroll/periods/${req.params.id}/submit-review`,
        req.body ?? {},
      );
    },
  );

  app.post<{ Params: { id: string } }>('/bff/payroll/periods/:id/approve', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã kỳ lương không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/payroll/periods/${req.params.id}/approve`,
      req.body ?? {},
    );
  });

  app.post<{ Params: { id: string } }>('/bff/payroll/periods/:id/mark-paid', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã kỳ lương không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/payroll/periods/${req.params.id}/mark-paid`,
      req.body ?? {},
    );
  });

  app.post<{ Params: { id: string } }>('/bff/payroll/periods/:id/publish', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã kỳ lương không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/payroll/periods/${req.params.id}/publish`,
      req.body ?? {},
    );
  });

  app.post<{ Params: { id: string } }>('/bff/payroll/periods/:id/cancel', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã kỳ lương không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/payroll/periods/${req.params.id}/cancel`,
      req.body ?? {},
    );
  });

  app.get<{ Params: { id: string } }>('/bff/payroll/periods/:id/work-entries', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã kỳ lương không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'GET',
      `/api/v1/payroll/periods/${req.params.id}/work-entries`,
    );
  });

  app.post<{ Params: { id: string } }>(
    '/bff/payroll/periods/:id/work-entries',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã kỳ lương không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/payroll/periods/${req.params.id}/work-entries`,
        req.body,
      );
    },
  );

  app.post<{ Params: { id: string } }>('/bff/payroll/work-entries/:id/void', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã đầu việc không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'POST', `/api/v1/payroll/work-entries/${req.params.id}/void`);
  });

  app.post<{ Params: { id: string } }>('/bff/payroll/periods/:id/adjustments', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã kỳ lương không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/payroll/periods/${req.params.id}/adjustments`,
      req.body,
    );
  });

  app.delete<{ Params: { id: string } }>('/bff/payroll/adjustments/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã điều chỉnh không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'DELETE', `/api/v1/payroll/adjustments/${req.params.id}`);
  });

  app.get('/bff/payroll/my-payslips', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['pageIndex', 'pageSize']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/payroll/my-payslips${qs}`);
  });

  app.get('/bff/attendance', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'fromDate',
      'toDate',
      'employeeId',
      'departmentId',
      'status',
      'businessUnitId',
      'segment',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/attendance${qs}`);
  });

  app.get('/bff/attendance/summary', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'fromDate',
      'toDate',
      'departmentId',
      'businessUnitId',
      'segment',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/attendance/summary${qs}`);
  });

  app.post('/bff/attendance', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/attendance', req.body),
  );

  // ── Auth Change Password & Forgot Password ──
  app.post('/bff/auth/change-password', async (req, reply) => {
    const correlationId = getCorrelationId(req);
    const resolved = await resolveAccessToken(req, reply, correlationId, false);
    if (!resolved) {
      return reply.status(401).send({
        success: false,
        message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      });
    }

    const execute = (accessToken: string) =>
      fetchImpl(`${config.apiInternalUrl}/api/v1/auth/change-password`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Correlation-Id': correlationId,
        },
        body: JSON.stringify(req.body ?? {}),
      });

    try {
      let activeSession = resolved;
      let upstreamRes = await execute(activeSession.accessToken);
      if (upstreamRes.status === 401) {
        const retried = await resolveAccessToken(req, reply, correlationId, true);
        if (!retried) {
          return reply.status(401).send({
            success: false,
            message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
          });
        }
        activeSession = retried;
        upstreamRes = await execute(activeSession.accessToken);
      }

      const text = await upstreamRes.text();
      let payload: Record<string, unknown> = {};
      try {
        payload = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        return reply.status(upstreamRes.status).send({
          success: upstreamRes.ok,
          message: text || `Lỗi máy chủ (${upstreamRes.status})`,
        });
      }

      if (!upstreamRes.ok) {
        return reply.status(upstreamRes.status).send(payload);
      }

      // If API returned a freshly rotated LoginResponse, update BFF session & biometric cookies
      // without ever exposing raw tokens to the browser.
      const dataObj =
        payload.data && typeof payload.data === 'object'
          ? (payload.data as {
              accessToken?: string;
              refreshToken?: string;
              expiresAt?: string;
            })
          : null;
      if (dataObj?.accessToken && dataObj?.refreshToken) {
        const expiresAt =
          typeof dataObj.expiresAt === 'string' && dataObj.expiresAt.trim()
            ? dataObj.expiresAt
            : new Date(Date.now() + 14 * 60_000).toISOString();
        tokenStore.setAccessToken(activeSession.sid, dataObj.accessToken, expiresAt, tokenStore.getEducationUnit(activeSession.sid));
        setSessionCookie(req, reply, config, activeSession.sid, dataObj.refreshToken);

        const existingBio = readBiometricCookie(req, config);
        if (existingBio && existingBio.sid === activeSession.sid) {
          setBiometricCookie(req, reply, config, {
            ...existingBio,
            refreshToken: dataObj.refreshToken,
          });
        }
      }

      const message =
        typeof payload.message === 'string' && payload.message.trim()
          ? payload.message
          : 'Đổi mật khẩu thành công. Phiên hiện tại đã được làm mới an toàn, các thiết bị khác đã bị đăng xuất.';

      return reply.status(200).send({
        success: true,
        data: 'ok',
        message,
      });
    } catch {
      return reply.status(502).send({
        success: false,
        message: 'Không thể kết nối tới InternalManagement API. Vui lòng kiểm tra mạng hoặc thử lại.',
      });
    }
  });

  app.post('/bff/auth/forgot-password', async (req, reply) => {
    const correlationId = getCorrelationId(req);
    try {
      const upstreamRes = await fetchImpl(`${config.apiInternalUrl}/api/v1/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Correlation-Id': correlationId,
        },
        body: JSON.stringify(req.body ?? {}),
      });
      const text = await upstreamRes.text();
      let payload: unknown;
      try {
        payload = text ? JSON.parse(text) : { success: upstreamRes.ok };
      } catch {
        payload = { success: upstreamRes.ok, message: text || 'Không thể gửi yêu cầu.' };
      }
      return reply.status(upstreamRes.status).send(payload);
    } catch {
      return reply.status(502).send({
        success: false,
        message: 'Không thể kết nối tới InternalManagement API.',
      });
    }
  });

  // ── Finance v2.7.2 / v2.7.3 Teacher Payout Proof, Retry LMS Sync & Full Payroll Edit ──
  app.post<{ Params: { id: string } }>(
    '/bff/finance/workspace/teacher-payments/:id/proof',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã phiếu chi không hợp lệ.' });
      }
      const contentType = req.headers['content-type'];
      if (typeof contentType !== 'string' || !/^multipart\/form-data/i.test(contentType)) {
        return reply.status(400).send({
          success: false,
          message: 'Yêu cầu tải chứng từ phải dùng multipart/form-data.',
        });
      }
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (rawBody.length === 0) {
        return reply.status(400).send({
          success: false,
          message: 'Hãy chọn ảnh hoặc PDF chứng từ chuyển khoản để tải lên.',
        });
      }

      const correlationId = getCorrelationId(req);
      const resolved = await resolveAccessToken(req, reply, correlationId, false);
      if (!resolved) {
        return reply.status(401).send({
          success: false,
          message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        });
      }

      const forward = async (accessToken: string) =>
        fetchImpl(
          `${config.apiInternalUrl}/api/v1/finance/workspace/teacher-payments/${req.params.id}/proof`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              ...(tokenStore.getEducationUnit(resolved.sid)
                ? { 'X-Business-Unit-ID': tokenStore.getEducationUnit(resolved.sid)! } : {}),
              'Content-Type': contentType,
              Accept: 'application/json',
              'X-Correlation-Id': correlationId,
            },
            body: new Uint8Array(rawBody),
          },
        );

      try {
        let upstreamRes = await forward(resolved.accessToken);
        if (upstreamRes.status === 401) {
          const retried = await resolveAccessToken(req, reply, correlationId, true);
          if (!retried) {
            return reply.status(401).send({
              success: false,
              message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
            });
          }
          upstreamRes = await forward(retried.accessToken);
        }

        const text = await upstreamRes.text();
        let payload: unknown;
        try {
          payload = text ? JSON.parse(text) : { success: upstreamRes.ok };
        } catch {
          payload = { success: upstreamRes.ok, message: text || `Lỗi máy chủ (${upstreamRes.status})` };
        }
        return reply.status(upstreamRes.status).send(payload);
      } catch {
        return reply.status(502).send({
          success: false,
          message: 'Không thể tải chứng từ lên InternalManagement API.',
        });
      }
    },
  );

  app.post<{ Params: { id: string } }>(
    '/bff/finance/workspace/teacher-payments/:id/retry-lms-sync',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã phiếu chi không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/finance/workspace/teacher-payments/${req.params.id}/retry-lms-sync`,
      );
    },
  );

  app.put<{ Params: { employeeId: string } }>(
    '/bff/finance/workspace/teacher-payroll/:employeeId',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.employeeId)) {
        return reply.status(400).send({ success: false, message: 'Mã giáo viên không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'PUT',
        `/api/v1/finance/workspace/teacher-payroll/${req.params.employeeId}`,
        req.body,
      );
    },
  );

  // ── Module 08: Interview, EdTech (Questions/Customers/Subscriptions), & Internal Data ──
  app.get('/bff/interview/customers', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'search',
      'status',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/interview/customers${qs}`);
  });

  app.post('/bff/interview/customers', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/interview/customers', req.body),
  );

  app.put<{ Params: { id: string } }>('/bff/interview/customers/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã khách Interview không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'PUT',
      `/api/v1/interview/customers/${req.params.id}`,
      req.body,
    );
  });

  app.delete<{ Params: { id: string } }>('/bff/interview/customers/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã khách Interview không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'DELETE', `/api/v1/interview/customers/${req.params.id}`);
  });

  app.get('/bff/interview/financial-summary', async (req, reply) =>
    proxyAuthorized(req, reply, 'GET', '/api/v1/interview/financial-summary'),
  );

  app.get('/bff/edtech/questions', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'search',
      'difficulty',
      'status',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/edtech/questions${qs}`);
  });

  app.post('/bff/edtech/questions', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/edtech/questions', req.body),
  );

  app.post<{ Params: { versionId: string } }>(
    '/bff/edtech/questions/versions/:versionId/publish',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.versionId)) {
        return reply.status(400).send({ success: false, message: 'Mã phiên bản câu hỏi không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/edtech/questions/versions/${req.params.versionId}/publish`,
        req.body ?? {},
      );
    },
  );

  app.get('/bff/edtech/customers', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'search',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/edtech/customers${qs}`);
  });

  app.get('/bff/edtech/subscriptions', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'status',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/edtech/subscriptions${qs}`);
  });

  const isAllowedInternalSegment = (segment: string) =>
    segment === 'cong-nghe-giao-duc' || segment === 'thoi-trang';

  app.get<{ Params: { segment: string } }>('/bff/noi-bo/:segment/khach-hang', async (req, reply) => {
    if (!isAllowedInternalSegment(req.params.segment)) {
      return reply.status(400).send({ success: false, message: 'Mảng dữ liệu nội bộ không hợp lệ.' });
    }
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'search',
      'source',
      'status',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(
      req,
      reply,
      'GET',
      `/api/v1/noi-bo/${req.params.segment}/khach-hang${qs}`,
    );
  });

  app.post<{ Params: { segment: string } }>('/bff/noi-bo/:segment/khach-hang', async (req, reply) => {
    if (!isAllowedInternalSegment(req.params.segment)) {
      return reply.status(400).send({ success: false, message: 'Mảng dữ liệu nội bộ không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/noi-bo/${req.params.segment}/khach-hang`,
      req.body,
    );
  });

  app.put<{ Params: { segment: string; id: string } }>(
    '/bff/noi-bo/:segment/khach-hang/:id',
    async (req, reply) => {
      if (!isAllowedInternalSegment(req.params.segment) || !UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Tham số khách hàng nội bộ không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'PUT',
        `/api/v1/noi-bo/${req.params.segment}/khach-hang/${req.params.id}`,
        req.body,
      );
    },
  );

  app.delete<{ Params: { segment: string; id: string } }>(
    '/bff/noi-bo/:segment/khach-hang/:id',
    async (req, reply) => {
      if (!isAllowedInternalSegment(req.params.segment) || !UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Tham số khách hàng nội bộ không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'DELETE',
        `/api/v1/noi-bo/${req.params.segment}/khach-hang/${req.params.id}`,
      );
    },
  );

  app.get<{ Params: { segment: string } }>('/bff/noi-bo/:segment/tai-lieu', async (req, reply) => {
    if (!isAllowedInternalSegment(req.params.segment)) {
      return reply.status(400).send({ success: false, message: 'Mảng dữ liệu nội bộ không hợp lệ.' });
    }
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'search',
      'resourceType',
      'status',
      'tag',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/noi-bo/${req.params.segment}/tai-lieu${qs}`);
  });

  app.post<{ Params: { segment: string } }>('/bff/noi-bo/:segment/tai-lieu', async (req, reply) => {
    if (!isAllowedInternalSegment(req.params.segment)) {
      return reply.status(400).send({ success: false, message: 'Mảng dữ liệu nội bộ không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/noi-bo/${req.params.segment}/tai-lieu`,
      req.body,
    );
  });

  app.put<{ Params: { segment: string; id: string } }>(
    '/bff/noi-bo/:segment/tai-lieu/:id',
    async (req, reply) => {
      if (!isAllowedInternalSegment(req.params.segment) || !UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Tham số tài liệu nội bộ không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'PUT',
        `/api/v1/noi-bo/${req.params.segment}/tai-lieu/${req.params.id}`,
        req.body,
      );
    },
  );

  app.delete<{ Params: { segment: string; id: string } }>(
    '/bff/noi-bo/:segment/tai-lieu/:id',
    async (req, reply) => {
      if (!isAllowedInternalSegment(req.params.segment) || !UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Tham số tài liệu nội bộ không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'DELETE',
        `/api/v1/noi-bo/${req.params.segment}/tai-lieu/${req.params.id}`,
      );
    },
  );

  // ── Module 09: LMS Integration & System Sync allowlisted BFF routes ──
  app.get('/bff/lms/overview', async (req, reply) =>
    proxyAuthorized(req, reply, 'GET', '/api/v1/lms-integration/overview'),
  );

  app.get('/bff/lms/course-mappings', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'search',
      'status',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/lms-integration/course-mappings${qs}`);
  });

  app.put<{ Params: { courseId: string } }>(
    '/bff/lms/course-mappings/:courseId',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.courseId)) {
        return reply.status(400).send({ success: false, message: 'Mã khóa học không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'PUT',
        `/api/v1/lms-integration/course-mappings/${req.params.courseId}`,
        req.body,
      );
    },
  );

  app.get('/bff/lms/outbox', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'status',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/lms-integration/outbox${qs}`);
  });

  app.post<{ Params: { outboxId: string } }>(
    '/bff/lms/outbox/:outboxId/retry',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.outboxId)) {
        return reply.status(400).send({ success: false, message: 'Mã bản ghi outbox không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/lms-integration/outbox/${req.params.outboxId}/retry`,
      );
    },
  );

  app.post('/bff/lms/outbox/dispatch', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['batchSize']);
    return proxyAuthorized(req, reply, 'POST', `/api/v1/lms-integration/outbox/dispatch${qs}`);
  });

  app.get('/bff/system/sync/runs', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'sourceSystem',
      'entityType',
      'status',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/system/sync/runs${qs}`);
  });

  app.get('/bff/system/sync/dead-letters', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'sourceSystem',
      'resolved',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/system/sync/dead-letters${qs}`);
  });

  app.post<{ Params: { id: string } }>(
    '/bff/system/sync/dead-letters/:id/retry',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã dead-letter không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/system/sync/dead-letters/${req.params.id}/retry`,
      );
    },
  );

  // ── Day 5–8 Parity: Notifications, CRM Leads, Employee Self-Service & Manager Quick Approvals ──

  app.get('/bff/notifications', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'unreadOnly',
      'category',
      'limit',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/notifications${qs}`);
  });

  app.post<{ Params: { id: string } }>('/bff/notifications/:id/read', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã thông báo không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'POST', `/api/v1/notifications/${req.params.id}/read`);
  });

  app.post('/bff/notifications/read-all', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/notifications/read-all'),
  );

  app.post('/bff/notifications/scan', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/notifications/scan'),
  );

  app.get('/bff/crm/leads', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'businessSegment',
      'stage',
      'source',
      'assignedEmployeeId',
      'followUpTodayOnly',
      'search',
      'pageIndex',
      'pageSize',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/crm/leads${qs}`);
  });

  app.get<{ Params: { id: string } }>('/bff/crm/leads/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã Lead không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'GET', `/api/v1/crm/leads/${req.params.id}`);
  });

  app.post('/bff/crm/leads', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/crm/leads', req.body),
  );

  app.put<{ Params: { id: string } }>('/bff/crm/leads/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã Lead không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'PUT', `/api/v1/crm/leads/${req.params.id}`, req.body);
  });

  app.patch<{ Params: { id: string } }>('/bff/crm/leads/:id/stage', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã Lead không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'PATCH',
      `/api/v1/crm/leads/${req.params.id}/stage`,
      req.body,
    );
  });

  app.delete<{ Params: { id: string } }>('/bff/crm/leads/:id', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã Lead không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'DELETE', `/api/v1/crm/leads/${req.params.id}`);
  });

  app.post<{ Params: { id: string } }>('/bff/crm/leads/:id/activities', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã Lead không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/crm/leads/${req.params.id}/activities`,
      req.body,
    );
  });

  app.get('/bff/crm/analytics', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['businessSegment', 'year']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/crm/analytics${qs}`);
  });

  app.get('/bff/me/profile', async (req, reply) =>
    proxyAuthorized(req, reply, 'GET', '/api/v1/me/profile'),
  );

  app.get('/bff/me/payslips', async (req, reply) =>
    proxyAuthorized(req, reply, 'GET', '/api/v1/me/payslips'),
  );

  app.get('/bff/me/attendance', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['from', 'to']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/me/attendance${qs}`);
  });

  app.get('/bff/me/leave-requests', async (req, reply) =>
    proxyAuthorized(req, reply, 'GET', '/api/v1/me/leave-requests'),
  );

  app.post('/bff/me/leave-requests', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/me/leave-requests', req.body),
  );

  app.get('/bff/me/overtime-requests', async (req, reply) =>
    proxyAuthorized(req, reply, 'GET', '/api/v1/me/overtime-requests'),
  );

  app.post('/bff/me/overtime-requests', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/me/overtime-requests', req.body),
  );

  app.put('/bff/me/bank-details', async (req, reply) =>
    proxyAuthorized(req, reply, 'PUT', '/api/v1/me/bank-details', req.body),
  );

  app.get('/bff/hr/leave-requests', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['status', 'employeeId']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/hr/leave-requests${qs}`);
  });

  app.post<{ Params: { id: string } }>('/bff/hr/leave-requests/:id/approve', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã đơn nghỉ phép không hợp lệ.' });
    }
    return proxyAuthorized(req, reply, 'POST', `/api/v1/hr/leave-requests/${req.params.id}/approve`);
  });

  app.post<{ Params: { id: string } }>('/bff/hr/leave-requests/:id/reject', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã đơn nghỉ phép không hợp lệ.' });
    }
    return proxyAuthorized(
      req,
      reply,
      'POST',
      `/api/v1/hr/leave-requests/${req.params.id}/reject`,
      req.body ?? {},
    );
  });

  app.get('/bff/hr/overtime-requests', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['status', 'employeeId']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/hr/overtime-requests${qs}`);
  });

  app.post<{ Params: { id: string } }>(
    '/bff/hr/overtime-requests/:id/approve',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã đơn tăng ca không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/hr/overtime-requests/${req.params.id}/approve`,
      );
    },
  );

  app.post<{ Params: { id: string } }>(
    '/bff/hr/overtime-requests/:id/reject',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã đơn tăng ca không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/hr/overtime-requests/${req.params.id}/reject`,
        req.body ?? {},
      );
    },
  );

  // ── PWA Upgrade: CSCA Break-Even, Attendance Report, Classrooms, Moly VIP, SePay Bank Recon & P&L ──
  app.get<{ Params: { id: string } }>('/bff/csca/classes/:id/break-even', async (req, reply) => {
    if (!UUID_REGEX.test(req.params.id)) {
      return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
    }
    const qs = buildQueryString(req.query as Record<string, unknown>, ['from', 'to']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/csca/classes/${req.params.id}/break-even${qs}`);
  });

  app.get<{ Params: { id: string } }>(
    '/bff/csca/classes/:id/attendance-report',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã lớp không hợp lệ.' });
      }
      const qs = buildQueryString(req.query as Record<string, unknown>, ['fromDate', 'toDate']);
      return proxyAuthorized(
        req,
        reply,
        'GET',
        `/api/v1/csca/classes/${req.params.id}/attendance-report${qs}`,
      );
    },
  );

  app.get('/bff/csca/classrooms', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['includeInactive']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/csca/classrooms${qs}`);
  });

  app.get('/bff/csca/moly-vip/live-students', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'search',
      'batch',
      'classId',
      'subjectCode',
      'syncStatus',
      'classType',
      'paymentFilter',
      'classLifecycle',
      'includeTrial',
      'includeEndedClasses',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/csca/moly-vip/live-students${qs}`);
  });

  app.post('/bff/csca/moly-vip/grant', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/csca/moly-vip/grant', req.body),
  );

  app.post('/bff/csca/moly-vip/revoke', async (req, reply) =>
    proxyAuthorized(req, reply, 'POST', '/api/v1/csca/moly-vip/revoke', req.body),
  );

  app.get('/bff/bank-reconciliation', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['limit']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/bank-reconciliation${qs}`);
  });

  app.post<{ Params: { id: string } }>(
    '/bff/bank-reconciliation/:id/apply-match',
    async (req, reply) => {
      if (!UUID_REGEX.test(req.params.id)) {
        return reply.status(400).send({ success: false, message: 'Mã giao dịch ngân hàng không hợp lệ.' });
      }
      return proxyAuthorized(
        req,
        reply,
        'POST',
        `/api/v1/bank-reconciliation/${req.params.id}/apply-match`,
        req.body,
      );
    },
  );

  app.get('/bff/finance/pnl-statement', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, ['year', 'month']);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/finance/pnl-statement${qs}`);
  });

  app.get('/bff/finance/workspace/sepay-outgoing-match', async (req, reply) => {
    const qs = buildQueryString(req.query as Record<string, unknown>, [
      'trackingCode',
      'expectedAmount',
    ]);
    return proxyAuthorized(req, reply, 'GET', `/api/v1/finance/workspace/sepay-outgoing-match${qs}`);
  });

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
