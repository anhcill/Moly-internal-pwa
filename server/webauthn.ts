import crypto from 'node:crypto';

/**
 * Cryptographic WebAuthn (Passkey / Touch ID / Face ID / Android Biometrics / Windows Hello)
 * verification utilities using Node.js built-in crypto (zero external dependencies).
 * Supports ES256 (-7 / P-256) and RS256 (-257 / RSA PKCS#1 v1.5).
 */

export interface StoredBiometricCredential {
  credentialId: string; // base64url
  publicKeySpkiB64: string; // base64url DER SPKI
  alg: number; // -7 (ES256) | -257 (RS256)
  signCount: number;
  userId: string;
  username: string;
  fullName: string;
  sid: string;
  refreshToken: string;
  registeredAt: string;
}

export interface PendingWebAuthnChallenge {
  challenge: string; // base64url
  type: 'register' | 'login';
  rpId: string;
  origin: string;
  sid?: string;
  credentialId?: string;
  expiresAtMs: number;
}

export class WebAuthnChallengeStore {
  private readonly items = new Map<string, PendingWebAuthnChallenge>();

  create(params: Omit<PendingWebAuthnChallenge, 'challenge' | 'expiresAtMs'>, ttlMs = 120_000): string {
    this.pruneExpired();
    const challenge = crypto.randomBytes(32).toString('base64url');
    this.items.set(challenge, {
      ...params,
      challenge,
      expiresAtMs: Date.now() + ttlMs,
    });
    return challenge;
  }

  consume(challenge: string, expectedType: 'register' | 'login'): PendingWebAuthnChallenge | null {
    this.pruneExpired();
    const entry = this.items.get(challenge);
    if (!entry) return null;
    // Always single-use to prevent replay attacks
    this.items.delete(challenge);
    if (entry.type !== expectedType || Date.now() > entry.expiresAtMs) {
      return null;
    }
    return entry;
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [k, v] of this.items.entries()) {
      if (now > v.expiresAtMs) {
        this.items.delete(k);
      }
    }
  }
}

export function fromBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

export function toBase64Url(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf).toString('base64url');
}

export function deriveRpId(hostOrOrigin: string): string {
  try {
    const parsed = hostOrOrigin.includes('://')
      ? new URL(hostOrOrigin)
      : new URL(`https://${hostOrOrigin}`);
    return parsed.hostname;
  } catch {
    return 'localhost';
  }
}

// ── Minimal RFC 8949 CBOR decoder (covers WebAuthn attestationObject & COSE_Key) ──

function readCborLength(buf: Buffer, offset: number, additional: number): [number, number] {
  if (additional < 24) return [additional, offset];
  if (additional === 24) return [buf.readUInt8(offset), offset + 1];
  if (additional === 25) return [buf.readUInt16BE(offset), offset + 2];
  if (additional === 26) return [buf.readUInt32BE(offset), offset + 4];
  throw new Error(`Unsupported CBOR length indicator: ${additional}`);
}

function decodeCborValue(buf: Buffer, offset: number): [unknown, number] {
  if (offset >= buf.length) throw new Error('Unexpected end of CBOR buffer');
  const initial = buf.readUInt8(offset);
  const major = initial >> 5;
  const additional = initial & 0x1f;
  let pos = offset + 1;

  if (major === 0) {
    const [val, next] = readCborLength(buf, pos, additional);
    return [val, next];
  }
  if (major === 1) {
    const [val, next] = readCborLength(buf, pos, additional);
    return [-1 - val, next];
  }
  if (major === 2) {
    const [len, next] = readCborLength(buf, pos, additional);
    return [buf.subarray(next, next + len), next + len];
  }
  if (major === 3) {
    const [len, next] = readCborLength(buf, pos, additional);
    return [buf.subarray(next, next + len).toString('utf8'), next + len];
  }
  if (major === 4) {
    const [len, next] = readCborLength(buf, pos, additional);
    pos = next;
    const arr: unknown[] = [];
    for (let i = 0; i < len; i++) {
      const [item, after] = decodeCborValue(buf, pos);
      arr.push(item);
      pos = after;
    }
    return [arr, pos];
  }
  if (major === 5) {
    const [len, next] = readCborLength(buf, pos, additional);
    pos = next;
    const map = new Map<unknown, unknown>();
    for (let i = 0; i < len; i++) {
      const [k, afterK] = decodeCborValue(buf, pos);
      const [v, afterV] = decodeCborValue(buf, afterK);
      map.set(k, v);
      pos = afterV;
    }
    return [map, pos];
  }
  if (major === 7) {
    if (additional === 20) return [false, pos];
    if (additional === 21) return [true, pos];
    if (additional === 22) return [null, pos];
  }
  throw new Error(`Unsupported CBOR major type ${major} (additional ${additional})`);
}

