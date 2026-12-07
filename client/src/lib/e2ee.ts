/**
 * Client-side End-to-End Encryption (E2EE) using WebCrypto ECDH (P-256) + AES-256-GCM.
 * Private keys stay strictly in browser storage and are never transmitted to the server.
 */

export interface StoredE2EEKeypair {
  publicJwk: JsonWebKey;
  privateJwk: JsonWebKey;
  publicKeyString: string;
  fingerprint: string;
}

const STORAGE_PREFIX = 'geochat:e2ee:v1:';
const ALGORITHM_ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isWebCryptoAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.crypto?.subtle) &&
    typeof window.localStorage !== 'undefined'
  );
}

export async function computePublicKeyFingerprint(publicKeyString: string): Promise<string> {
  if (!isWebCryptoAvailable()) return '00000 00000 00000 00000';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(publicKeyString)
  );
  const bytes = new Uint8Array(digest);
  const digits: string[] = [];
  for (let i = 0; i < 20; i += 2) {
    const num = ((bytes[i] << 8) | bytes[i + 1]) % 100000;
    digits.push(String(num).padStart(5, '0'));
  }
  return digits.join(' ');
}

/**
 * Generates a deterministic WhatsApp-style 60-digit safety number (12 x 5-digit blocks)
 * from both participants' public keys.
 */
export async function computeSafetyNumber(
  keyA: string | null | undefined,
  keyB: string | null | undefined
): Promise<string[]> {
  if (!keyA || !keyB || !isWebCryptoAvailable()) {
    return Array.from({ length: 12 }, () => '00000');
  }
  const sorted = [keyA, keyB].sort().join('|');
  const firstHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sorted))
  );
  const secondHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', firstHash)
  );
  const combined = new Uint8Array(firstHash.length + secondHash.length);
  combined.set(firstHash, 0);
  combined.set(secondHash, firstHash.length);

  const blocks: string[] = [];
  for (let i = 0; i < 12; i++) {
    const idx = i * 4;
    const val =
      ((combined[idx] << 24) |
        (combined[idx + 1] << 16) |
        (combined[idx + 2] << 8) |
        combined[idx + 3]) >>>
      0;
    blocks.push(String(val % 100000).padStart(5, '0'));
  }
  return blocks;
}

export async function getOrCreateIdentityKeys(
  userId: string,
  forceRegenerate = false
): Promise<StoredE2EEKeypair | null> {
  if (!isWebCryptoAvailable()) return null;

  const storageKey = `${STORAGE_PREFIX}${userId}`;
  if (!forceRegenerate) {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as StoredE2EEKeypair;
        if (parsed.publicJwk && parsed.privateJwk && parsed.publicKeyString) {
          return parsed;
        }
      } catch {
        // Regenerate corrupted entry
      }
    }
  }

  const pair = await crypto.subtle.generateKey(ALGORITHM_ECDH, true, ['deriveKey']);
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const publicKeyString = JSON.stringify({
    kty: publicJwk.kty,
    crv: publicJwk.crv,
    x: publicJwk.x,
    y: publicJwk.y,
  });
  const fingerprint = await computePublicKeyFingerprint(publicKeyString);

  const stored: StoredE2EEKeypair = {
    publicJwk,
    privateJwk,
    publicKeyString,
    fingerprint,
  };
  localStorage.setItem(storageKey, JSON.stringify(stored));
  return stored;
}

async function deriveSharedAesKey(
  selfPrivateJwk: JsonWebKey,
  otherPublicKeyString: string
): Promise<CryptoKey> {
  const peerJwk = JSON.parse(otherPublicKeyString) as JsonWebKey;
  const [privKey, pubKey] = await Promise.all([
    crypto.subtle.importKey('jwk', selfPrivateJwk, ALGORITHM_ECDH, false, ['deriveKey']),
    crypto.subtle.importKey('jwk', peerJwk, ALGORITHM_ECDH, false, []),
  ]);

  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: pubKey },
    privKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptMessageText(
  plaintext: string,
  selfKeys: StoredE2EEKeypair,
  recipientPublicKeyString: string
): Promise<{
  ciphertext: string;
  iv: string;
  senderPublicKey: string;
  recipientPublicKey: string;
  version: string;
}> {
  const aesKey = await deriveSharedAesKey(selfKeys.privateJwk, recipientPublicKeyString);
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    aesKey,
    new TextEncoder().encode(plaintext)
  );

  return {
    ciphertext: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(ivBytes),
    senderPublicKey: selfKeys.publicKeyString,
    recipientPublicKey: recipientPublicKeyString,
    version: 'ecdh-p256-aes256gcm',
  };
}

export async function decryptMessageText(
  ciphertextB64: string,
  ivB64: string,
  selfKeys: StoredE2EEKeypair,
  otherPartyPublicKeyString: string
): Promise<{ ok: boolean; text: string }> {
  try {
    const aesKey = await deriveSharedAesKey(selfKeys.privateJwk, otherPartyPublicKeyString);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(ivB64) },
      aesKey,
      fromBase64(ciphertextB64)
    );
    return { ok: true, text: new TextDecoder().decode(decrypted) };
  } catch {
    return {
      ok: false,
      text: 'Encrypted message (key rotated or sent from another device)',
    };
  }
}
