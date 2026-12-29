import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp } from '../context';
import type { Doc } from '../data/types';
import { isImage, isPdf } from '../read/extract';
import { SyncError } from '../sync/github';
import { Icon, handOver } from '../ui/kit';
import { useDocs } from './List';
import type { PdfControls } from './pdfView';

/** The document's name with the ending its file had. */
export function fileNameFor(doc: Doc): string {
  const ending = doc.fileName.match(/\.[a-z0-9]{1,5}$/i)?.[0] ?? (isPdf(doc.mime) ? '.pdf' : '');
  return `${doc.name.replace(/[\\/:*?"<>|]/g, '-')}${ending}`;
}

export function Viewer({ id }: { id: string }) {
  const { repo, sync, toast, edit } = useApp();
  const docs = useDocs();
  const doc = docs?.find((d) => d.id === id);
  const [bytes, setBytes] = useState<Uint8Array<ArrayBuffer>>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        let data = await repo.read(id);
        if (!data) {
          await sync.download(id);
          data = await repo.read(id);
        }
        if (current) data ? setBytes(data) : setError('This document was deleted.');
      } catch (e) {
        if (!(e instanceof SyncError)) console.error('Opening a document failed', e);
        if (current) setError(e instanceof SyncError ? e.message : 'This document could not be opened.');
      }
    })();
    return () => { current = false; };
  }, [id]);

  const share = async () => {
    if (!doc || !bytes) return;
    try { await handOver(new File([bytes], fileNameFor(doc), { type: doc.mime })); } catch (e) {
      console.error('Sharing failed', e);
      toast({ message: 'Could not share this document.' });
    }
  };

  return (
    <div class="viewer">
      <header class="viewer-top">
        <a class="back" href="#/"><Icon name="back" />Vault</a>
        <h1>{doc?.name}</h1>
        <button type="button" class="icon-btn" aria-label="Share" disabled={!bytes || !doc} onClick={() => void share()}><Icon name="share" /></button>
        <button type="button" class="icon-btn" aria-label="Edit details" disabled={!doc} onClick={() => doc && edit(doc)}><Icon name="pencil" /></button>
      </header>
      {error || (docs && !doc) ? <div class="viewer-body"><div class="viewer-note" role="alert">{error ?? 'This document was deleted.'}</div></div>
        : !bytes || !doc ? <div class="viewer-body"><div class="viewer-note" role="status">Opening…</div></div>
          : isPdf(doc.mime, doc.fileName) ? <PdfPane bytes={bytes} />
            : isImage(doc.mime) ? <ImagePane bytes={bytes} mime={doc.mime} name={doc.name} />
              : /^text\//.test(doc.mime) ? <div class="viewer-body"><div class="viewer-scroll"><pre>{new TextDecoder().decode(bytes)}</pre></div></div>
                : <div class="viewer-body"><div class="viewer-note"><p>This kind of file opens in another app.</p><button type="button" class="btn primary" onClick={() => void share()}>Open in another app</button></div></div>}
    </div>
  );
}

function Bar({ label, onZoom }: { label: string; onZoom: (by: number) => void }) {
  return (
    <div class="viewer-bar">
      <button type="button" class="icon-btn" aria-label="Zoom out" onClick={() => onZoom(1 / 1.25)}><Icon name="minus" /></button>
      <output>{label}</output>
      <button type="button" class="icon-btn" aria-label="Zoom in" onClick={() => onZoom(1.25)}><Icon name="plus" /></button>
    </div>
  );
}