export function decodeCbor(buf: Buffer): unknown {
  const [val] = decodeCborValue(buf, 0);
  return val;
}

function coseKeyToSpki(coseMap: Map<unknown, unknown>): { spkiDer: Buffer; alg: number } {
  const kty = coseMap.get(1);
  const alg = coseMap.get(3);

  // EC2 / ES256 (P-256)
  if (kty === 2 && alg === -7) {
    const crv = coseMap.get(-1);
    const x = coseMap.get(-2);
    const y = coseMap.get(-3);
    if (crv !== 1 || !Buffer.isBuffer(x) || !Buffer.isBuffer(y)) {
      throw new Error('COSE EC2 key is invalid or not P-256');
    }
    const keyObj = crypto.createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: toBase64Url(x),
        y: toBase64Url(y),
      },
      format: 'jwk',
    });
    return {
      spkiDer: keyObj.export({ type: 'spki', format: 'der' }) as Buffer,
      alg: -7,
    };
  }

  // RSA / RS256
  if (kty === 3 && alg === -257) {
    const n = coseMap.get(-1);
    const e = coseMap.get(-2);
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e)) {
      throw new Error('COSE RSA key is invalid');
    }
    const keyObj = crypto.createPublicKey({
      key: {
        kty: 'RSA',
        n: toBase64Url(n),
        e: toBase64Url(e),
      },
      format: 'jwk',
    });
    return {
      spkiDer: keyObj.export({ type: 'spki', format: 'der' }) as Buffer,
      alg: -257,
    };
  }

  throw new Error(`Unsupported WebAuthn key algorithm (kty=${String(kty)}, alg=${String(alg)})`);
}

interface ParsedAuthData {
  rpIdHash: Buffer;
  flags: number;
  userPresent: boolean;
  userVerified: boolean;
  attestedCredentialDataIncluded: boolean;
  signCount: number;
  credentialId?: Buffer;
  credentialPublicKeySpki?: Buffer;
  alg?: number;
}

export function parseAuthenticatorData(authData: Buffer): ParsedAuthData {
  if (authData.length < 37) {
    throw new Error('authenticatorData quá ngắn.');
  }
  const rpIdHash = authData.subarray(0, 32);
  const flags = authData.readUInt8(32);
  const signCount = authData.readUInt32BE(33);
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  const attestedCredentialDataIncluded = (flags & 0x40) !== 0;

  const parsed: ParsedAuthData = {
    rpIdHash,
    flags,
    userPresent,
    userVerified,
    attestedCredentialDataIncluded,
    signCount,
  };

  if (attestedCredentialDataIncluded) {
    // 16 bytes AAGUID + 2 bytes credIdLen
    if (authData.length < 55) {
      throw new Error('Thiếu dữ liệu khóa công khai trong authenticatorData.');
    }
    const credIdLen = authData.readUInt16BE(53);
    const credIdStart = 55;
    const credIdEnd = credIdStart + credIdLen;
    if (authData.length <= credIdEnd) {
      throw new Error('Độ dài credentialId không hợp lệ.');
    }
    parsed.credentialId = authData.subarray(credIdStart, credIdEnd);
    const coseBytes = authData.subarray(credIdEnd);
    const coseDecoded = decodeCbor(coseBytes);
    if (coseDecoded instanceof Map) {
      const { spkiDer, alg } = coseKeyToSpki(coseDecoded);
      parsed.credentialPublicKeySpki = spkiDer;
      parsed.alg = alg;
    }
  }

  return parsed;
}

function verifyClientDataAndRp(params: {
  clientDataJSONB64: string;
  expectedType: 'webauthn.create' | 'webauthn.get';
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
  authData: Buffer;
}): { clientDataHash: Buffer; parsedAuthData: ParsedAuthData } {
  const clientDataBuf = fromBase64Url(params.clientDataJSONB64);
  const clientData = JSON.parse(clientDataBuf.toString('utf8')) as {
    type?: string;
    challenge?: string;
    origin?: string;
  };

  if (clientData.type !== params.expectedType) {
    throw new Error('Loại phản hồi WebAuthn không khớp.');
  }
  if (clientData.challenge !== params.expectedChallenge) {
    throw new Error('Challenge WebAuthn không hợp lệ hoặc đã hết hạn.');
  }
  if (clientData.origin !== params.expectedOrigin) {
    throw new Error('Origin WebAuthn không khớp tên miền hiện tại.');
  }

  const parsedAuthData = parseAuthenticatorData(params.authData);
  const expectedRpIdHash = crypto.createHash('sha256').update(params.expectedRpId).digest();
  if (!crypto.timingSafeEqual(parsedAuthData.rpIdHash, expectedRpIdHash)) {
    throw new Error('rpIdHash không khớp.');
  }
  if (!parsedAuthData.userPresent || !parsedAuthData.userVerified) {
    throw new Error('Thiết bị chưa xác minh sinh trắc học (Vân tay / Face ID).');
  }

  const clientDataHash = crypto.createHash('sha256').update(clientDataBuf).digest();
  return { clientDataHash, parsedAuthData };
}

