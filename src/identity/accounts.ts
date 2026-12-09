import { db, type LocalProfile, type StoredAccount } from '../db/database';
import { pickRandomAvatarColor } from './profile';
import { pickRandomAnimalId } from './animals';

/**
 * Local accounts.
 *
 * Accounts live only in this browser's IndexedDB. There is no paid server and no
 * central database: the account keeps your name, photo, animal icon and theme so
 * that signing in again restores them. Nothing leaves the device.
 */

export const MIN_PIN_LENGTH = 4;
export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 24;
const SESSION_KEY = 'straytext.session';
const PBKDF2_ITERATIONS = 120_000;

export type AccountResult =
  | { ok: true; account: StoredAccount }
  | { ok: false; error: string };

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const name = normalizeUsername(raw);
  if (name.length < MIN_USERNAME_LENGTH) {
    return `Use at least ${MIN_USERNAME_LENGTH} characters for the name.`;
  }
  if (name.length > MAX_USERNAME_LENGTH) {
    return `Use ${MAX_USERNAME_LENGTH} characters or fewer.`;
  }
  if (!/^[a-z0-9._-]+$/.test(name)) {
    return 'Use only letters, numbers, dots, dashes or underscores.';
  }
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function makeSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

/** Small fallback for browsers without SubtleCrypto (plain http on a LAN IP). */
function fallbackHash(pin: string, salt: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  const input = `${salt}:${pin}`;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `fnv:${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

async function derivePinHash(pin: string, salt: string, iterations: number): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return fallbackHash(pin, salt);
  }
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(pin),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: base64ToBytes(salt), iterations, hash: 'SHA-256' },
      key,
      256
    );
    return bytesToBase64(new Uint8Array(bits));
  } catch {
    return fallbackHash(pin, salt);
  }
}

export async function getAccount(username: string): Promise<StoredAccount | undefined> {
  return db.accounts.get(normalizeUsername(username));
}

export async function createAccount(params: {
  username: string;
  pin: string;
}): Promise<AccountResult> {
  const username = normalizeUsername(params.username);
  const usernameError = validateUsername(username);
  if (usernameError) return { ok: false, error: usernameError };
  if (params.pin.length < MIN_PIN_LENGTH) {
    return { ok: false, error: `Use at least ${MIN_PIN_LENGTH} characters for the PIN.` };
  }

  const existing = await db.accounts.get(username);
  if (existing) {
    return { ok: false, error: 'That name is already used on this device. Sign in instead.' };
  }

  const salt = makeSalt();
  const iterations = typeof crypto !== 'undefined' && crypto.subtle ? PBKDF2_ITERATIONS : 0;
  const now = Date.now();
  const account: StoredAccount = {
    username,
    displayName: username,
    salt,
    pinHash: await derivePinHash(params.pin, salt, iterations),
    iterations,
    avatarColor: pickRandomAvatarColor(),
    animalId: pickRandomAnimalId(),
    theme: 'system',
    createdAt: now,
    lastLoginAt: now,
  };

  await db.accounts.put(account);
  return { ok: true, account };
}

export async function verifyAccount(
  username: string,
  pin: string
): Promise<{ ok: true; account: StoredAccount } | { ok: false; error: string }> {
  const normalized = normalizeUsername(username);
  const account = await db.accounts.get(normalized);
  if (!account) {
    return { ok: false, error: 'No account with that name on this device.' };
  }
  const candidate = await derivePinHash(pin, account.salt, account.iterations);
  if (candidate !== account.pinHash) {
    return { ok: false, error: 'Wrong PIN. Try again.' };
  }
  const updated: StoredAccount = { ...account, lastLoginAt: Date.now() };
  await db.accounts.put(updated);
  return { ok: true, account: updated };
}

/** Write the current profile into its account so a later sign-in restores it. */
export async function saveProfileToAccount(profile: LocalProfile): Promise<void> {
  if (!profile.accountUsername) return;
  const account = await db.accounts.get(profile.accountUsername);
  if (!account) return;
  await db.accounts.put({
    ...account,
    displayName: profile.displayName,
    avatarColor: profile.avatarColor,
    animalId: profile.animalId,
    avatarDataUrl: profile.avatarDataUrl,
    theme: profile.theme,
    lastLoginAt: Date.now(),
  });
}

export function rememberSession(username: string | null): void {
  try {
    if (username) {
      window.localStorage.setItem(SESSION_KEY, normalizeUsername(username));
    } else {
      window.localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // localStorage can be blocked; the session then lasts for this tab only.
  }
}

export function readSession(): string | null {
  try {
    return window.localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}
