import type { Repo } from '../data/repo';
import type { DocRow, VaultKeys } from '../data/types';
import { GitHub, SyncError, type CloudConfig, type Payload } from './github';

export const HUB_CLOUD_KEY = 'hub-cloud';
/** The Hub home page, set by the Hub build. */
export const HUB_URL: string | undefined = import.meta.env.VITE_HUB_URL || undefined;

export function readHubConfig(): CloudConfig | null {
  try {
    const p = JSON.parse(globalThis.localStorage?.getItem(HUB_CLOUD_KEY) ?? 'null') as Partial<CloudConfig> | null;
    if (!p || typeof p.owner !== 'string' || typeof p.repo !== 'string' || typeof p.token !== 'string' || !p.owner || !p.repo || !p.token) return null;
    return { owner: p.owner, repo: p.repo, token: p.token };
  } catch {
    return null;
  }
}

export interface SyncStatus {
  state: 'off' | 'idle' | 'syncing' | 'pending' | 'error';
  lastSyncedAt?: string;
  message?: string;
}

const canonical = (keys: VaultKeys, docs: DocRow[]) => JSON.stringify([keys.vaultId, keys.updatedAt, docs.map((d) => `${d.id} ${d.updatedAt}`).sort()]);
const KEY_LAST = 'sync.lastSyncedAt';

/**
 * Keeps this phone and `vault/` in the Hub's data repo in step. It only handles encrypted data and needs no
 * passphrase, so Sync all on the Hub works while the vault is locked. Documents are merged by id (newest edit
 * wins). Files go up before the list that names them, so the list never points at a missing file.
 */
export class VaultSync {
  private status: SyncStatus = { state: 'off' };
  private listeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private filling = false;

  constructor(
    private readonly repo: Repo,
    private readonly deps: { config?: () => CloudConfig | null; makeGitHub?: (c: CloudConfig) => GitHub; debounceMs?: number } = {},
  ) {}

  private config() { return (this.deps.config ?? readHubConfig)(); }
  private github(config: CloudConfig) { return this.deps.makeGitHub?.(config) ?? new GitHub(config); }

  getStatus = (): SyncStatus => this.status;
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  private set(next: SyncStatus) { this.status = next; this.listeners.forEach((l) => l()); }

  async start(): Promise<() => void> {
    const last = (await this.repo.db.kv.get(KEY_LAST))?.value as string | undefined;
    this.set(this.config() ? { state: 'idle', lastSyncedAt: last } : { state: 'off' });
    const offChange = this.repo.onLocalChange(() => this.schedule());
    const sync = () => void this.syncNow().then(() => this.fill());
    const onVisible = () => { if (document.visibilityState === 'visible') sync(); else if (this.status.state === 'pending') void this.syncNow(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', sync);
    sync();
    return () => {
      offChange();
      clearTimeout(this.timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', sync);
    };
  }

  private schedule() {
    if (!this.config()) return;
    if (this.status.state !== 'syncing') this.set({ ...this.status, state: 'pending' });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), this.deps.debounceMs ?? 3000);
  }

  syncNow(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      try {
        do { this.again = false; await this.run(); } while (this.again);
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  /** Another app may commit to the same repo at the same moment, which GitHub refuses. */
  private async retry(work: () => Promise<void>): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try { return await work(); } catch (e) {
        if (!(e instanceof SyncError) || e.kind !== 'conflict' || attempt >= 3) throw e;
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
      }
    }
  }

  private async run() {
    const config = this.config();
    if (!config) { this.set({ state: 'off' }); return; }
    clearTimeout(this.timer);
    this.set({ ...this.status, state: 'syncing' });
    const gh = this.github(config);
    try {
      if (!(await gh.isPrivate())) throw new SyncError('public_repo', 'The Hub data repo is public. Use a private repo.');
      let remote = await gh.pull();
      await this.merge(remote.payload);
      if (await this.repo.getKeys()) {
        const refused = await this.uploadFiles(gh);
        for (let attempt = 0; ; attempt++) {
          const keys = (await this.repo.getKeys())!;
          const docs = await this.repo.db.docs.toArray();
          // A document added since the uploads waits for the next round, which its own change has asked for.
          const waiting = new Set(await this.repo.db.files.where('uploaded').equals(0).primaryKeys());
          const ready = docs.filter((d) => !waiting.has(d.id));
          if (!remote.payload || canonical(remote.payload.keys, remote.payload.docs) !== canonical(keys, ready)) {
            const payload: Payload = { app: 'vault', version: 1, syncedAt: new Date().toISOString(), keys, docs: ready };
            try {
              await gh.push(payload, remote.sha);
            } catch (e) {
              if (e instanceof SyncError && (e.kind === 'conflict' || e.kind === 'exists') && attempt < 3) {
                remote = await gh.pull();
                await this.merge(remote.payload);
                continue;
              }
              throw e;
            }
          }
          if (waiting.size && !refused) this.again = true;
          break;
        }
        // Last, so a file is only removed once every phone is told it is deleted.
        for (const id of await this.repo.filesToDelete()) {
          await this.retry(() => gh.deleteFile(id));
          await this.repo.markDeleted(id);
        }
        if (refused) throw refused;
      }
      const at = new Date().toISOString();
      await this.repo.db.kv.put({ key: KEY_LAST, value: at });
      this.set({ state: 'idle', lastSyncedAt: at });
    } catch (e) {
      if (!(e instanceof SyncError)) console.error('Vault sync failed', e);
      this.again = false;
      this.set({ state: 'error', message: e instanceof SyncError ? e.message : 'Sync failed.', lastSyncedAt: this.status.lastSyncedAt });
    }
  }

  private async merge(payload: Payload | null): Promise<void> {
    if (!payload) return;
    const mine = await this.repo.getKeys();
    if (mine && mine.vaultId !== payload.keys.vaultId) throw new SyncError('other_vault', 'The cloud holds a different vault from the one on this phone.');
    if (!mine || payload.keys.updatedAt > mine.updatedAt) await this.repo.takeKeys(payload.keys);
    await this.repo.mergeRows(payload.docs);
  }

  /** Uploads what is waiting. A file GitHub refuses is returned as an error, and does not hold up the others. */
  private async uploadFiles(gh: GitHub): Promise<SyncError | null> {
    let refused: SyncError | null = null;
    for (const id of await this.repo.db.files.where('uploaded').equals(0).primaryKeys()) {
      const row = await this.repo.db.files.get(id);
      if (!row) continue;
      try {
        await this.retry(() => gh.uploadFile(id, row.data));
      } catch (e) {
        // Already there: an earlier upload arrived but its answer was lost. Ids are random, so it is this file.
        if (!(e instanceof SyncError) || (e.kind !== 'exists' && e.kind !== 'other')) throw e;
        if (e.kind === 'other') { refused = new SyncError('other', `A document could not be uploaded. ${e.message}`); continue; }
      }
      await this.repo.db.files.update(id, { uploaded: 1 });
    }
    return refused;
  }

  /** Gets one document from the cloud. */
  async download(id: string): Promise<void> {
    const config = this.config();
    if (!config) throw new SyncError('other', 'This document is in the cloud. Connect it in Hub settings.');
    await this.repo.saveDownloaded(id, await this.github(config).downloadFile(id));
  }

  /** Brings every document onto this phone, one at a time, so they open without a connection. */
  private async fill(): Promise<void> {
    if (this.filling || !this.config()) return;
    this.filling = true;
    try {
      for (const id of await this.repo.missingFiles()) await this.download(id);
    } catch {
      // Each document is also fetched when it is opened, which says what went wrong.
    } finally {
      this.filling = false;
    }
  }
}
