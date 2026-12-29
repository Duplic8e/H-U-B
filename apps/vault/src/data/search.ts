import type { Doc } from './types';

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Documents holding every word typed, with a match in the name first. */
export function search(docs: Doc[], query: string): Doc[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return docs;
  const scored = docs.flatMap((doc) => {
    const name = plain(doc.name);
    const all = plain([doc.name, doc.category, doc.date, doc.expiresOn, doc.fileName, doc.text].filter(Boolean).join(' '));
    if (!words.every((w) => all.includes(w))) return [];
    return [{ doc, score: words.filter((w) => name.includes(w)).length }];
  });
  return scored.sort((a, b) => b.score - a.score).map((s) => s.doc);
}

const DAY = 86_400_000;
/** Documents that have expired or will within `days`, soonest first. */
export function expiring(docs: Doc[], now: Date, days = 90): Doc[] {
  const limit = new Date(now.getTime() + days * DAY).toISOString().slice(0, 10);
  return docs.filter((d) => d.expiresOn && d.expiresOn <= limit).sort((a, b) => a.expiresOn!.localeCompare(b.expiresOn!));
}
