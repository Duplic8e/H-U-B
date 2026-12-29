import { useState } from 'preact/hooks';
import { useApp } from '../context';
import type { Doc } from '../data/types';
import { CATEGORIES, type Category } from '../read/classify';
import { Sheet } from '../ui/kit';

export function EditSheet({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const { repo, toast } = useApp();
  const [sure, setSure] = useState(false);

  const save = async (e: SubmitEvent) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    const text = (k: string) => String(data.get(k) ?? '').trim();
    await repo.update(doc, { name: text('name') || doc.name, category: text('category') as Category, date: text('date') || undefined, expiresOn: text('expiresOn') || undefined });
    onClose();
  };
  const remove = async () => {
    if (!sure) return setSure(true);
    await repo.remove(doc);
    onClose();
    if (location.hash.startsWith('#/doc/')) location.hash = '#/';
    toast({ message: 'Deleted' });
  };

  return (
    <Sheet title="Document details" onClose={onClose}>
      <form onSubmit={(e) => void save(e)}>
        <label class="field"><span>Name</span><input class="input" name="name" defaultValue={doc.name} autocomplete="off" /></label>
        <label class="field"><span>Category</span>
          <select class="input" name="category" defaultValue={doc.category}>{CATEGORIES.map((c) => <option key={c} value={c} selected={c === doc.category}>{c}</option>)}</select>
        </label>
        <label class="field"><span>Date on the document</span><input class="input" type="date" name="date" defaultValue={doc.date} /></label>
        <label class="field"><span>Expires</span><input class="input" type="date" name="expiresOn" defaultValue={doc.expiresOn} /></label>
        <p class="muted small">Added as {doc.fileName}</p>
        <div class="sheet-actions">
          <button type="submit" class="btn primary block">Save</button>
          <button type="button" class="btn danger block" onClick={() => void remove()}>{sure ? 'Tap again to delete for good' : 'Delete document'}</button>
        </div>
      </form>
    </Sheet>
  );
}
