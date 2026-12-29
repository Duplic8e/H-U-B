import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { liveQuery } from 'dexie';
import { HUB_URL } from '../sync/sync';

/** Subscribes to a Dexie query; `undefined` until the first result. */
export function useLive<T>(query: () => Promise<T>): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: (e) => console.error('liveQuery failed', e) });
    return () => sub.unsubscribe();
  }, []);
  return value;
}

const PATHS = {
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
  hub: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  back: <path d="M15 18l-6-6 6-6" />,
  chevron: <path d="M9 18l6-6-6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  x: <path d="M18 6L6 18M6 6l12 12" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2.5" /><path d="M8 11V7.5a4 4 0 018 0V11" /></>,
  pencil: <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19l-4 1z" />,
  share: <path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1" />,
  file: <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6" />,
  image: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="M21 16l-5-5-8 8" /></>,
} as const;

export function Icon({ name, class: cls = 'ico' }: { name: keyof typeof PATHS; class?: string }) {
  return <svg viewBox="0 0 24 24" class={cls} aria-hidden="true">{PATHS[name]}</svg>;
}

export function HubButton() {
  if (!HUB_URL) return null;
  return <a class="hub-btn" href={HUB_URL} aria-label="Back to Hub"><Icon name="hub" class="" />Hub</a>;
}

export function Header({ title, back, actions }: { title: string; back?: { href: string; label: string }; actions?: ComponentChildren }) {
  return (
    <header class="header">
      {back && <div class="header-inner back-row"><a class="back" href={back.href}><Icon name="back" />{back.label}</a></div>}
      <div class="header-inner">
        {!back && <HubButton />}
        <h1>{title}</h1>
        {actions}
      </div>
    </header>
  );
}

/** Bottom sheet with a title, closed by the scrim, the X or Escape. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div class="scrim" onClick={onClose}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div class="sheet-head">
          <h2>{title}</h2>
          <button type="button" class="icon-btn" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const showDate = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });

/** Hands a file to the iPhone's share sheet, or downloads it where there is none. */
export async function handOver(file: File): Promise<void> {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) throw e; }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
