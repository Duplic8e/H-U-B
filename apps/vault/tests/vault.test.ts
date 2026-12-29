import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { changePassphrase, cleanRecoveryCode, createKeys, newRecoveryCode, openKeys, WrongSecretError } from '../src/crypto';
import { VaultDB } from '../src/data/db';
import { importFile } from '../src/data/importer';
import { LockedError, Repo } from '../src/data/repo';
import { expiring, search } from '../src/data/search';
import type { DocMeta } from '../src/data/types';
import { SyncError, type GitHub, type Payload } from '../src/sync/github';
import { VaultSync } from '../src/sync/sync';

const ROUNDS = 1000; // the real count is only slow, not different
const PASS = 'correct horse battery';
const CODE = newRecoveryCode();
const bytes = (s: string) => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;
const meta = (over: Partial<DocMeta> = {}): DocMeta => ({ name: 'Passport, Sam', category: 'ID', fileName: 'p.pdf', mime: 'application/pdf', size: 3, addedAt: '2026-12-29T00:00:00Z', ...over });
let n = 0;
const phone = () => new Repo(new VaultDB(`vault-test-${n++}`));

/** The cloud as the sync sees it. */
class Cloud {
  payload: Payload | null = null; sha = 0; files = new Map<string, ArrayBuffer>(); isPublic = false; log: string[] = [];
  /** Runs once just before the next push, as another phone would. */
  before: (() => void) | null = null;
  github = () => ({
    isPrivate: async () => !this.isPublic,
    pull: async () => ({ sha: this.payload ? String(this.sha) : null, payload: structuredClone(this.payload) }),
    push: async (p: Payload, sha: string | null) => {
      this.before?.(); this.before = null;
      if ((this.payload ? String(this.sha) : null) !== sha) throw new SyncError('conflict', 'changed');
      this.payload = structuredClone(p); this.sha++; this.log.push('list');
    },
    uploadFile: async (id: string, d: ArrayBuffer) => { if (this.files.has(id)) throw new SyncError('exists', 'there'); this.files.set(id, d); this.log.push('file'); },
    downloadFile: async (id: string) => { const f = this.files.get(id); if (!f) throw new SyncError('not_found', 'none'); return f; },
    deleteFile: async (id: string) => { this.files.delete(id); this.log.push('delete'); },
  }) as unknown as GitHub;
}
const syncOf = (repo: Repo, cloud: Cloud) => new VaultSync(repo, { config: () => ({ owner: 'o', repo: 'r', token: 't' }), makeGitHub: cloud.github });

async function open(repo: Repo) {
  const { keys, key } = await createKeys(PASS, CODE, ROUNDS);
  await repo.saveKeys(keys);
  repo.unlock(key, keys.vaultId);
  return keys;
}

describe('keys', () => {
  it('open with the passphrase or the recovery code, however it is typed, and nothing else', async () => {
    const { keys } = await createKeys(PASS, CODE, ROUNDS);
    await openKeys(keys, { passphrase: PASS });
    await openKeys(keys, { recoveryCode: ` ${CODE.toLowerCase().replace(/-/g, ' ')} ` });
    await expect(openKeys(keys, { passphrase: 'wrong' })).rejects.toBeInstanceOf(WrongSecretError);
    await expect(openKeys(keys, { recoveryCode: newRecoveryCode() })).rejects.toBeInstanceOf(WrongSecretError);
    expect(cleanRecoveryCode('oil-0')).toBe('0110');
    expect(CODE.replace(/-/g, '')).toHaveLength(26);
  });

  it('keep the documents when the passphrase changes', async () => {
    const repo = phone();
    const keys = await open(repo);
    const doc = await repo.add(bytes('abc'), meta());
    const next = await changePassphrase(keys, { recoveryCode: CODE }, 'a brand new phrase');
    await expect(openKeys(next.keys, { passphrase: PASS })).rejects.toBeInstanceOf(WrongSecretError);
    repo.lock();
    repo.unlock(await openKeys(next.keys, { passphrase: 'a brand new phrase' }), keys.vaultId);
    expect(new TextDecoder().decode((await repo.read(doc.id))!)).toBe('abc');
  });
});

