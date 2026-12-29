import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { useSyncExternalStore } from 'preact/compat';
import { Ctx, type AppCtx, type Toast } from './context';
import { getRepo } from './data/repo';
import type { Doc } from './data/types';
import { EditSheet } from './features/EditSheet';
import { Gate } from './features/Gate';
import { List } from './features/List';
import { Settings } from './features/Settings';
import { Viewer } from './features/Viewer';
import { useRoute } from './router';
import { VaultSync } from './sync/sync';
import { autoLock } from './ui/autolock';

const repo = getRepo();
const sync = new VaultSync(repo);

export function App() {
  const route = useRoute();
  const unlocked = useSyncExternalStore(repo.onLockChange, repo.isUnlocked);
  const [message, setMessage] = useState<Toast | null>(null);
  const [editing, setEditing] = useState<Doc | null>(null);

  useEffect(() => {
    let stop: (() => void) | undefined;
    void sync.start().then((s) => { stop = s; });
    void navigator.storage?.persist?.().catch(() => undefined);
    return () => stop?.();
  }, []);
  useEffect(() => {
    if (unlocked) return autoLock(() => repo.lock());
    // Nothing from the open vault may stay on screen.
    setEditing(null);
    setMessage(null);
    return undefined;
  }, [unlocked]);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), message.action ? 7000 : 4000);
    return () => clearTimeout(t);
  }, [message]);

  const ctx: AppCtx = useMemo(() => ({ repo, sync, toast: setMessage, edit: setEditing }), []);
  const closeEdit = useCallback(() => setEditing(null), []);

  return (
    <Ctx.Provider value={ctx}>
      <div class="app">
        {!unlocked ? <Gate /> : route.page === 'settings' ? <Settings /> : <div inert={route.page === 'doc'}><List /></div>}
        {unlocked && route.page === 'doc' && <Viewer key={route.id} id={route.id} />}
        {unlocked && editing && <EditSheet key={editing.id} doc={editing} onClose={closeEdit} />}
        {message && (
          <div class="toast" role="status">
            <span>{message.message}</span>
            {message.action && <button type="button" onClick={() => { message.action?.run(); setMessage(null); }}>{message.action.label}</button>}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
