import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildServer, type FetchLike } from './app.js';
import { loadConfig } from './config.js';
import { toBase64Url } from './webauthn.js';

function extractCookieMap(setCookieHeader: string | string[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  for (const item of list) {
    const pair = item.split(';')[0] ?? '';
    const eq = pair.indexOf('=');
    if (eq > 0) {
      map.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }
  return map;
}

function serializeCookieJar(jar: Map<string, string>): string {
  return [...jar.entries()]
    .filter(([, v]) => v !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function mergeCookies(jar: Map<string, string>, setCookieHeader: string | string[] | undefined): void {
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  for (const item of list) {
    const pair = item.split(';')[0] ?? '';
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const val = pair.slice(eq + 1).trim();
    if (!val || /Max-Age=0/i.test(item)) {
      jar.delete(name);
    } else {
      jar.set(name, val);
    }
  }
}

function buildAuthData(rpId: string, flags: number, signCount: number): Buffer {
  const rpIdHash = crypto.createHash('sha256').update(rpId).digest();
  const buf = Buffer.alloc(37);
  rpIdHash.copy(buf, 0);
  buf.writeUInt8(flags, 32);
  buf.writeUInt32BE(signCount, 33);
  return buf;
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Fastify BFF security, auth session, and CSCA proxy', () => {
  const apps: Array<Awaited<ReturnType<typeof buildServer>>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()?.close();
    }
  });

  it('stores tokens in encrypted HttpOnly cookie, hides tokens from browser, and enforces CSRF Origin', async () => {
    const fetchMock = vi.fn<FetchLike>(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'jwt-access-secret',
            refreshToken: 'jwt-refresh-secret',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u1', username: 'admin', fullName: 'Admin', permissions: [] },
          },
        });
      }
      if (url.includes('/api/v1/csca/classes/')) {
        const auth = (init?.headers as Record<string, string>)?.Authorization;
        expect(auth).toBe('Bearer jwt-access-secret');
        const sent = JSON.parse(String(init?.body));
        return makeJsonResponse({
          success: true,
          data: { id: 'st-new', studentCode: 'CSCA-099', ...sent },
        });
      }
      return makeJsonResponse({ success: false }, 404);
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    // 1. CSRF rejection on untrusted origin
    const csrfBlocked = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin: 'https://evil.example' },
      payload: { username: 'admin', password: 'secret' },
    });
    expect(csrfBlocked.statusCode).toBe(403);

    // 2. Valid login sets HttpOnly cookie and strips tokens from JSON body
    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin: 'http://localhost:5173' },
      payload: { username: 'admin', password: 'secret' },
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.headers['cache-control']).toContain('no-store');
    const loginJson = loginRes.json();
    expect(loginJson.data.user.username).toBe('admin');
    expect(loginJson.data.accessToken).toBeUndefined();
    expect(loginJson.data.refreshToken).toBeUndefined();

    const setCookie = loginRes.headers['set-cookie'];
    const rawCookie = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    expect(rawCookie).toContain('HttpOnly');
    expect(rawCookie).not.toContain('jwt-refresh-secret');
    const cookieHeader = rawCookie!.split(';')[0]!;

    // 3. Forward enroll student request to upstream API with Bearer token
    const classId = '11111111-1111-1111-1111-111111111111';
    const enrollRes = await app.inject({
      method: 'POST',
      url: `/bff/csca/classes/${classId}/students`,
      headers: { origin: 'http://localhost:5173', cookie: cookieHeader },
      payload: {
        studentName: 'Nguyễn Minh Anh',
        paidAmount: 1_000_000,
        discountAmount: 200_000,
        paymentStatus: 1,
      },
    });
    expect(enrollRes.statusCode).toBe(200);
    expect(enrollRes.json().data.studentCode).toBe('CSCA-099');
  });

  it('preserves the session on a temporary upstream refresh failure and forwards maintenance', async () => {
    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const fetchImpl = vi.fn<FetchLike>(async (input) => {
      if (String(input).endsWith('/health/ready')) {
        return new Response(null, { status: 503, headers: { 'X-Maintenance-Mode': '1' } });
      }
      if (String(input).endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({ success: true, data: {
          accessToken: 'expired', refreshToken: 'test', expiresAt: new Date(0).toISOString(),
          user: { id: 'u1', username: 'test', permissions: [] },
        } });
      }
      return makeJsonResponse({ success: false }, 502);
    });
    const app = await buildServer({ config, fetchImpl });
    apps.push(app);
    const headers = { origin: 'http://localhost:5173' };
    const health = await app.inject({ method: 'GET', url: '/bff/health/upstream', headers });
    expect(health.headers['x-maintenance-mode']).toBe('1');
    const login = await app.inject({ method: 'POST', url: '/bff/auth/login', headers,
      payload: { username: 'test', password: 'test' } });
    const cookie = String(login.headers['set-cookie']).split(';')[0]!;
    const me = await app.inject({ method: 'GET', url: '/bff/auth/me', headers: { ...headers, cookie } });
    expect(me.statusCode).toBe(503);
    expect(me.headers['set-cookie']).toBeUndefined();
  });

  it('deduplicates concurrent refresh-token rotations across multiple parallel requests', async () => {
    let refreshCalls = 0;
    const fetchMock = vi.fn<FetchLike>(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'expired-token',
            refreshToken: 'rt-1',
            expiresAt: new Date(Date.now() - 5_000).toISOString(),
            user: { id: 'u1', username: 'admin', fullName: 'Admin', permissions: [] },
          },
        });
      }
      if (url.endsWith('/api/v1/auth/refresh-token')) {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 25));
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'fresh-token',
            refreshToken: 'rt-2',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u1', username: 'admin', fullName: 'Admin', permissions: [] },
          },
        });
      }
      if (url.endsWith('/api/v1/csca/students')) {
        const auth = (init?.headers as Record<string, string>)?.Authorization;
        expect(auth).toBe('Bearer fresh-token');
        return makeJsonResponse({ success: true, data: [] });
      }
      return makeJsonResponse({ success: false }, 404);
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin: 'http://localhost:5173' },
      payload: { username: 'admin', password: 'secret' },
    });
    const rawCookie = String(loginRes.headers['set-cookie']).split(';')[0]!;

    const [r1, r2] = await Promise.all([
      app.inject({ method: 'GET', url: '/bff/csca/students', headers: { cookie: rawCookie } }),
      app.inject({ method: 'GET', url: '/bff/csca/students', headers: { cookie: rawCookie } }),
    ]);

    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
    expect(refreshCalls).toBe(1);
  });

  it('registers, locks, verifies ES256 WebAuthn biometric login with token rotation, and blocks replay/tampering', async () => {
    let activeRefreshToken = 'rt-bio-1';
    const userObj = { id: 'u-bio', username: 'admin', fullName: 'Lê Đức Anh', permissions: [] };

    const fetchMock = vi.fn<FetchLike>(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'at-1',
            refreshToken: activeRefreshToken,
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: userObj,
          },
        });
      }
      if (url.endsWith('/api/v1/auth/me')) {
        return makeJsonResponse({ success: true, data: userObj });
      }
      if (url.endsWith('/api/v1/auth/refresh-token')) {
        const body = JSON.parse(String(init?.body)) as { refreshToken: string };
        if (body.refreshToken !== activeRefreshToken) {
          return makeJsonResponse({ success: false, message: 'Reused refresh token' }, 400);
        }
        activeRefreshToken = 'rt-bio-2';
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'at-2',
            refreshToken: activeRefreshToken,
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: userObj,
          },
        });
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        return makeJsonResponse({ success: true, data: 'ok' });
      }
      return makeJsonResponse({ success: false }, 404);
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    const jar = new Map<string, string>();
    const origin = 'http://localhost:5173';

    // 1. Password login
    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin },
      payload: { username: 'admin', password: 'secret' },
    });
    expect(loginRes.statusCode).toBe(200);
    mergeCookies(jar, loginRes.headers['set-cookie']);

    // 2. Get biometric registration options
    const regOptRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/biometric/register/options',
      headers: { origin, cookie: serializeCookieJar(jar) },
    });
    expect(regOptRes.statusCode).toBe(200);
    const regOpts = regOptRes.json().data;
    expect(regOpts.rp.id).toBe('localhost');

    // Generate real ECDSA P-256 keypair simulating Face ID / Touch ID Secure Enclave
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const spkiDer = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
    const credId = toBase64Url(crypto.randomBytes(24));

    const regClientData = toBase64Url(
      Buffer.from(
        JSON.stringify({
          type: 'webauthn.create',
          challenge: regOpts.challenge,
          origin,
        }),
      ),
    );
    // UP (0x01) | UV (0x04) = 0x05
    const regAuthData = toBase64Url(buildAuthData('localhost', 0x05, 1));

    const regVerifyRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/biometric/register/verify',
      headers: { origin, cookie: serializeCookieJar(jar) },
      payload: {
        challenge: regOpts.challenge,
        credentialId: credId,
        clientDataJSON: regClientData,
        authenticatorData: regAuthData,
        publicKeySpki: toBase64Url(spkiDer),
        publicKeyAlgorithm: -7,
      },
    });
    expect(regVerifyRes.statusCode).toBe(200);
    mergeCookies(jar, regVerifyRes.headers['set-cookie']);
    expect(jar.has('moly_pwa_bio')).toBe(true);

    // 3. Lock session -> active session cleared, biometric preserved
    const lockRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/lock',
      headers: { origin, cookie: serializeCookieJar(jar) },
    });
    expect(lockRes.statusCode).toBe(200);
    mergeCookies(jar, lockRes.headers['set-cookie']);
    expect(jar.has('moly_pwa_session')).toBe(false);
    expect(jar.has('moly_pwa_bio')).toBe(true);

    const statusRes = await app.inject({
      method: 'GET',
      url: '/bff/auth/biometric/status',
      headers: { cookie: serializeCookieJar(jar) },
    });
    expect(statusRes.json().data.enrolled).toBe(true);
    expect(statusRes.json().data.refreshToken).toBeUndefined();

    // 4. Biometric login options + genuine P-256 signature verification
    const loginOptRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/biometric/login/options',
      headers: { origin, cookie: serializeCookieJar(jar) },
    });
    expect(loginOptRes.statusCode).toBe(200);
    const loginOpts = loginOptRes.json().data;

    const assertionClientDataBuf = Buffer.from(
      JSON.stringify({
        type: 'webauthn.get',
        challenge: loginOpts.challenge,
        origin,
      }),
    );
    const assertionAuthDataBuf = buildAuthData('localhost', 0x05, 2);
    const clientDataHash = crypto.createHash('sha256').update(assertionClientDataBuf).digest();
    const signatureBuf = crypto.sign(
      'sha256',
      Buffer.concat([assertionAuthDataBuf, clientDataHash]),
      privateKey,
    );

    const bioVerifyRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/biometric/login/verify',
      headers: { origin, cookie: serializeCookieJar(jar) },
      payload: {
        challenge: loginOpts.challenge,
        credentialId: credId,
        clientDataJSON: toBase64Url(assertionClientDataBuf),
        authenticatorData: toBase64Url(assertionAuthDataBuf),
        signature: toBase64Url(signatureBuf),
      },
    });
    expect(bioVerifyRes.statusCode).toBe(200);
    expect(bioVerifyRes.json().data.user.username).toBe('admin');
    mergeCookies(jar, bioVerifyRes.headers['set-cookie']);
    expect(jar.has('moly_pwa_session')).toBe(true);
    expect(extractCookieMap(bioVerifyRes.headers['set-cookie']).has('moly_pwa_bio')).toBe(true);

    // 5. Replaying the same challenge MUST fail (single-use)
    const replayRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/biometric/login/verify',
      headers: { origin, cookie: serializeCookieJar(jar) },
      payload: {
        challenge: loginOpts.challenge,
        credentialId: credId,
        clientDataJSON: toBase64Url(assertionClientDataBuf),
        authenticatorData: toBase64Url(assertionAuthDataBuf),
        signature: toBase64Url(signatureBuf),
      },
    });
    expect(replayRes.statusCode).toBe(400);

    // 6. Full logout revokes and clears BOTH session and biometric cookies
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/logout',
      headers: { origin, cookie: serializeCookieJar(jar) },
    });
    expect(logoutRes.statusCode).toBe(200);
    mergeCookies(jar, logoutRes.headers['set-cookie']);
    expect(jar.has('moly_pwa_session')).toBe(false);
    expect(jar.has('moly_pwa_bio')).toBe(false);
  });

  it('forwards Finance Workspace receivable, receipt, refund, and update calls with UUID validation', async () => {
    const receivableId = '22222222-2222-2222-2222-222222222222';
    const fetchMock = vi.fn<FetchLike>(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'at-fin',
            refreshToken: 'rt-fin',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u1', username: 'finance', fullName: 'Finance', permissions: [], roles: ['SuperAdmin'],
              accessibleBusinessUnits: [{ id: receivableId, code: 'CSCA' }] },
          },
        });
      }
      if (url.endsWith('/api/v1/dashboard/forecast')) {
        expect(init?.method).toBe('POST');
        expect(new Headers(init?.headers).has('X-Business-Unit-ID')).toBe(false);
        expect(JSON.parse(String(init?.body))).toEqual({ scope: 'company', threshold: 4000000 });
        return makeJsonResponse({ success: true, data: { scope: 'company' } });
      }
      if (url.endsWith('/api/v1/finance/workspace/cash-check')) {
        expect(new Headers(init?.headers).get('X-Business-Unit-ID')).toBe(receivableId);
        expect(JSON.parse(String(init?.body)).key).toBe('rcpt-test-key');
        return makeJsonResponse({ success: true, data: { recorded: true } });
      }
      if (url.endsWith('/api/v1/finance/workspace/receivables')) {
        return makeJsonResponse({ success: true, data: [{ id: receivableId, paidAmount: 1_000_000 }] });
      }
      if (url.endsWith(`/api/v1/finance/workspace/receivables/${receivableId}/receipts`)) {
        const body = JSON.parse(String(init?.body));
        expect(body.idempotencyKey).toBe('rcpt-test-key');
        return makeJsonResponse({ success: true, data: { id: receivableId, paidAmount: 2_000_000 } });
      }
      if (url.endsWith(`/api/v1/finance/workspace/receivables/${receivableId}`)) {
        const body = JSON.parse(String(init?.body));
        expect(body.cancelled).toBe(true);
        return makeJsonResponse({ success: true, data: { id: receivableId, status: 'Cancelled' } });
      }
      return makeJsonResponse({ success: false }, 404);
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    const origin = 'http://localhost:5173';
    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin },
      payload: { username: 'finance', password: 'secret' },
    });
    const cookie = String(loginRes.headers['set-cookie']).split(';')[0]!;

    const forecast = await app.inject({ method: 'POST', url: '/bff/dashboard/forecast',
      headers: { origin, cookie }, payload: { scope: 'company', threshold: 4000000 } });
    expect(forecast.json().data.scope).toBe('company');
    expect(forecast.headers['cache-control']).toContain('no-store');
    const check = await app.inject({ method: 'POST', url: '/bff/finance/workspace/cash-check',
      headers: { origin, cookie }, payload: { kind: 'receipt', key: 'rcpt-test-key' } });
    expect(check.json().data.recorded).toBe(true);

    // Invalid UUID rejected at BFF boundary
    const badUuid = await app.inject({
      method: 'POST',
      url: '/bff/finance/workspace/receivables/not-a-uuid/receipts',
      headers: { origin, cookie },
      payload: { amount: 500_000, idempotencyKey: 'rcpt-1' },
    });
    expect(badUuid.statusCode).toBe(400);

    // Valid receipt forward
    const rcptRes = await app.inject({
      method: 'POST',
      url: `/bff/finance/workspace/receivables/${receivableId}/receipts`,
      headers: { origin, cookie },
      payload: { amount: 1_000_000, idempotencyKey: 'rcpt-test-key' },
    });
    expect(rcptRes.statusCode).toBe(200);
    expect(rcptRes.json().data.paidAmount).toBe(2_000_000);

    // Valid cancel forward
    const cancelRes = await app.inject({
      method: 'PUT',
      url: `/bff/finance/workspace/receivables/${receivableId}`,
      headers: { origin, cookie },
      payload: { dueDate: null, cancelled: true },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().data.status).toBe('Cancelled');
  });

  it('forwards CSCA lesson session cancel and attendance upsert with strict UUID checks', async () => {
    const classId = '11111111-1111-1111-1111-111111111111';
    const sessionId = '33333333-3333-3333-3333-333333333333';
    const fetchMock = vi.fn<FetchLike>(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'at-cls',
            refreshToken: 'rt-cls',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u1', username: 'staff', fullName: 'Staff', permissions: [] },
          },
        });
      }
      if (url.endsWith(`/api/v1/csca/classes/${classId}/sessions/${sessionId}/attendance`)) {
        const body = JSON.parse(String(init?.body));
        expect(body.status).toBe('Present');
        return makeJsonResponse({ success: true, data: { ...body, lessonSessionId: sessionId } });
      }
      if (url.endsWith(`/api/v1/csca/classes/${classId}/sessions/${sessionId}/cancel`)) {
        const body = JSON.parse(String(init?.body));
        expect(body.reason).toBe('Nghỉ lễ');
        return makeJsonResponse({ success: true, data: { id: sessionId, status: 'Cancelled' } });
      }
      return makeJsonResponse({ success: false }, 404);
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    const origin = 'http://localhost:5173';
    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin },
      payload: { username: 'staff', password: 'secret' },
    });
    const cookie = String(loginRes.headers['set-cookie']).split(';')[0]!;

    const badSession = await app.inject({
      method: 'PUT',
      url: `/bff/csca/classes/${classId}/sessions/bad-id/attendance`,
      headers: { origin, cookie },
      payload: { studentId: 'st-1', status: 'Present' },
    });
    expect(badSession.statusCode).toBe(400);

    const attRes = await app.inject({
      method: 'PUT',
      url: `/bff/csca/classes/${classId}/sessions/${sessionId}/attendance`,
      headers: { origin, cookie },
      payload: { studentId: 'st-1', status: 'Present' },
    });
    expect(attRes.statusCode).toBe(200);
    expect(attRes.json().data.status).toBe('Present');

    const cancelRes = await app.inject({
      method: 'POST',
      url: `/bff/csca/classes/${classId}/sessions/${sessionId}/cancel`,
      headers: { origin, cookie },
      payload: { reason: 'Nghỉ lễ', shiftCurriculum: true, extendCourse: true },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().data.status).toBe('Cancelled');
  });

  it('forwards Finance overview, ledger transaction creation, and teacher payments', async () => {
    const fetchMock = vi.fn<FetchLike>(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'at-f2',
            refreshToken: 'rt-f2',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u1', username: 'director', fullName: 'Director', permissions: [] },
          },
        });
      }
      if (url.includes('/api/v1/finance/overview')) {
        return makeJsonResponse({ success: true, data: { areas: [], hasUnclassifiedTransactions: false } });
      }
      if (url.endsWith('/api/v1/finance/transactions') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        expect(body.transactionType).toBe('Expense');
        return makeJsonResponse({ success: true, data: { id: 'tx-1', amount: body.amount } });
      }
      if (url.endsWith('/api/v1/finance/workspace/teacher-payments')) {
        const body = JSON.parse(String(init?.body));
        expect(body.idempotencyKey).toBe('tpay-123');
        return makeJsonResponse({ success: true, data: { employeeId: body.employeeId, unpaidEarned: 0 } });
      }
      return makeJsonResponse({ success: false }, 404);
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    const origin = 'http://localhost:5173';
    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin },
      payload: { username: 'director', password: 'secret' },
    });
    const cookie = String(loginRes.headers['set-cookie']).split(';')[0]!;

    const ovRes = await app.inject({
      method: 'GET',
      url: '/bff/finance/overview?from=2026-11-01T00:00:00Z',
      headers: { cookie },
    });
    expect(ovRes.statusCode).toBe(200);

    const txRes = await app.inject({
      method: 'POST',
      url: '/bff/finance/transactions',
      headers: { origin, cookie },
      payload: { transactionType: 'Expense', amount: 500_000, description: 'Chi văn phòng phẩm' },
    });
    expect(txRes.statusCode).toBe(200);
    expect(txRes.json().data.amount).toBe(500_000);

    const payRes = await app.inject({
      method: 'POST',
      url: '/bff/finance/workspace/teacher-payments',
      headers: { origin, cookie },
      payload: { employeeId: 'emp-1', amount: 2_000_000, idempotencyKey: 'tpay-123' },
    });
    expect(payRes.statusCode).toBe(200);
    expect(payRes.json().data.unpaidEarned).toBe(0);
  });

  it('proxies HR employees and CSCA class staff assignment routes with UUID validation', async () => {
    const classId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const staffId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const empId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'jwt-hr',
            refreshToken: 'rt-hr',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u-hr', username: 'hr', fullName: 'HR Manager' },
          },
        });
      }
      if (url.includes('/api/v1/employees?status=WORKING')) {
        return makeJsonResponse({ success: true, data: { items: [{ id: empId, fullName: 'Cô Lan' }], totalCount: 1 } });
      }
      if (url.endsWith(`/api/v1/csca/classes/${classId}/staff`) && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        expect(body.employeeId).toBe(empId);
        return makeJsonResponse({
          success: true,
          data: { id: staffId, classId, employeeId: empId, employeeName: 'Cô Lan', roleInClass: 'Teacher', compensationRate: 300_000 },
        });
      }
      if (url.endsWith(`/api/v1/csca/classes/${classId}/staff/${staffId}`) && init?.method === 'DELETE') {
        return makeJsonResponse({ success: true, data: true });
      }
      return makeJsonResponse({ success: false }, 404);
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    const origin = 'http://localhost:5173';
    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin },
      payload: { username: 'hr', password: 'secret' },
    });
    const cookie = String(loginRes.headers['set-cookie']).split(';')[0]!;

    const badStaff = await app.inject({
      method: 'DELETE',
      url: `/bff/csca/classes/${classId}/staff/not-a-uuid`,
      headers: { origin, cookie },
    });
    expect(badStaff.statusCode).toBe(400);

    const listRes = await app.inject({
      method: 'GET',
      url: '/bff/employees?status=WORKING&pageSize=200',
      headers: { cookie },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().data.items[0].fullName).toBe('Cô Lan');

    const assignRes = await app.inject({
      method: 'POST',
      url: `/bff/csca/classes/${classId}/staff`,
      headers: { origin, cookie },
      payload: { employeeId: empId, roleInClass: 'Teacher', compensationRate: 300_000 },
    });
    expect(assignRes.statusCode).toBe(200);
    expect(assignRes.json().data.id).toBe(staffId);

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/bff/csca/classes/${classId}/staff/${staffId}`,
      headers: { origin, cookie },
    });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json().data).toBe(true);
  });

  it('proxies HR payroll periods, approve, personal payslips, and attendance summary with UUID validation', async () => {
    const periodId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'jwt-pay',
            refreshToken: 'rt-pay',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u-pay', username: 'payroll', fullName: 'Payroll Admin' },
          },
        });
      }
      if (url.includes('/api/v1/payroll/periods?pageIndex=1')) {
        return makeJsonResponse({ success: true, data: { items: [{ id: periodId, name: 'T12/2026' }], totalCount: 1 } });
      }
      if (url.endsWith(`/api/v1/payroll/periods/${periodId}/approve`) && init?.method === 'POST') {
        return makeJsonResponse({ success: true, data: { id: periodId, status: 3 } });
      }
      if (url.includes('/api/v1/payroll/my-payslips')) {
        return makeJsonResponse({ success: true, data: { items: [{ id: 'ps-1', netSalary: 9_000_000 }], totalCount: 1 } });
      }
      if (url.includes('/api/v1/attendance/summary')) {
        return makeJsonResponse({ success: true, data: { presentCount: 18, lateCount: 1, absentCount: 0, leaveCount: 1, totalWorkHours: 144 } });
      }
      return makeJsonResponse({ success: false }, 404);
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    const origin = 'http://localhost:5173';
    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin },
      payload: { username: 'payroll', password: 'secret' },
    });
    const cookie = String(loginRes.headers['set-cookie']).split(';')[0]!;

    const badPeriod = await app.inject({
      method: 'POST',
      url: '/bff/payroll/periods/not-a-uuid/approve',
      headers: { origin, cookie },
      payload: { comments: 'ok' },
    });
    expect(badPeriod.statusCode).toBe(400);

    const periodsRes = await app.inject({
      method: 'GET',
      url: '/bff/payroll/periods?pageIndex=1&pageSize=50',
      headers: { cookie },
    });
    expect(periodsRes.statusCode).toBe(200);
    expect(periodsRes.json().data.items[0].id).toBe(periodId);

    const approveRes = await app.inject({
      method: 'POST',
      url: `/bff/payroll/periods/${periodId}/approve`,
      headers: { origin, cookie },
      payload: { comments: 'Đã đối chiếu' },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().data.status).toBe(3);

    const myRes = await app.inject({
      method: 'GET',
      url: '/bff/payroll/my-payslips?pageIndex=1&pageSize=20',
      headers: { cookie },
    });
    expect(myRes.statusCode).toBe(200);
    expect(myRes.json().data.items[0].netSalary).toBe(9_000_000);

    const attRes = await app.inject({
      method: 'GET',
      url: '/bff/attendance/summary?fromDate=2026-12-01&toDate=2026-12-31',
      headers: { cookie },
    });
    expect(attRes.statusCode).toBe(200);
    expect(attRes.json().data.presentCount).toBe(18);
  });

  it('enforces segment allowlist and UUID validation on internal data, LMS sync, and change-password routes', async () => {
    const outboxId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'jwt-ops',
            refreshToken: 'rt-ops',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u-ops', username: 'ops', fullName: 'Ops Admin' },
          },
        });
      }
      if (url.includes('/api/v1/noi-bo/cong-nghe-giao-duc/khach-hang')) {
        return makeJsonResponse({ success: true, data: { items: [{ id: 'ic-1', code: 'KH-01', name: 'Trường A' }], totalCount: 1 } });
      }
      if (url.endsWith(`/api/v1/lms-integration/outbox/${outboxId}/retry`) && init?.method === 'POST') {
        return makeJsonResponse({ success: true, data: { id: outboxId, status: 'Pending' } });
      }
      if (url.endsWith('/api/v1/auth/change-password') && init?.method === 'POST') {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'jwt-ops-rotated',
            refreshToken: 'rt-ops-rotated',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u-ops', username: 'ops', fullName: 'Ops Admin' },
          },
          message: 'Đổi mật khẩu thành công.',
        });
      }
      return makeJsonResponse({ success: false }, 404);
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    const origin = 'http://localhost:5173';
    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin },
      payload: { username: 'ops', password: 'secret' },
    });
    const cookie = String(loginRes.headers['set-cookie']).split(';')[0]!;

    // Invalid segment rejected at BFF boundary
    const badSeg = await app.inject({
      method: 'GET',
      url: '/bff/noi-bo/invalid-segment/khach-hang',
      headers: { cookie },
    });
    expect(badSeg.statusCode).toBe(400);

    // Valid segment allowed
    const okSeg = await app.inject({
      method: 'GET',
      url: '/bff/noi-bo/cong-nghe-giao-duc/khach-hang?pageSize=20',
      headers: { cookie },
    });
    expect(okSeg.statusCode).toBe(200);
    expect(okSeg.json().data.items[0].code).toBe('KH-01');

    // Invalid outbox UUID rejected
    const badOutbox = await app.inject({
      method: 'POST',
      url: '/bff/lms/outbox/not-a-uuid/retry',
      headers: { origin, cookie },
    });
    expect(badOutbox.statusCode).toBe(400);

    // Valid outbox retry forwarded
    const okOutbox = await app.inject({
      method: 'POST',
      url: `/bff/lms/outbox/${outboxId}/retry`,
      headers: { origin, cookie },
    });
    expect(okOutbox.statusCode).toBe(200);
    expect(okOutbox.json().data.status).toBe('Pending');

    // Change password forwarded, rotates BFF cookie, and never exposes raw tokens to browser
    const pwRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/change-password',
      headers: { origin, cookie },
      payload: { currentPassword: 'old', newPassword: 'NewPassword@2026' },
    });
    expect(pwRes.statusCode).toBe(200);
    const pwJson = pwRes.json();
    expect(pwJson.success).toBe(true);
    expect(pwJson.data).toBe('ok');
    expect(JSON.stringify(pwJson)).not.toContain('jwt-ops-rotated');
    expect(JSON.stringify(pwJson)).not.toContain('rt-ops-rotated');
    expect(pwRes.headers['set-cookie']).toBeDefined();
  });

  it('forwards raw multipart proof upload, teacher payroll edit, class update, and public forgot-password safely', async () => {
    const paymentId = '11111111-2222-3333-4444-555555555555';
    const employeeId = '66666666-7777-8888-9999-aaaaaaaaaaaa';
    const classId = 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff';
    let receivedMultipartBody: Uint8Array | null = null;
    let receivedMultipartContentType = '';

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/login')) {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'jwt-v273',
            refreshToken: 'rt-v273',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u-v273', username: 'admin', fullName: 'Admin' },
          },
        });
      }
      if (url.endsWith('/api/v1/auth/forgot-password') && init?.method === 'POST') {
        return makeJsonResponse({ success: true, data: 'ok', message: 'Đã gửi yêu cầu cấp lại.' });
      }
      if (url.endsWith(`/api/v1/finance/workspace/teacher-payments/${paymentId}/proof`)) {
        const headers = init?.headers as Record<string, string>;
        receivedMultipartContentType = headers['Content-Type'] || '';
        receivedMultipartBody = init?.body instanceof Uint8Array ? init.body : null;
        return makeJsonResponse({
          success: true,
          data: {
            paymentId,
            documentId: 'doc-1',
            fileName: 'bill.png',
            contentType: 'image/png',
            fileSizeBytes: 12,
            proofUrl: 'https://res.cloudinary.com/demo/bill.png',
            lmsSyncStatus: 'Synced',
          },
        });
      }
      if (url.endsWith(`/api/v1/finance/workspace/teacher-payments/${paymentId}/retry-lms-sync`)) {
        return makeJsonResponse({ success: true, data: { id: paymentId, lmsSyncStatus: 'Synced' } });
      }
      if (url.endsWith(`/api/v1/finance/workspace/teacher-payroll/${employeeId}`) && init?.method === 'PUT') {
        return makeJsonResponse({
          success: true,
          data: { teacher: { employeeId, teacherName: 'Cô Lan' }, syncedToLms: true },
        });
      }
      if (url.endsWith(`/api/v1/csca/classes/${classId}`) && init?.method === 'PUT') {
        return makeJsonResponse({ success: true, data: { id: classId, name: 'Toán CSCA Updated' } });
      }
      return makeJsonResponse({ success: false }, 404);
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: 'http://localhost:5173',
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    const origin = 'http://localhost:5173';

    // Public forgot-password rejects bad CSRF Origin, allows valid Origin without cookie
    const badForgot = await app.inject({
      method: 'POST',
      url: '/bff/auth/forgot-password',
      headers: { origin: 'https://evil.example' },
      payload: { usernameOrEmail: 'user1' },
    });
    expect(badForgot.statusCode).toBe(403);

    const okForgot = await app.inject({
      method: 'POST',
      url: '/bff/auth/forgot-password',
      headers: { origin },
      payload: { usernameOrEmail: 'user1' },
    });
    expect(okForgot.statusCode).toBe(200);

    // Login for authenticated endpoints
    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin },
      payload: { username: 'admin', password: 'secret' },
    });
    const cookie = String(loginRes.headers['set-cookie']).split(';')[0]!;

    // Raw multipart binary upload forwarding
    const boundary = '----MolyTestBoundary';
    const multipartPayload = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="bill.png"\r\nContent-Type: image/png\r\n\r\nFAKEPNGBYTES\r\n--${boundary}--\r\n`,
      'utf8',
    );
    const proofRes = await app.inject({
      method: 'POST',
      url: `/bff/finance/workspace/teacher-payments/${paymentId}/proof`,
      headers: {
        origin,
        cookie,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: multipartPayload,
    });
    expect(proofRes.statusCode).toBe(200);
    expect(proofRes.json().data.proofUrl).toContain('cloudinary.com');
    expect(receivedMultipartContentType).toContain(boundary);
    expect(Buffer.from(receivedMultipartBody!).toString('utf8')).toContain('FAKEPNGBYTES');

    // Retry LMS sync + Full teacher payroll edit + Class update
    const retryRes = await app.inject({
      method: 'POST',
      url: `/bff/finance/workspace/teacher-payments/${paymentId}/retry-lms-sync`,
      headers: { origin, cookie },
    });
    expect(retryRes.statusCode).toBe(200);

    const payrollRes = await app.inject({
      method: 'PUT',
      url: `/bff/finance/workspace/teacher-payroll/${employeeId}`,
      headers: { origin, cookie },
      payload: { teacherHourlyRate: 320_000, salaryVisibleToTeacher: false },
    });
    expect(payrollRes.statusCode).toBe(200);
    expect(payrollRes.json().data.syncedToLms).toBe(true);

    const classRes = await app.inject({
      method: 'PUT',
      url: `/bff/csca/classes/${classId}`,
      headers: { origin, cookie },
      payload: { name: 'Toán CSCA Updated', batch: 'Đợt 2', schedule: 'T3-T5', tuitionFee: 3_000_000, status: 'Active' },
    });
    expect(classRes.statusCode).toBe(200);
    expect(classRes.json().data.name).toBe('Toán CSCA Updated');
  });

  it('proxies PWA upgrade routes (break-even, attendance-report, classrooms, moly-vip, bank-reconciliation, pnl-statement, sepay-outgoing-match)', async () => {
    const classId = '11111111-1111-1111-1111-111111111111';
    const bankTxId = '22222222-2222-2222-2222-222222222222';
    const origin = 'http://localhost:5173';
    const seenPaths: string[] = [];

    const fetchMock = vi.fn<FetchLike>(async (input) => {
      const url = new URL(String(input));
      seenPaths.push(`${url.pathname}${url.search}`);
      if (url.pathname === '/api/v1/auth/login') {
        return makeJsonResponse({
          success: true,
          data: {
            accessToken: 'jwt-upgrade',
            refreshToken: 'rt-upgrade',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            user: { id: 'u1', username: 'admin', fullName: 'Admin', permissions: [] },
          },
        });
      }
      return makeJsonResponse({ success: true, data: { ok: true, path: url.pathname } });
    });

    const config = loadConfig({
      SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      API_INTERNAL_URL: 'http://internal-api.local',
      ALLOWED_ORIGINS: origin,
    });
    const app = await buildServer({ config, fetchImpl: fetchMock });
    apps.push(app);

    const loginRes = await app.inject({
      method: 'POST',
      url: '/bff/auth/login',
      headers: { origin },
      payload: { username: 'admin', password: 'secret' },
    });
    const cookie = String(loginRes.headers['set-cookie']).split(';')[0]!;

    const checks: Array<{ method: 'GET' | 'POST'; url: string; payload?: unknown }> = [
      { method: 'GET', url: `/bff/csca/classes/${classId}/break-even` },
      { method: 'GET', url: `/bff/csca/classes/${classId}/attendance-report` },
      { method: 'GET', url: '/bff/csca/classrooms' },
      { method: 'GET', url: '/bff/csca/moly-vip/live-students?search=test%40moly.vn&classType=ALL' },
      { method: 'POST', url: '/bff/csca/moly-vip/grant', payload: { targets: [] } },
      { method: 'GET', url: '/bff/bank-reconciliation?limit=50' },
      {
        method: 'POST',
        url: `/bff/bank-reconciliation/${bankTxId}/apply-match`,
        payload: { targetEntityType: 'CscaClassStudent', targetEntityId: classId },
      },
      { method: 'GET', url: '/bff/finance/pnl-statement?year=2026&month=12' },
      {
        method: 'GET',
        url: '/bff/finance/workspace/sepay-outgoing-match?trackingCode=MOLYPAY123&expectedAmount=1000000',
      },
    ];

    for (const c of checks) {
      const res = await app.inject({
        method: c.method,
        url: c.url,
        headers: { origin, cookie },
        payload: c.payload,
      });
      expect(res.statusCode).toBe(200);
    }

    expect(seenPaths).toContain(`/api/v1/csca/classes/${classId}/break-even`);
    expect(seenPaths).toContain(`/api/v1/csca/classes/${classId}/attendance-report`);
    expect(seenPaths).toContain('/api/v1/csca/classrooms');
    expect(seenPaths).toContain('/api/v1/bank-reconciliation?limit=50');
    expect(seenPaths).toContain(`/api/v1/bank-reconciliation/${bankTxId}/apply-match`);
    expect(seenPaths).toContain('/api/v1/finance/pnl-statement?year=2026&month=12');
    expect(seenPaths).toContain(
      '/api/v1/finance/workspace/sepay-outgoing-match?trackingCode=MOLYPAY123&expectedAmount=1000000',
    );
  });
});
