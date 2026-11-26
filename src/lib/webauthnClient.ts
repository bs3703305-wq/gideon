import { EnrolledBiometricCredential } from '../types';

function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface BiometricSupportStatus {
  supported: boolean;
  platformAvailable: boolean;
  inIframe: boolean;
  reason?: string;
}

export async function checkBiometricSupport(): Promise<BiometricSupportStatus> {
  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (typeof window === 'undefined' || !window.PublicKeyCredential) {
    return {
      supported: false,
      platformAvailable: false,
      inIframe,
      reason: 'Web Authentication API is not supported on this browser.',
    };
  }

  try {
    const platformAvailable =
      await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    return {
      supported: true,
      platformAvailable,
      inIframe,
      reason: platformAvailable
        ? undefined
        : 'No built-in platform biometric authenticator (Touch ID, Face ID, Windows Hello, or Fingerprint) detected.',
    };
  } catch {
    return {
      supported: true,
      platformAvailable: false,
      inIframe,
      reason: 'Unable to probe platform authenticator availability.',
    };
  }
}

function mapWebAuthnError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError') {
      return 'Biometric prompt was cancelled, timed out, or blocked by an embedded preview frame. Open Gideon in a standalone browser tab or installed PWA window to use device biometrics.';
    }
    if (err.name === 'SecurityError') {
      return 'Security policy prevented WebAuthn in this frame. Open Gideon directly in a standalone window on this origin.';
    }
    if (err.name === 'InvalidStateError') {
      return 'This biometric authenticator is already registered on this device.';
    }
    return err.message || 'Biometric operation failed.';
  }
  return err instanceof Error ? err.message : 'Biometric authentication failed.';
}

export async function enrollDeviceBiometric(
  deviceLabel: string,
  userEmail?: string | null
): Promise<{ credential: EnrolledBiometricCredential; vaultToken: string }> {
  try {
    const chRes = await fetch('/api/webauthn/challenge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ purpose: 'register' }),
    });
    const chData = (await chRes.json()) as {
      challengeId?: string;
      challenge?: string;
      error?: string;
    };
    if (!chRes.ok || !chData.challengeId || !chData.challenge) {
      throw new Error(chData.error || 'Failed to obtain registration challenge.');
    }

    const userIdBytes = new Uint8Array(16);
    crypto.getRandomValues(userIdBytes);
    const rpId = window.location.hostname;
    const operatorName = userEmail || deviceLabel || 'Time Vault Operator';

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: base64UrlToUint8Array(chData.challenge),
        rp: {
          name: 'Gideon Time Vault',
          id: rpId,
        },
        user: {
          id: userIdBytes,
          name: operatorName,
          displayName: `${operatorName} (${deviceLabel})`,
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' }, // ES256
          { alg: -257, type: 'public-key' }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      throw new Error('No biometric credential was created.');
    }

    const response = credential.response as AuthenticatorAttestationResponse;
    const spkiBuf = response.getPublicKey?.();
    const alg = response.getPublicKeyAlgorithm?.() ?? -7;
    if (!spkiBuf) {
      throw new Error(
        'This browser does not expose WebAuthn public-key export (SPKI).'
      );
    }

    const verifyRes = await fetch('/api/webauthn/register/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeId: chData.challengeId,
        credentialId: bufferToBase64Url(credential.rawId),
        clientDataJSON: bufferToBase64Url(response.clientDataJSON),
        authenticatorData: response.getAuthenticatorData
          ? bufferToBase64Url(response.getAuthenticatorData())
          : '',
        publicKeySpkiBase64Url: bufferToBase64Url(spkiBuf),
        alg,
        deviceLabel: deviceLabel.trim() || 'Authorized Terminal',
      }),
    });

    const verifyData = (await verifyRes.json()) as {
      credential?: EnrolledBiometricCredential;
      vaultToken?: string;
      error?: string;
    };
    if (!verifyRes.ok || !verifyData.credential || !verifyData.vaultToken) {
      throw new Error(verifyData.error || 'Biometric verification failed.');
    }

    return {
      credential: verifyData.credential,
      vaultToken: verifyData.vaultToken,
    };
  } catch (err) {
    throw new Error(mapWebAuthnError(err));
  }
}

export async function authenticateWithBiometric(
  allowedCredentialIds: string[]
): Promise<{ vaultToken: string; credentialId: string }> {
  try {
    const chRes = await fetch('/api/webauthn/challenge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ purpose: 'auth' }),
    });
    const chData = (await chRes.json()) as {
      challengeId?: string;
      challenge?: string;
      error?: string;
    };
    if (!chRes.ok || !chData.challengeId || !chData.challenge) {
      throw new Error(chData.error || 'Failed to obtain authentication challenge.');
    }

    const allowCredentials: PublicKeyCredentialDescriptor[] =
      allowedCredentialIds.map((id) => ({
        id: base64UrlToUint8Array(id),
        type: 'public-key',
        transports: ['internal', 'hybrid'],
      }));

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: base64UrlToUint8Array(chData.challenge),
        rpId: window.location.hostname,
        allowCredentials: allowCredentials.length > 0 ? allowCredentials : undefined,
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      throw new Error('Biometric verification did not return an assertion.');
    }

    const response = assertion.response as AuthenticatorAssertionResponse;
    const verifyRes = await fetch('/api/webauthn/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeId: chData.challengeId,
        credentialId: bufferToBase64Url(assertion.rawId),
        clientDataJSON: bufferToBase64Url(response.clientDataJSON),
        authenticatorData: bufferToBase64Url(response.authenticatorData),
        signature: bufferToBase64Url(response.signature),
      }),
    });

    const verifyData = (await verifyRes.json()) as {
      vaultToken?: string;
      credentialId?: string;
      error?: string;
    };
    if (!verifyRes.ok || !verifyData.vaultToken || !verifyData.credentialId) {
      throw new Error(verifyData.error || 'Biometric unlock rejected by vault.');
    }

    return {
      vaultToken: verifyData.vaultToken,
      credentialId: verifyData.credentialId,
    };
  } catch (err) {
    throw new Error(mapWebAuthnError(err));
  }
}

export async function fetchEnrolledCredentials(
  credentialIds: string[]
): Promise<EnrolledBiometricCredential[]> {
  if (credentialIds.length === 0) return [];
  const res = await fetch('/api/webauthn/credentials/list', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credentialIds }),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    credentials?: EnrolledBiometricCredential[];
  };
  return data.credentials || [];
}

export async function revokeEnrolledCredential(
  credentialId: string,
  vaultToken: string
): Promise<void> {
  const res = await fetch(
    `/api/webauthn/credentials/${encodeURIComponent(credentialId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${vaultToken}`,
      },
    }
  );
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Failed to revoke biometric credential.');
  }
}
