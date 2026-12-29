import type { LockedKey, VaultKeys } from './data/types';

/**
 * Everything the vault stores or uploads goes through here.
 *
 * A random master key encrypts every document and its details (AES-256-GCM). The master key is stored only in
 * locked form, under a key made from the passphrase and under one made from the recovery code (PBKDF2). The
 * passphrase, the recovery code and the open master key are never written anywhere.
 */
const ITERATIONS = 1_000_000;
const IV = 12;

export class WrongSecretError extends Error { override name = 'WrongSecretError'; }

type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;
const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));

export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function fromBase64(text: string): Bytes {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function newId(): string {
  return [...random(16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** `label` ties the result to its place, so one encrypted item cannot be passed off as another. */
export async function encrypt(key: CryptoKey, data: Bytes, label: string): Promise<Bytes> {
  const iv = random(IV);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(label) }, key, data));
  const out = new Uint8Array(IV + sealed.length);
  out.set(iv);
  out.set(sealed, IV);
  return out;
}

export async function decrypt(key: CryptoKey, data: Bytes, label: string): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, IV), additionalData: utf8(label) }, key, data.subarray(IV)));
}

async function stretch(secret: string, salt: Bytes, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', utf8(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function lock(master: Bytes, secret: string, vaultId: string, kind: 'passphrase' | 'recovery', iterations: number): Promise<LockedKey> {
  const salt = random(16);
  return { salt: toBase64(salt), data: toBase64(await encrypt(await stretch(secret, salt, iterations), master, `${vaultId}:key:${kind}`)) };
}

const importMaster = (raw: Bytes) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
/** The same phrase typed on two keyboards can differ in bytes; this makes it one. */
const cleanPassphrase = (p: string) => p.normalize('NFKC');

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** 130 random bits in letters that are hard to mix up, in groups of five. */
export function newRecoveryCode(): string {
  const chars = [...random(26)].map((b) => ALPHABET[b & 31]!).join('');
  return chars.match(/.{1,5}/g)!.join('-');
}
export const cleanRecoveryCode = (code: string) => code.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

export async function createKeys(passphrase: string, recoveryCode: string, iterations = ITERATIONS): Promise<{ keys: VaultKeys; key: CryptoKey }> {
  const master = random(32);
  const vaultId = newId();
  const keys: VaultKeys = {
    vaultId, iterations, updatedAt: new Date().toISOString(),
    passphrase: await lock(master, cleanPassphrase(passphrase), vaultId, 'passphrase', iterations),
    recovery: await lock(master, cleanRecoveryCode(recoveryCode), vaultId, 'recovery', iterations),
  };
  return { keys, key: await importMaster(master) };
}

export type Secret = { passphrase: string } | { recoveryCode: string };

async function openMaster(keys: VaultKeys, secret: Secret): Promise<Bytes> {
  const [kind, text] = 'passphrase' in secret ? (['passphrase', cleanPassphrase(secret.passphrase)] as const) : (['recovery', cleanRecoveryCode(secret.recoveryCode)] as const);
  const box = keys[kind];
  const wrapping = await stretch(text, fromBase64(box.salt), keys.iterations);
  try {
    return await decrypt(wrapping, fromBase64(box.data), `${keys.vaultId}:key:${kind}`);
  } catch {
    throw new WrongSecretError(kind === 'passphrase' ? 'That passphrase is not right.' : 'That recovery code is not right.');
  }
}

export const openKeys = async (keys: VaultKeys, secret: Secret): Promise<CryptoKey> => importMaster(await openMaster(keys, secret));

/** Locks the same master key with a new passphrase, so no document has to be encrypted again. */
export async function changePassphrase(keys: VaultKeys, secret: Secret, next: string): Promise<{ keys: VaultKeys; key: CryptoKey }> {
  const master = await openMaster(keys, secret);
  return {
    keys: { ...keys, updatedAt: new Date().toISOString(), passphrase: await lock(master, cleanPassphrase(next), keys.vaultId, 'passphrase', keys.iterations) },
    key: await importMaster(master),
  };
}
