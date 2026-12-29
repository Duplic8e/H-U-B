import { extract } from '../read/extract';
import { readableName, suggest, uniqueName } from '../read/classify';
import type { Repo } from './repo';
import type { Doc } from './types';

/** GitHub refuses much bigger ones, and a phone struggles to encrypt them in memory. */
export const MAX_BYTES = 25 * 1024 * 1024;
/** Enough of the text for search, without making the synced list heavy. */
const TEXT = 6000;

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Saves a file, then reads it to sort and name it. It is safe in the vault before the reading starts, so a
 *  document that cannot be read, or an app closed halfway, never loses it. */
export async function importFile(repo: Repo, file: File, read: typeof extract = extract, now = new Date()): Promise<Doc> {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is over 25 MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : 'application/octet-stream');
  const saved = await repo.add(bytes, { name: readableName(file.name) ?? 'New document', category: 'Other', fileName: file.name, mime, size: file.size, addedAt: now.toISOString() });
  const { text, title } = await read(bytes, mime, file.name);
  const { name, ...rest } = suggest({ text, title, fileName: file.name }, localDay(now));
  const docs = await repo.list();
  const current = docs.find((d) => d.id === saved.id);
  if (!current) return saved; // deleted meanwhile
  const kept = text.replace(/\s+/g, ' ').trim().slice(0, TEXT) || undefined;
  // Edited by hand while it was being read: those details stay.
  if (current.updatedAt !== saved.updatedAt) return repo.update(current, { text: kept });
  return repo.update(current, { ...rest, text: kept, name: uniqueName(name, docs.filter((d) => d.id !== saved.id).map((d) => d.name)) });
}
