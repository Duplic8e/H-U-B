import { toBase64 } from '../crypto';
import type { DocRow, VaultKeys } from '../data/types';

export interface CloudConfig { owner: string; repo: string; token: string }

export class SyncError extends Error {
  readonly kind: 'auth' | 'not_found' | 'conflict' | 'exists' | 'network' | 'public_repo' | 'other_vault' | 'other';
  constructor(kind: SyncError['kind'], message: string) {
    super(message);
    this.kind = kind;
    this.name = 'SyncError';
  }
}

/** What `vault/data.json` holds. Every `meta` and both copies of the key are encrypted. */
export interface Payload { app: 'vault'; version: 1; syncedAt: string; keys: VaultKeys; docs: DocRow[] }

const API = 'https://api.github.com';
const FILE = 'vault/data.json';
const filePath = (id: string) => `vault/files/${id}`;
/** Says nothing about what changed, because commit messages are not encrypted. */
const MESSAGE = 'Vault sync';
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export function parsePayload(raw: unknown): Payload {
  const p = raw as Partial<Payload> | null;
  if (!p || p.app !== 'vault' || !Array.isArray(p.docs) || typeof p.keys?.vaultId !== 'string' || !p.keys.passphrase || !p.keys.recovery) throw new SyncError('other', 'The cloud data is damaged or not Vault data.');
  if ((p.version ?? 1) > 1) throw new SyncError('other', 'The cloud data was written by a newer Vault. Refresh the app.');
  return p as Payload;
}

/** GitHub contents API. The token only ever goes in the Authorization header. */
export class GitHub {
  constructor(private readonly config: CloudConfig, private readonly doFetch: Fetch = (i, init) => fetch(i, init)) {}

  private async request(path: string, init: RequestInit & { accept?: string } = {}): Promise<Response> {
    const { accept = 'application/vnd.github+json', ...rest } = init;
    const url = `${API}/repos/${encodeURIComponent(this.config.owner)}/${encodeURIComponent(this.config.repo)}${path}`;
    try {
      return await this.doFetch(url, { ...rest, cache: 'no-store', headers: { Authorization: `Bearer ${this.config.token}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' } });
    } catch {
      throw new SyncError('network', 'Could not reach GitHub.');
    }
  }

  private fail(res: Response): never {
    if (res.status === 401 || res.status === 403) throw new SyncError('auth', 'GitHub refused the Hub token. Update it in Hub settings.');
    if (res.status === 404) throw new SyncError('not_found', 'The data repo was not found.');
    if (res.status === 409) throw new SyncError('conflict', 'The cloud copy changed during sync.');
    if (res.status === 422) throw new SyncError('exists', 'The cloud copy changed during sync.');
    throw new SyncError('other', `GitHub returned an error (${res.status}).`);
  }

  async isPrivate(): Promise<boolean> {
    const res = await this.request('');
    if (!res.ok) this.fail(res);
    return ((await res.json()) as { private?: boolean }).private === true;
  }

  async pull(): Promise<{ sha: string | null; payload: Payload | null }> {
    // The sha first, so a write based on this read is rejected if the file changes meanwhile.
    const listing = await this.request('/contents/vault');
    if (listing.status === 404) return { sha: null, payload: null };
    if (!listing.ok) this.fail(listing);
    const entries = (await listing.json()) as Array<{ name: string; sha: string }>;
    const sha = Array.isArray(entries) ? (entries.find((e) => e.name === 'data.json')?.sha ?? null) : null;
    if (!sha) return { sha: null, payload: null };
    const res = await this.request(`/contents/${FILE}`, { accept: 'application/vnd.github.raw+json' });
    if (!res.ok) this.fail(res);
    let raw: unknown;
    try { raw = JSON.parse(await res.text()); } catch { throw new SyncError('other', 'The cloud data is damaged.'); }
    return { sha, payload: parsePayload(raw) };
  }

  private async put(path: string, bytes: Uint8Array, sha?: string | null): Promise<void> {
    const res = await this.request(`/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message: MESSAGE, content: toBase64(bytes), ...(sha ? { sha } : {}) }) });
    if (!res.ok) this.fail(res);
  }

  push = (payload: Payload, sha: string | null) => this.put(FILE, new TextEncoder().encode(JSON.stringify(payload)), sha);
  uploadFile = (id: string, data: ArrayBuffer) => this.put(filePath(id), new Uint8Array(data));

  async downloadFile(id: string): Promise<ArrayBuffer> {
    const res = await this.request(`/contents/${filePath(id)}`, { accept: 'application/vnd.github.raw+json' });
    if (res.status === 404) throw new SyncError('not_found', 'This document is not in the cloud yet. Open Vault on the phone it was added on.');
    if (!res.ok) this.fail(res);
    return res.arrayBuffer();
  }

  async deleteFile(id: string): Promise<void> {
    // The object form gives the sha of files over 1 MB too.
    const res = await this.request(`/contents/${filePath(id)}`, { accept: 'application/vnd.github.object+json' });
    if (res.status === 404) return;
    if (!res.ok) this.fail(res);
    const { sha } = (await res.json()) as { sha: string };
    const del = await this.request(`/contents/${filePath(id)}`, { method: 'DELETE', body: JSON.stringify({ message: MESSAGE, sha }) });
    if (!del.ok && del.status !== 404) this.fail(del);
  }
}
