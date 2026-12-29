const PREFIX = 'ENC:v1:';
const ITERATIONS = 100_000;

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function deriveKey(passcode: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(passcode),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function isEncryptedContent(content: string): boolean {
  return content.trim().startsWith(PREFIX);
}

export async function encryptNote(plaintext: string, passcode: string): Promise<string> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passcode, salt);
  const encoded = new TextEncoder().encode(plaintext);
  const cipher = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      encoded,
    ),
  );
  return `${PREFIX}${toBase64(salt)}:${toBase64(iv)}:${toBase64(cipher)}`;
}

export async function decryptNote(payload: string, passcode: string): Promise<string> {
  const trimmed = payload.trim();
  if (!trimmed.startsWith(PREFIX)) return payload;
  const parts = trimmed.slice(PREFIX.length).split(':');
  if (parts.length !== 3) throw new Error('Invalid encrypted note format.');
  const salt = fromBase64(parts[0]);
  const iv = fromBase64(parts[1]);
  const cipher = fromBase64(parts[2]);
  const key = await deriveKey(passcode, salt);
  const plain = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    cipher as BufferSource,
  );
  return new TextDecoder().decode(plain);
}