describe('the vault on the phone', () => {
  let repo: Repo;
  beforeEach(async () => { repo = phone(); await open(repo); });

  it('stores nothing readable', async () => {
    const doc = await repo.add(bytes('SECRET-CONTENT'), meta({ text: 'SECRET-TEXT' }));
    const row = (await repo.db.docs.get(doc.id))!;
    const file = (await repo.db.files.get(doc.id))!;
    const everything = `${JSON.stringify(row)} ${atob(row.meta)} ${new TextDecoder('latin1').decode(file.data)} ${JSON.stringify(await repo.db.kv.toArray())}`;
    expect(everything).not.toMatch(/SECRET|Passport|p\.pdf|correct horse/);
    expect(everything).not.toContain(CODE);
  });

  it('gives nothing once locked', async () => {
    const doc = await repo.add(bytes('abc'), meta());
    repo.lock();
    await expect(repo.list()).rejects.toBeInstanceOf(LockedError);
    await expect(repo.read(doc.id)).rejects.toBeInstanceOf(LockedError);
  });

  it('refuses one document put in the place of another', async () => {
    const a = await repo.add(bytes('a'), meta());
    const b = await repo.add(bytes('b'), meta());
    await repo.db.files.put({ ...(await repo.db.files.get(a.id))!, id: b.id });
    await expect(repo.read(b.id)).rejects.toThrow();
  });

  it('names and files what is added, and keeps it when it cannot be read', async () => {
    const file = new File(['x'], 'scan1.pdf', { type: 'application/pdf' });
    const read = async () => ({ text: 'Notice of Assessment  Tax year 2025' });
    expect(await importFile(repo, file, read)).toMatchObject({ name: 'Notice of Assessment 2025', category: 'Taxes', text: 'Notice of Assessment Tax year 2025' });
    expect((await importFile(repo, file, read)).name).toBe('Notice of Assessment 2025 (2)');
    await expect(importFile(repo, file, async () => { throw new Error('boom'); })).rejects.toThrow();
    expect((await repo.list()).map((d) => d.name)).toContain('New document');
  });

  it('keeps a name typed while the document was being read', async () => {
    const doc = await importFile(repo, new File(['x'], 'scan1.pdf'), async () => {
      const [d] = await repo.list();
      await repo.update(d!, { name: 'Mine' });
      return { text: 'Notice of Assessment 2025' };
    });
    expect(doc).toMatchObject({ name: 'Mine', category: 'Other' });
  });

  it('finds by contents, ignoring accents, names first', async () => {
    await repo.add(bytes('1'), meta({ name: 'Lease 2026', text: 'the résidence on Main' }));
    await repo.add(bytes('2'), meta({ name: 'Residence card' }));
    const docs = await repo.list();
    expect(search(docs, 'residence').map((d) => d.name)).toEqual(['Residence card', 'Lease 2026']);
    expect(search(docs, 'main lease').map((d) => d.name)).toEqual(['Lease 2026']);
    expect(search(docs, 'nope')).toEqual([]);
  });

  it('lists what expires within 90 days, soonest first', async () => {
    for (const [name, expiresOn] of [['far', '2028-01-01'], ['soon', '2027-02-01'], ['past', '2026-01-01']] as const) await repo.add(bytes('x'), meta({ name, expiresOn }));
    expect(expiring(await repo.list(), new Date('2026-12-29')).map((d) => d.name)).toEqual(['past', 'soon']);
  });
});