/** Calls back with how far two fingers moved apart since the last call, and the point between them. */
export function onPinch(el: HTMLElement, zoom: (factor: number, origin: [number, number]) => void): () => void {
  let last = 0;
  const spread = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
  const start = (e: TouchEvent) => { last = e.touches.length === 2 ? spread(e.touches) : 0; };
  const move = (e: TouchEvent) => {
    if (e.touches.length !== 2 || !last) return;
    e.preventDefault();
    const now = spread(e.touches);
    // Small steps are saved up, so the page is not laid out again for every pixel.
    if (Math.abs(now / last - 1) < 0.02) return;
    zoom(now / last, [(e.touches[0]!.clientX + e.touches[1]!.clientX) / 2, (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2]);
    last = now;
  };
  // Safari's own page zoom would move the toolbars off the screen.
  const gesture = (e: Event) => e.preventDefault();
  el.addEventListener('touchstart', start, { passive: true });
  el.addEventListener('touchmove', move, { passive: false });
  el.addEventListener('touchend', start, { passive: true });
  el.addEventListener('gesturestart', gesture);
  return () => {
    el.removeEventListener('touchstart', start);
    el.removeEventListener('touchmove', move);
    el.removeEventListener('touchend', start);
    el.removeEventListener('gesturestart', gesture);
  };
}

function PdfPane({ bytes }: { bytes: Uint8Array<ArrayBuffer> }) {
  const container = useRef<HTMLDivElement>(null);
  const controls = useRef<PdfControls | null>(null);
  const [page, setPage] = useState({ n: 1, of: 0 });
  const [state, setState] = useState<'opening' | 'open' | 'failed'>('opening');
  const [password, setPassword] = useState<{ wrong: boolean; give: (p: string) => void } | null>(null);

  useEffect(() => {
    let closed = false;
    void import('./pdfView').then(async ({ showPdf }) => {
      if (closed || !container.current) return;
      const c = showPdf(container.current, bytes, {
        onPage: (n, of) => { setPage({ n, of }); setState('open'); },
        onPassword: (give, wrong) => setPassword({ give, wrong }),
        onError: () => setState('failed'),
      });
      controls.current = c;
    }, () => setState('failed'));
    const stop = onPinch(container.current!, (f, origin) => controls.current?.zoom(f, origin));
    return () => { closed = true; stop(); controls.current?.close(); };
  }, [bytes]);

  return (
    <>
      <div class="viewer-body">
        <div class="viewer-scroll" ref={container} tabIndex={0} aria-label="Document"><div class="pdfViewer" /></div>
        {password ? (
          <div class="viewer-note" style={{ background: 'var(--bg)' }}>
            <p>{password.wrong ? 'That password is not right.' : 'This PDF has its own password.'}</p>
            <form onSubmit={(e) => { e.preventDefault(); const p = String(new FormData(e.currentTarget).get('pdf-password')); setPassword(null); password.give(p); }}>
              <label class="field"><span>PDF password</span><input class="input" type="password" name="pdf-password" autocomplete="off" /></label>
              <button type="submit" class="btn primary block">Open</button>
            </form>
          </div>
        ) : state === 'opening' ? <div class="viewer-note" role="status">Opening…</div>
          : state === 'failed' ? <div class="viewer-note" role="alert">This PDF is damaged and could not be shown. You can still share it to another app.</div> : null}
      </div>
      {state === 'open' && <Bar label={`Page ${page.n} of ${page.of}`} onZoom={(by) => controls.current?.zoom(by)} />}
    </>
  );
}

function ImagePane({ bytes, mime, name }: { bytes: Uint8Array<ArrayBuffer>; mime: string; name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string>();
  const [zoom, setZoom] = useState(1);
  const [failed, setFailed] = useState(false);
  const by = (f: number) => setZoom((z) => Math.min(6, Math.max(1, z * f)));
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    setSrc(url);
    const stop = onPinch(box.current!, by);
    return () => { stop(); URL.revokeObjectURL(url); };
  }, [bytes]);
  return (
    <>
      <div class="viewer-body">
        <div class="viewer-scroll" ref={box}>{src && <img src={src} alt={name} style={{ width: `${zoom * 100}%` }} onError={() => setFailed(true)} />}</div>
        {failed && <div class="viewer-note" role="alert">This picture could not be shown here. You can still share it to another app.</div>}
      </div>
      <Bar label={`${Math.round(zoom * 100)}%`} onZoom={by} />
    </>
  );
}
