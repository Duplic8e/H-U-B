import { readTheme, saveTheme, type ThemePreference } from '../shared/theme';
import { APPS } from './apps';
import { DEFAULT_OWNER, DEFAULT_REPO, clearCloud, lastBackup, readCloud, saveCloud, testCloud, timeAgo, type CloudConfig } from './cloud';
import { ICONS, esc, svg } from './ui';

const root = document.getElementById('app')!;
const THEMES: Array<[ThemePreference, string]> = [['system', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']];

async function fillBackupTimes(cloud: CloudConfig): Promise<void> {
  await Promise.all(APPS.map(async (app) => {
    const el = root.querySelector(`[data-status="${app.id}"]`)!;
    try {
      const when = await lastBackup(cloud, app.dataFile);
      el.textContent = when ? timeAgo(when) : 'Not yet';
    } catch {
      el.textContent = 'Could not check';
    }
  }));
}

export function renderSettings(): void {
  const cloud = readCloud();
  document.title = 'Hub settings';
  root.innerHTML = `
    <header class="header">
      <div class="header-inner back-row"><a class="back" href="#" aria-label="Back to Hub">${svg(ICONS.back)}Hub</a></div>
      <div class="header-inner"><h1>Settings</h1></div>
    </header>
    <main class="page settings">
      <section class="card">
        <h2>Appearance</h2>
        <p class="muted" id="theme-note">For the Hub and every app in it.</p>
        <div class="seg" role="radiogroup" aria-labelledby="theme-note">
          ${THEMES.map(([value, label]) => `<button type="button" role="radio" data-theme-choice="${value}" aria-checked="${readTheme() === value}">${label}</button>`).join('')}
        </div>
      </section>

      <section class="card">
        <h2>Cloud backup</h2>
        <p class="muted">
          Every app saves its data to one <strong>private</strong> GitHub repository you own, so deleting the app
          from your home screen, or losing the phone, loses nothing. Each app syncs on its own when you open it, and
          Sync all apps on the Hub's home page syncs them all at once.
        </p>
        <form id="cloud-form" novalidate>
          <label>GitHub username
            <input class="input" name="owner" autocomplete="username" autocapitalize="off" spellcheck="false" required value="${esc(cloud?.owner ?? DEFAULT_OWNER)}">
          </label>
          <label>Private data repository
            <input class="input" name="repo" autocapitalize="off" spellcheck="false" required value="${esc(cloud?.repo ?? DEFAULT_REPO)}">
          </label>
          <label>Access token
            <input class="input" name="token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required
              placeholder="${cloud ? 'Saved. Paste a new one to replace it.' : 'github_pat_…'}">
          </label>
          <p class="status" id="cloud-status" role="status" aria-live="polite">${cloud ? `Connected to ${esc(cloud.owner)}/${esc(cloud.repo)}.` : ''}</p>
          <div class="btn-row">
            <button class="btn primary" type="submit">${cloud ? 'Test and save' : 'Connect'}</button>
            ${cloud ? '<button class="btn danger" type="button" id="disconnect">Disconnect</button>' : ''}
          </div>
        </form>
        ${cloud ? `<ul class="backups" role="list" aria-label="Last backups">${APPS.map((a) => `<li><span>${esc(a.name)}</span><span data-status="${a.id}">Checking…</span></li>`).join('')}</ul>` : ''}
      </section>

      <section class="card">
        <h2>Making the token</h2>
        <ol class="steps">
          <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → Fine-grained tokens → Generate new token</a>.</li>
          <li>Repository access: <strong>Only select repositories</strong> → your data repo.</li>
          <li>Permissions → Repository → <strong>Contents: Read and write</strong>. Nothing else.</li>
          <li>Set an expiry, generate, and keep a copy in your password manager. You need it again after reinstalling.</li>
        </ol>
        <p class="muted">The token is stored only on this device. It is never written to any repository and never sent anywhere but GitHub.</p>
      </section>

      <section class="card">
        <h2>After reinstalling</h2>
        <p class="muted">Add the Hub to your home screen again, connect here with the same token, then tap Sync all apps. Every app gets its own data back from the cloud.</p>
      </section>
    </main>`;

  root.querySelectorAll<HTMLButtonElement>('[data-theme-choice]').forEach((button) => button.addEventListener('click', () => {
    saveTheme(button.dataset.themeChoice as ThemePreference);
    root.querySelectorAll('[data-theme-choice]').forEach((b) => b.setAttribute('aria-checked', String(b === button)));
  }));
  if (cloud) void fillBackupTimes(cloud);

  const form = root.querySelector<HTMLFormElement>('#cloud-form')!;
  const status = root.querySelector<HTMLElement>('#cloud-status')!;
  const say = (text: string, tone: 'ok' | 'error' | 'busy') => {
    status.textContent = text;
    status.dataset.tone = tone;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const next: CloudConfig = {
      owner: String(data.get('owner') ?? '').trim(),
      repo: String(data.get('repo') ?? '').trim(),
      // An empty token field keeps the saved token.
      token: String(data.get('token') ?? '').trim() || cloud?.token || '',
    };
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    button.disabled = true;
    say('Checking with GitHub…', 'busy');
    try {
      await testCloud(next);
      saveCloud(next);
      renderSettings(); // shows the saved state: Test and save, Disconnect
      const fresh = root.querySelector<HTMLElement>('#cloud-status')!;
      fresh.textContent = `Connected to ${next.owner}/${next.repo}. Tap Sync all apps on the Hub to back everything up.`;
      fresh.dataset.tone = 'ok';
      return;
    } catch (err) {
      say(err instanceof Error ? err.message : 'Something went wrong.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  root.querySelector('#disconnect')?.addEventListener('click', () => {
    if (!window.confirm('Disconnect cloud backup on this device? Your data stays in the apps and in the repository.')) return;
    clearCloud();
    renderSettings();
  });
}