describe('sync', () => {
  it('restores a new phone, which needs only the passphrase', async () => {
    const cloud = new Cloud();
    const a = phone();
    const keys = await open(a);
    const doc = await a.add(bytes('abc'), meta());
    a.lock(); // it works while locked
    await syncOf(a, cloud).syncNow();
    expect(cloud.log).toEqual(['file', 'list']);
    expect(JSON.stringify(cloud.payload)).not.toMatch(/Passport|p\.pdf/);

    const b = phone();
    const sync = syncOf(b, cloud);
    await sync.syncNow();
    b.unlock(await openKeys((await b.getKeys())!, { passphrase: PASS }), keys.vaultId);
    expect((await b.list())[0]!.name).toBe('Passport, Sam');
    expect(await b.read(doc.id)).toBeNull();
    await sync.download(doc.id);
    expect(new TextDecoder().decode((await b.read(doc.id))!)).toBe('abc');
  });

  it('does not write when nothing changed', async () => {
    const cloud = new Cloud(); const a = phone(); await open(a);
    await a.add(bytes('abc'), meta());
    const sync = syncOf(a, cloud);
    await sync.syncNow(); await sync.syncNow();
    expect(cloud.log).toEqual(['file', 'list']);
  });

  it('merges two phones, newest edit first, and removes deleted files everywhere', async () => {
    const cloud = new Cloud(); const a = phone(); const keys = await open(a);
    const one = await a.add(bytes('1'), meta({ name: 'One' }));
    const sa = syncOf(a, cloud); await sa.syncNow();
    const b = phone(); const sb = syncOf(b, cloud); await sb.syncNow();
    b.unlock(await openKeys(keys, { passphrase: PASS }), keys.vaultId);
    await b.add(bytes('2'), meta({ name: 'Two' }));
    await a.update(one, { name: 'One, renamed' });
    // The other phone writes in the middle of this one's sync.
    cloud.before = () => { cloud.sha++; };
    await sb.syncNow(); await sa.syncNow(); await sb.syncNow();
    expect(sa.getStatus().state).toBe('idle');
    for (const r of [a, b]) expect((await r.list()).map((d) => d.name).sort()).toEqual(['One, renamed', 'Two']);

    await b.remove((await b.list()).find((d) => d.id === one.id)!);
    await sb.syncNow(); await sa.syncNow();
    expect((await a.list()).map((d) => d.name)).toEqual(['Two']);
    expect(await a.read(one.id)).toBeNull();
    expect(cloud.files.has(one.id)).toBe(false);
  });

  it('treats a file that is already there as uploaded', async () => {
    const cloud = new Cloud(); const a = phone(); await open(a);
    const doc = await a.add(bytes('1'), meta());
    cloud.files.set(doc.id, new ArrayBuffer(1));
    const sync = syncOf(a, cloud); await sync.syncNow();
    expect(sync.getStatus().state).toBe('idle');
    expect(cloud.payload!.docs).toHaveLength(1);
  });

  it('backs up the rest when one file is refused, and says so', async () => {
    const cloud = new Cloud(); const a = phone(); await open(a);
    const bad = await a.add(bytes('1'), meta());
    await a.add(bytes('2'), meta());
    const gh = cloud.github();
    const upload = gh.uploadFile;
    gh.uploadFile = async (id, d) => { if (id === bad.id) throw new SyncError('other', 'GitHub returned an error (413).'); return upload(id, d); };
    const sync = new VaultSync(a, { config: () => ({ owner: 'o', repo: 'r', token: 't' }), makeGitHub: () => gh });
    await sync.syncNow();
    expect(sync.getStatus()).toMatchObject({ state: 'error', message: 'A document could not be uploaded. GitHub returned an error (413).' });
    expect(cloud.payload!.docs).toHaveLength(1);
  });

  it('stops at a public repo and at a different vault', async () => {
    const cloud = new Cloud(); const a = phone(); await open(a);
    await a.add(bytes('1'), meta());
    cloud.isPublic = true;
    const sync = syncOf(a, cloud); await sync.syncNow();
    expect(sync.getStatus()).toMatchObject({ state: 'error' });
    expect(cloud.log).toEqual([]);
    cloud.isPublic = false; await sync.syncNow();
    const other = phone(); await open(other);
    const so = syncOf(other, cloud); await so.syncNow();
    expect(so.getStatus().message).toMatch(/different vault/);
  });
});
