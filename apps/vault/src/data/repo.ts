import { decrypt, encrypt, fromBase64, newId, toBase64 } from '../crypto';
import { VaultDB } from './db';
import type { Doc, DocMeta, DocRow, VaultKeys } from './types';

export class LockedError extends Error { constructor() { super('The vault is locked.'); this.name = 'LockedError'; } }

const KEYS = 'keys';
/** Tombstones whose file has been removed from the cloud. */
const GONE = 'cloud.deleted';

/** The vault on this phone. Holds the open key in memory only: locking, closing or reloading the app drops it. */
export class Repo {
  private open: { key: CryptoKey; vaultId: string } | null = null;
  private cache = new Map<string, Doc>();
  private changeListeners = new Set<() => void>();
  private lockListeners = new Set<() => void>();

  constructor(readonly db = new VaultDB()) {}

  // ---- lock ----
  get unlocked(): boolean { return this.open !== null; }
  unlock(key: CryptoKey, vaultId: string): void { this.open = { key, vaultId }; this.lockListeners.forEach((l) => l()); }
  lock(): void { this.open = null; this.cache.clear(); this.lockListeners.forEach((l) => l()); }
  onLockChange = (l: () => void) => { this.lockListeners.add(l); return () => { this.lockListeners.delete(l); }; };
  isUnlocked = () => this.unlocked;
  private need() { if (!this.open) throw new LockedError(); return this.open; }

  async getKeys(): Promise<VaultKeys | undefined> { return (await this.db.kv.get(KEYS))?.value as VaultKeys | undefined; }
  async saveKeys(keys: VaultKeys): Promise<void> { await this.db.kv.put({ key: KEYS, value: keys }); this.changed(); }

  onLocalChange(l: () => void): () => void { this.changeListeners.add(l); return () => { this.changeListeners.delete(l); }; }
  private changed() { this.changeListeners.forEach((l) => l()); }

  // ---- documents ----
  async decryptRows(rows: DocRow[]): Promise<Doc[]> {
    const { key, vaultId } = this.need();
    const docs = await Promise.all(rows.filter((r) => !r.deletedAt).map(async (r) => {
      const known = this.cache.get(r.id);
      if (known?.updatedAt === r.updatedAt) return known;
      try {
        const meta = JSON.parse(new TextDecoder().decode(await decrypt(key, fromBase64(r.meta), `${vaultId}:meta:${r.id}`))) as DocMeta;
        const doc: Doc = { ...meta, id: r.id, updatedAt: r.updatedAt };
        if (this.open) this.cache.set(r.id, doc);
        return doc;
      } catch (e) {
        // One damaged entry must not hide the others.
        console.error('A document could not be read', e);
        return null;
      }
    }));
    return docs.filter((d): d is Doc => d !== null);
  }

  async list(): Promise<Doc[]> { return this.decryptRows(await this.db.docs.toArray()); }

  private async seal(id: string, meta: DocMeta): Promise<string> {
    const { key, vaultId } = this.need();
    return toBase64(await encrypt(key, new TextEncoder().encode(JSON.stringify(meta)) as Uint8Array<ArrayBuffer>, `${vaultId}:meta:${id}`));
  }

  async add(bytes: Uint8Array<ArrayBuffer>, meta: DocMeta): Promise<Doc> {
    const { key, vaultId } = this.need();
    const id = newId();
    const updatedAt = new Date().toISOString();
    const data = (await encrypt(key, bytes, `${vaultId}:file:${id}`)).buffer;
    const row: DocRow = { id, updatedAt, meta: await this.seal(id, meta) };
    await this.db.transaction('rw', this.db.docs, this.db.files, async () => {
      await this.db.files.put({ id, data, uploaded: 0 });
      await this.db.docs.put(row);
    });
    this.changed();
    return { ...meta, id, updatedAt };
  }

  async update(doc: Doc, patch: Partial<DocMeta>): Promise<Doc> {
    const { id, updatedAt: _, ...meta } = { ...doc, ...patch };
    // Always later than the version it replaces, even when that came from a phone whose clock is ahead.
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(doc.updatedAt) + 1)).toISOString();
    const sealed = await this.seal(id, meta);
    await this.db.docs.put({ id, updatedAt, meta: sealed });
    this.changed();
    return { ...meta, id, updatedAt };
  }

  async remove(doc: Doc): Promise<void> {
    const at = new Date(Math.max(Date.now(), Date.parse(doc.updatedAt) + 1)).toISOString();
    await this.db.transaction('rw', this.db.docs, this.db.files, async () => {
      await this.db.docs.put({ id: doc.id, updatedAt: at, deletedAt: at, meta: '' });
      await this.db.files.delete(doc.id);
    });
    this.cache.delete(doc.id);
    this.changed();
  }

  /** The document itself, or null when it is not on this phone yet. */
  async read(id: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const { key, vaultId } = this.need();
    const row = await this.db.files.get(id);
    return row ? decrypt(key, new Uint8Array(row.data), `${vaultId}:file:${id}`) : null;
  }

  // ---- sync, which only ever handles encrypted data and works while locked ----
  async mergeRows(rows: DocRow[]): Promise<void> {
    await this.db.transaction('rw', this.db.docs, this.db.files, async () => {
      for (const r of rows) {
        const mine = await this.db.docs.get(r.id);
        if (mine && mine.updatedAt >= r.updatedAt) continue;
        await this.db.docs.put({ id: r.id, updatedAt: r.updatedAt, meta: r.meta, ...(r.deletedAt ? { deletedAt: r.deletedAt } : {}) });
        if (r.deletedAt) await this.db.files.delete(r.id);
      }
    });
  }
  /** Keys that came from the cloud, saved without counting as a change made here. */
  async takeKeys(keys: VaultKeys): Promise<void> { await this.db.kv.put({ key: KEYS, value: keys }); }

  async missingFiles(): Promise<string[]> {
    const have = new Set(await this.db.files.toCollection().primaryKeys());
    return (await this.db.docs.toArray()).filter((d) => !d.deletedAt && !have.has(d.id)).map((d) => d.id);
  }
  async saveDownloaded(id: string, data: ArrayBuffer): Promise<void> {
    await this.db.transaction('rw', this.db.docs, this.db.files, async () => {
      const doc = await this.db.docs.get(id);
      if (doc && !doc.deletedAt) await this.db.files.put({ id, data, uploaded: 1 });
    });
  }
  async filesToDelete(): Promise<string[]> {
    const gone = new Set(((await this.db.kv.get(GONE))?.value as string[] | undefined) ?? []);
    return (await this.db.docs.toArray()).filter((d) => d.deletedAt && !gone.has(d.id)).map((d) => d.id);
  }
  async markDeleted(id: string): Promise<void> {
    const gone = ((await this.db.kv.get(GONE))?.value as string[] | undefined) ?? [];
    await this.db.kv.put({ key: GONE, value: [...gone, id] });
  }
}

let instance: Repo | undefined;
export const getRepo = () => (instance ??= new Repo());
