export interface BiometricCapability {
  supported: boolean;
  reason?: string;
}

export interface BiometricRegisterOptionsDto {
  challenge: string;
  rp: { name: string; id: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
  timeout: number;
  attestation: AttestationConveyancePreference;
  authenticatorSelection: AuthenticatorSelectionCriteria;
}

export interface BiometricLoginOptionsDto {
  challenge: string;
  rpId: string;
  timeout: number;
  userVerification: UserVerificationRequirement;
  allowCredentials: Array<{
    type: 'public-key';
    id: string;
    transports?: AuthenticatorTransport[];
  }>;
}

function base64UrlToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function checkBiometricCapability(): Promise<BiometricCapability> {
  if (typeof window === 'undefined') {
    return { supported: false, reason: 'Môi trường không hỗ trợ trình duyệt.' };
  }
  if (!window.isSecureContext) {
    return {
      supported: false,
      reason:
        'Vân tay / Face ID (WebAuthn) yêu cầu kết nối HTTPS hoặc mở qua localhost. Khi deploy lên domain HTTPS Railway, điện thoại sẽ dùng được ngay.',
    };
  }
  if (
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials ||
    typeof navigator.credentials.create !== 'function'
  ) {
    return {
      supported: false,
      reason: 'Trình duyệt hiện tại chưa hỗ trợ WebAuthn / Passkey.',
    };
  }

  try {
    const platformAvailable =
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!platformAvailable) {
      return {
        supported: false,
        reason:
          'Thiết bị chưa bật Vân tay, Face ID hoặc Windows Hello trong cài đặt hệ thống.',
      };
    }
    return { supported: true };
  } catch {
    return {
      supported: false,
      reason: 'Không kiểm tra được cảm biến sinh trắc học trên thiết bị.',
    };
  }
}

export function formatWebAuthnError(err: unknown): string {
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
        return 'Bạn đã hủy hoặc quá thời gian xác thực Vân tay / Face ID.';
      case 'InvalidStateError':
        return 'Khóa sinh trắc học đã tồn tại trên thiết bị này.';
      case 'SecurityError':
        return 'Tên miền không hợp lệ cho WebAuthn (cần HTTPS hoặc localhost).';
      case 'NotSupportedError':
        return 'Thiết bị không hỗ trợ thuật toán xác thực sinh trắc học yêu cầu.';
      default:
        return err.message || 'Xác thực sinh trắc học không thành công.';
    }
  }
  return err instanceof Error ? err.message : 'Xác thực sinh trắc học không thành công.';
}

export async function createPlatformBiometricCredential(
  options: BiometricRegisterOptionsDto,
): Promise<{
  challenge: string;
  credentialId: string;
  clientDataJSON: string;
  attestationObject: string;
  authenticatorData?: string;
  publicKeySpki?: string;
  publicKeyAlgorithm?: number;
}> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: base64UrlToUint8Array(options.challenge),
      rp: options.rp,
      user: {
        id: base64UrlToUint8Array(options.user.id),
        name: options.user.name,
        displayName: options.user.displayName,
      },
      pubKeyCredParams: options.pubKeyCredParams,
      timeout: options.timeout,
      attestation: options.attestation,
      authenticatorSelection: options.authenticatorSelection,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Không nhận được phản hồi sinh trắc học từ thiết bị.');
  }

  const response = credential.response as AuthenticatorAttestationResponse & {
    getAuthenticatorData?: () => ArrayBuffer;
    getPublicKey?: () => ArrayBuffer | null;
    getPublicKeyAlgorithm?: () => number;
  };

  const authDataBuf =
    typeof response.getAuthenticatorData === 'function' ? response.getAuthenticatorData() : null;
  const spkiBuf = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
  const alg =
    typeof response.getPublicKeyAlgorithm === 'function'
      ? response.getPublicKeyAlgorithm()
      : undefined;

  return {
    challenge: options.challenge,
    credentialId: bufferToBase64Url(credential.rawId),
    clientDataJSON: bufferToBase64Url(response.clientDataJSON),
    attestationObject: bufferToBase64Url(response.attestationObject),
    authenticatorData: authDataBuf ? bufferToBase64Url(authDataBuf) : undefined,
    publicKeySpki: spkiBuf ? bufferToBase64Url(spkiBuf) : undefined,
    publicKeyAlgorithm: alg,
  };
}

export async function assertPlatformBiometricCredential(
  options: BiometricLoginOptionsDto,
): Promise<{
  challenge: string;
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}> {
  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: base64UrlToUint8Array(options.challenge),
      rpId: options.rpId,
      timeout: options.timeout,
      userVerification: options.userVerification,
      allowCredentials: options.allowCredentials.map((c) => ({
        type: 'public-key',
        id: base64UrlToUint8Array(c.id),
        transports: c.transports,
      })),
    },
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error('Không nhận được chữ ký sinh trắc học từ thiết bị.');
  }

  const response = assertion.response as AuthenticatorAssertionResponse;
  return {
    challenge: options.challenge,
    credentialId: bufferToBase64Url(assertion.rawId),
    clientDataJSON: bufferToBase64Url(response.clientDataJSON),
    authenticatorData: bufferToBase64Url(response.authenticatorData),
    signature: bufferToBase64Url(response.signature),
  };
}
