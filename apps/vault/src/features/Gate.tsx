import { useSyncExternalStore } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../context';
import { WrongSecretError, changePassphrase, createKeys, newRecoveryCode, openKeys } from '../crypto';
import type { VaultKeys } from '../data/types';
import { HUB_URL } from '../sync/sync';
import { Header, Icon, handOver, useLive } from '../ui/kit';

export const MIN_PASSPHRASE = 12;

/** Lets the iPhone's password manager file the passphrase under one name. */
const Username = () => <input class="sr-only" type="text" name="username" autocomplete="username" value="Hub Vault" readOnly tabIndex={-1} aria-hidden="true" />;

/** Two matching fields. Returns the passphrase, or what is wrong with it. */
export function checkNew(first: string, second: string): string | null {
  if (first.length < MIN_PASSPHRASE) return `Use at least ${MIN_PASSPHRASE} characters. A few unrelated words work well.`;
  if (first !== second) return 'The two passphrases are not the same.';
  return null;
}

export function NewPassphraseFields() {
  return (
    <>
      <label class="field"><span>New passphrase</span><input class="input" type="password" name="new" autocomplete="new-password" required /></label>
      <label class="field"><span>Type it again</span><input class="input" type="password" name="again" autocomplete="new-password" required /></label>
    </>
  );
}

function Frame({ title, text, children }: { title: string; text: string; children?: preact.ComponentChildren }) {
  return (
    <>
      <Header title="Vault" />
      <main class="gate">
        <div class="gate-icon"><Icon name="lock" /></div>
        <h2>{title}</h2>
        <p>{text}</p>
        {children}
      </main>
    </>
  );
}

/** What stands in front of the vault: setting it up, or opening it. */
export function Gate() {
  const { repo, sync } = useApp();
  const status = useSyncExternalStore(sync.subscribe, sync.getStatus);
  const stored = useLive(async () => ({ keys: await repo.getKeys() }));
  // A vault is only created once the cloud has said there is none, so a new phone never starts a second one.
  const [checked, setChecked] = useState(false);
  const check = async () => { setChecked(false); await sync.syncNow(); setChecked(true); };
  useEffect(() => { void check(); }, []);

  if (!stored) return null;
  if (stored.keys) return <Unlock keys={stored.keys} />;
  if (status.state === 'off' && checked) {
    return (
      <Frame title="Connect the cloud first" text="Your documents are backed up, encrypted, to your private data repo. Connect it in the Hub, then come back.">
        {HUB_URL && <a class="btn primary block" href={`${HUB_URL}#settings`}>Open Hub settings</a>}
      </Frame>
    );
  }
  if (status.state === 'error' && checked) {
    return <Frame title="Could not check for your vault" text={status.message ?? ''}><button type="button" class="btn primary block" onClick={() => void check()}>Try again</button></Frame>;
  }
  if (!checked) return <Frame title="Looking for your vault…" text="Checking your private data repo." />;
  return <Create />;
}

function Create() {
  const { repo, sync } = useApp();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ keys: VaultKeys; key: CryptoKey; code: string }>();
  const [saved, setSaved] = useState(false);

  const create = async (e: SubmitEvent) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    const pass = String(data.get('new'));
    const wrong = checkNew(pass, String(data.get('again')));
    if (wrong) return setError(wrong);
    setError(undefined);
    setBusy(true);
    try {
      const code = newRecoveryCode();
      setMade({ ...(await createKeys(pass, code)), code });
    } catch (err) {
      console.error('Creating the vault failed', err);
      setError('Could not create the vault.');
    } finally { setBusy(false); }
  };

  const finish = async () => {
    if (!made) return;
    await repo.saveKeys(made.keys);
    repo.unlock(made.key, made.keys.vaultId);
    void sync.syncNow();
  };

  if (made) {
    return (
      <Frame title="Save your recovery code" text="If you forget the passphrase, this code is the only other way in. Nobody can reset it for you.">
        <p class="code" data-testid="recovery-code">{made.code}</p>
        <button type="button" class="btn block" onClick={() => void handOver(new File([`Hub Vault recovery code\n\n${made.code}\n\nKeep this somewhere safe. It opens your vault without the passphrase.\n`], 'vault-recovery-code.txt', { type: 'text/plain' }))}>Save or share the code</button>
        <label class="check-row"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.currentTarget.checked)} />I saved it outside this app</label>
        <button type="button" class="btn primary block" disabled={!saved} onClick={() => void finish()}>Open my vault</button>
      </Frame>
    );
  }
  return (
    <Frame title="Create your vault" text="Documents are locked on this phone before they are backed up. Only your passphrase opens them.">
      <form onSubmit={(e) => void create(e)}>
        <Username />
        <NewPassphraseFields />
        {error && <p class="form-error" role="alert">{error}</p>}
        <button type="submit" class="btn primary block" disabled={busy}>{busy ? 'Creating…' : 'Continue'}</button>
      </form>
    </Frame>
  );
}

function Unlock({ keys }: { keys: VaultKeys }) {
  const { repo, sync, toast } = useApp();
  const [forgot, setForgot] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    setError(undefined);
    if (forgot) {
      const wrong = checkNew(String(data.get('new')), String(data.get('again')));
      if (wrong) return setError(wrong);
    }
    setBusy(true);
    try {
      if (forgot) {
        const next = await changePassphrase(keys, { recoveryCode: String(data.get('code')) }, String(data.get('new')));
        await repo.saveKeys(next.keys);
        repo.unlock(next.key, keys.vaultId);
        void sync.syncNow();
        toast({ message: 'Your new passphrase is set' });
      } else {
        repo.unlock(await openKeys(keys, { passphrase: String(data.get('passphrase')) }), keys.vaultId);
      }
    } catch (err) {
      if (!(err instanceof WrongSecretError)) console.error('Opening the vault failed', err);
      setError(err instanceof WrongSecretError ? err.message : 'Could not open the vault.');
      setBusy(false);
    }
  };

  return (
    <Frame title={forgot ? 'Use your recovery code' : 'Your vault is locked'} text={forgot ? 'Enter the code you saved when you created the vault, and choose a new passphrase.' : 'Enter your passphrase to open it.'}>
      <form onSubmit={(e) => void submit(e)}>
        <Username />
        {forgot ? (
          <>
            <label class="field"><span>Recovery code</span><input class="input" type="text" name="code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck={false} required /></label>
            <NewPassphraseFields />
          </>
        ) : (
          <label class="field"><span>Passphrase</span><input class="input" type="password" name="passphrase" autocomplete="current-password" required /></label>
        )}
        {error && <p class="form-error" role="alert">{error}</p>}
        <button type="submit" class="btn primary block" disabled={busy}>{busy ? 'Opening…' : 'Unlock'}</button>
      </form>
      <button type="button" class="link-btn" onClick={() => { setForgot(!forgot); setError(undefined); }}>{forgot ? 'Use my passphrase' : 'Forgot your passphrase?'}</button>
    </Frame>
  );
}
