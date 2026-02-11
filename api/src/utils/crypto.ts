import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const PREFIX = 'enc:';

/** Derive a 32-byte key from an arbitrary-length secret */
function deriveKey(secret: string): Buffer {
  return createHash('sha256').update(secret).digest();
}

let _key: Buffer | null = null;

/** Initialize (or re-initialize) the encryption key. Call once at startup. */
export function initEncryption(secret: string): void {
  _key = deriveKey(secret);
}

function getKey(): Buffer {
  if (!_key) {
    throw new Error('Encryption not initialized — call initEncryption() first');
  }
  return _key;
}

/**
 * Encrypt a plaintext string.
 * Returns format: `enc:<iv>:<authTag>:<ciphertext>` (all base64).
 */
export function encrypt(plaintext: string): string {
  if (!plaintext) return plaintext;

  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypt a value produced by encrypt().
 * If the value doesn't have the `enc:` prefix, returns it as-is (backward compat for plaintext).
 */
export function decrypt(value: string): string {
  if (!value || !value.startsWith(PREFIX)) return value;

  const key = getKey();
  const parts = value.slice(PREFIX.length).split(':');
  if (parts.length !== 3) return value;

  const iv = Buffer.from(parts[0], 'base64');
  const authTag = Buffer.from(parts[1], 'base64');
  const ciphertext = Buffer.from(parts[2], 'base64');

  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  return decrypted.toString('utf8');
}

/** Check whether a value is already encrypted */
export function isEncrypted(value: string): boolean {
  return !!value && value.startsWith(PREFIX);
}
