import { useSyncExternalStore } from 'preact/compat';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useApp } from '../context';
import { importFile } from '../data/importer';
import { LockedError } from '../data/repo';
import { expiring, search } from '../data/search';
import type { Doc, DocRow } from '../data/types';
import { CATEGORIES, type Category } from '../read/classify';
import { isImage } from '../read/extract';
import { Header, Icon, showDate, useLive } from '../ui/kit';

/** Every document, opened, and again whenever one changes. */
export function useDocs(): Doc[] | undefined {
  const { repo } = useApp();
  const rows = useLive<DocRow[]>(() => repo.db.docs.toArray());
  const [docs, setDocs] = useState<Doc[]>();
  useEffect(() => {
    if (!rows) return;
    let current = true;
    repo.decryptRows(rows).then((d) => { if (current) setDocs(d); }, (e) => { if (!(e instanceof LockedError)) console.error('Reading the vault failed', e); });
    return () => { current = false; };
  }, [rows]);
  return docs;
}

function DocItem({ doc, today }: { doc: Doc; today: string }) {
  const expired = doc.expiresOn && doc.expiresOn < today;
  return (
    <li>
      <a class="row" href={`#/doc/${doc.id}`}>
        <span class="doc-icon"><Icon name={isImage(doc.mime) ? 'image' : 'file'} /></span>
        <span class="row-main">
          <span class="row-title wrap">{doc.name}</span>
          <span class={`row-sub${expired ? ' expired' : ''}`}>
            {doc.expiresOn ? `${expired ? 'Expired' : 'Expires'} ${showDate(doc.expiresOn)}` : doc.date ? showDate(doc.date) : `Added ${showDate(doc.addedAt.slice(0, 10))}`}
          </span>
        </span>
        <Icon name="chevron" class="chev" />
      </a>
    </li>
  );
}

const Section = ({ label, docs, today }: { label: string; docs: Doc[]; today: string }) => (
  <section aria-label={label}>
    <h2 class="section-label">{label}</h2>
    <ul class="list" role="list">{docs.map((d) => <DocItem key={d.id} doc={d} today={today} />)}</ul>
  </section>
);

export function List() {
  const { repo, sync, toast, edit } = useApp();
  const docs = useDocs();
  const status = useSyncExternalStore(sync.subscribe, sync.getStatus);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [reading, setReading] = useState<{ done: number; of: number } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  const byCategory = useMemo(() => {
    const newest = [...(docs ?? [])].sort((a, b) => (b.date ?? b.addedAt).localeCompare(a.date ?? a.addedAt));
    return CATEGORIES.map((c) => ({ category: c, docs: newest.filter((d) => d.category === c) })).filter((g) => g.docs.length);
  }, [docs]);

  const add = async (files: File[]) => {
    if (!files.length) return;
    const saved: Doc[] = [];
    const failed: string[] = [];
    for (const [i, file] of files.entries()) {
      setReading({ done: i, of: files.length });
      try { saved.push(await importFile(repo, file)); } catch (e) {
        console.error('Adding a document failed', e);
        failed.push(e instanceof LockedError ? 'The vault locked before everything was added.' : e instanceof Error && /over 25 MB/.test(e.message) ? e.message : `${file.name} could not be added.`);
      }
    }
    setReading(null);
    if (failed.length) toast({ message: [...new Set(failed)].join(' ') });
    else if (saved.length === 1) toast({ message: `Saved in ${saved[0]!.category} as ${saved[0]!.name}`, action: { label: 'Edit', run: () => edit(saved[0]!) } });
    else toast({ message: `${saved.length} documents sorted and named` });
  };

  const active = byCategory.some((g) => g.category === category) ? category : null;
  const searching = query.trim() !== '';
  const found = searching ? search((docs ?? []).filter((d) => !active || d.category === active), query) : [];
  const soon = searching || active ? [] : expiring(docs ?? [], now);

  return (
    <>
      <Header title="Vault" actions={<>
        <button type="button" class="icon-btn" aria-label="Lock" onClick={() => repo.lock()}><Icon name="lock" /></button>
        <a class="icon-btn" href="#/settings" aria-label="Settings"><Icon name="gear" /></a>
      </>} />
      <main class="page">
        {!!docs?.length && (
          <>
            <input class="input search" type="search" placeholder="Search names and contents" aria-label="Search" autocomplete="off" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
            <div class="cat-row" role="group" aria-label="Categories">
              <button type="button" class="chip" aria-pressed={!active} onClick={() => setCategory(null)}>All <span class="chip-count">{docs.length}</span></button>
              {byCategory.map((g) => <button type="button" class="chip" key={g.category} aria-pressed={active === g.category} onClick={() => setCategory(g.category)}>{g.category} <span class="chip-count">{g.docs.length}</span></button>)}
            </div>
          </>
        )}
        {reading && <p class="status-line" role="status">Reading and sorting{reading.of > 1 ? ` ${reading.done + 1} of ${reading.of}` : ''}… It is already saved.</p>}
        {status.state === 'error' && <p class="status-line error" role="status">Not backed up: {status.message}</p>}
        {status.state === 'off' && <p class="status-line error" role="status">Not backed up: connect the cloud in Hub settings.</p>}
        {docs?.length === 0 && !reading && <div class="empty"><p>Add a PDF or a photo of a document. Vault reads it on this phone, names it and files it.</p></div>}
        {searching ? (
          found.length ? <Section label={`${found.length} found`} docs={found} today={today} /> : <p class="empty">Nothing matches “{query.trim()}”.</p>
        ) : (
          <>
            {!!soon.length && <Section label="Expiring" docs={soon} today={today} />}
            {byCategory.filter((g) => !active || g.category === active).map((g) => <Section key={g.category} label={g.category} docs={g.docs} today={today} />)}
          </>
        )}
      </main>
      <div class="actions">
        <button type="button" class="btn primary block" disabled={reading !== null} onClick={() => picker.current?.click()}><Icon name="plus" />Add documents</button>
        {/* Naming JPEG and not HEIC makes the iPhone convert its photos, so they open anywhere. */}
        <input ref={picker} type="file" multiple hidden aria-label="Documents to add" accept="application/pdf,.pdf,image/jpeg,image/png,text/plain,.doc,.docx,.xls,.xlsx"
          onChange={(e) => { const files = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; void add(files); }} />
      </div>
    </>
  );
}
