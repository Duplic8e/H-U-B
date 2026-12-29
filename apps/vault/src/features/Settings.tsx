import { useSyncExternalStore } from 'preact/compat';
import { useState } from 'preact/hooks';
import { useApp } from '../context';
import { WrongSecretError, changePassphrase } from '../crypto';
import { HUB_URL } from '../sync/sync';
import { Header } from '../ui/kit';
import { NewPassphraseFields, checkNew } from './Gate';

function when(iso?: string) {
  if (!iso) return 'not yet';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function Settings() {
  const { repo, sync, toast } = useApp();
  const status = useSyncExternalStore(sync.subscribe, sync.getStatus);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const change = async (e: SubmitEvent) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const next = String(data.get('new'));
    const wrong = checkNew(next, String(data.get('again')));
    if (wrong) return setError(wrong);
    setError(undefined);
    setBusy(true);
    try {
      const keys = await repo.getKeys();
      if (!keys) return;
      await repo.saveKeys((await changePassphrase(keys, { passphrase: String(data.get('passphrase')) }, next)).keys);
      form.reset();
      toast({ message: 'Passphrase changed' });
    } catch (err) {
      setError(err instanceof WrongSecretError ? 'Your current passphrase is not right.' : 'Could not change the passphrase.');
    } finally { setBusy(false); }
  };

  return (
    <>
      <Header title="Settings" back={{ href: '#/', label: 'Vault' }} />
      <main class="page">
        <section class="card">
          <h2>Cloud backup</h2>
          <p role="status">
            {status.state === 'off' ? 'Not connected' : status.state === 'syncing' ? 'Syncing…' : status.state === 'pending' ? 'Changes waiting to sync' : status.state === 'error' ? status.message : `Backed up ${when(status.lastSyncedAt)}`}
          </p>
          <p class="muted small">Encrypted on this phone, then saved in the vault folder of your private data repo. Without your passphrase, only the number of documents, their sizes and when they changed can be seen there.</p>
          {status.state === 'off' ? HUB_URL && <a class="btn block" href={`${HUB_URL}#settings`}>Open Hub settings</a>
            : <button type="button" class="btn block" onClick={() => void sync.syncNow()}>Sync now</button>}
        </section>
        <section class="card">
          <h2>Privacy</h2>
          <p>Documents are read, named and sorted on this phone. They are never sent to an AI or any other service.</p>
          <p class="muted small">Vault locks after 2 minutes in the background or 10 minutes without a touch. A deleted document leaves the vault, but its encrypted copy stays in the data repo's history.</p>
        </section>
        <section class="card">
          <h2>Change passphrase</h2>
          <form onSubmit={(e) => void change(e)}>
            <label class="field"><span>Current passphrase</span><input class="input" type="password" name="passphrase" autocomplete="current-password" required /></label>
            <NewPassphraseFields />
            {error && <p class="form-error" role="alert">{error}</p>}
            <button type="submit" class="btn block" disabled={busy}>{busy ? 'Changing…' : 'Change passphrase'}</button>
          </form>
          <p class="muted small">Your recovery code stays the same.</p>
        </section>
      </main>
    </>
  );
}
