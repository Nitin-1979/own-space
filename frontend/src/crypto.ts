// Password-based locking using the Web Crypto API.
//
// A category "password" never leaves the browser and is never stored. We derive
// an AES-GCM key from it via PBKDF2 (with a per-category random salt), use that
// key to encrypt the text content of entries in the category, and store a small
// "key check" token (a known string encrypted with the key) so we can verify a
// typed password without storing it.

const MARKER = 'enc:v1:'
const CHECK_TOKEN = 'own-space-unlock-check'
const PBKDF2_ITERATIONS = 200_000

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64)
  const bytes = new Uint8Array(new ArrayBuffer(s.length))
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i)
  return bytes
}

export function generateSalt(): string {
  return toB64(crypto.getRandomValues(new Uint8Array(16)))
}

export async function deriveKey(password: string, saltB64: string): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: fromB64(saltB64),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function isLocked(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(MARKER)
}

export async function encrypt(plaintext: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext),
  )
  return `${MARKER}${toB64(iv)}:${toB64(ct)}`
}

export async function decrypt(value: string, key: CryptoKey): Promise<string> {
  if (!isLocked(value)) return value
  const [ivB64, ctB64] = value.slice(MARKER.length).split(':')
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(ivB64) },
    key,
    fromB64(ctB64),
  )
  return new TextDecoder().decode(plain)
}

// Produce the verifier token stored on the category at password-set time.
export async function makeKeyCheck(key: CryptoKey): Promise<string> {
  return encrypt(CHECK_TOKEN, key)
}

// Verify a derived key against a stored key_check token.
export async function verifyKey(key: CryptoKey, keyCheck: string): Promise<boolean> {
  try {
    return (await decrypt(keyCheck, key)) === CHECK_TOKEN
  } catch {
    return false
  }
}