export function verifyRegistrationResponse(input: {
  credentialId: string;
  clientDataJSON: string;
  attestationObject?: string;
  authenticatorData?: string;
  publicKeySpki?: string;
  publicKeyAlgorithm?: number;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
}): { credentialId: string; publicKeySpkiB64: string; alg: number; signCount: number } {
  let authDataBuf: Buffer;
  if (input.attestationObject) {
    const decoded = decodeCbor(fromBase64Url(input.attestationObject));
    if (!(decoded instanceof Map)) {
      throw new Error('attestationObject không hợp lệ.');
    }
    const rawAuthData = decoded.get('authData');
    if (!Buffer.isBuffer(rawAuthData)) {
      throw new Error('Thiếu authData trong attestationObject.');
    }
    authDataBuf = rawAuthData;
  } else if (input.authenticatorData) {
    authDataBuf = fromBase64Url(input.authenticatorData);
  } else {
    throw new Error('Thiếu attestationObject hoặc authenticatorData.');
  }

  const { parsedAuthData } = verifyClientDataAndRp({
    clientDataJSONB64: input.clientDataJSON,
    expectedType: 'webauthn.create',
    expectedChallenge: input.expectedChallenge,
    expectedOrigin: input.expectedOrigin,
    expectedRpId: input.expectedRpId,
    authData: authDataBuf,
  });

  const resolvedCredId = parsedAuthData.credentialId
    ? toBase64Url(parsedAuthData.credentialId)
    : input.credentialId;

  let spkiDer = parsedAuthData.credentialPublicKeySpki;
  let alg = parsedAuthData.alg;

  if (!spkiDer && input.publicKeySpki) {
    const candidate = fromBase64Url(input.publicKeySpki);
    // Validate SPKI is a real parseable public key
    crypto.createPublicKey({ key: candidate, format: 'der', type: 'spki' });
    spkiDer = candidate;
    alg = input.publicKeyAlgorithm ?? -7;
  }

  if (!spkiDer || !alg) {
    throw new Error('Không thể trích xuất khóa công khai sinh trắc học từ thiết bị.');
  }

  return {
    credentialId: resolvedCredId,
    publicKeySpkiB64: toBase64Url(spkiDer),
    alg,
    signCount: parsedAuthData.signCount,
  };
}

export function verifyAuthenticationResponse(input: {
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  stored: Pick<StoredBiometricCredential, 'credentialId' | 'publicKeySpkiB64' | 'alg' | 'signCount'>;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
}): { newSignCount: number } {
  if (input.credentialId !== input.stored.credentialId) {
    throw new Error('Thông tin sinh trắc học không khớp thiết bị đã đăng ký.');
  }

  const authDataBuf = fromBase64Url(input.authenticatorData);
  const { clientDataHash, parsedAuthData } = verifyClientDataAndRp({
    clientDataJSONB64: input.clientDataJSON,
    expectedType: 'webauthn.get',
    expectedChallenge: input.expectedChallenge,
    expectedOrigin: input.expectedOrigin,
    expectedRpId: input.expectedRpId,
    authData: authDataBuf,
  });

  // Rollback protection per WebAuthn spec section 7.2 step 21
  if (
    input.stored.signCount > 0 &&
    parsedAuthData.signCount > 0 &&
    parsedAuthData.signCount <= input.stored.signCount
  ) {
    throw new Error('Phát hiện dấu hiệu sao chép khóa sinh trắc học (signCount không tăng).');
  }

  const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
  const signatureBuf = fromBase64Url(input.signature);
  const publicKey = crypto.createPublicKey({
    key: fromBase64Url(input.stored.publicKeySpkiB64),
    format: 'der',
    type: 'spki',
  });

  const valid = crypto.verify('sha256', signedPayload, publicKey, signatureBuf);
  if (!valid) {
    throw new Error('Chữ ký sinh trắc học không hợp lệ.');
  }

  return { newSignCount: parsedAuthData.signCount };
}
