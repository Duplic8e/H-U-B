import { readToday, type TodayApp } from '../shared/today';
import { APPS, type HubApp } from './apps';
import { lastBackup, readCloud, timeAgo, type CloudConfig } from './cloud';
import { arrange, move, readLayout, saveLayout, toggleHidden } from './layout';
import { runInFrame, syncAll } from './syncAll';
import { readSummaries, todayCards } from './today';
import { ICONS, esc, listOf, svg } from './ui';

const root = document.getElementById('app')!;
const base = import.meta.env.BASE_URL;

/** One tap to the thing itself. Each app opens these links straight to the right place. */
const ACTIONS: Array<{ app: TodayApp; label: string; icon: string; link: string }> = [
  { app: 'ledger', label: 'Add expense', icon: ICONS.plus, link: '#/budget?add=expense' },
  { app: 'pantry', label: 'Scan food', icon: ICONS.scan, link: '#/scan' },
  { app: 'torque', label: 'Update odometer', icon: ICONS.gauge, link: '#/odometer' },
  { app: 'lift', label: 'Start workout', icon: ICONS.play, link: '#/start' },
];

let editing = false;
let syncing = false;

const isHome = () => location.hash !== '#settings';
const byId = (id: string) => APPS.find((a) => a.id === id)!;
const appIcon = (app: HubApp, size: number) =>
  `<span class="app-icon" style="--icon:${size}px;background:linear-gradient(180deg, ${app.gradient[0]}, ${app.gradient[1]})">${svg(app.icon, Math.round(size * 0.54))}</span>`;

function greeting(now: Date): string {
  const h = now.getHours();
  if (h >= 5 && h < 12) return 'Good morning';
  if (h >= 12 && h < 18) return 'Good afternoon';
  return 'Good evening';
}

// ---- pieces ----

function todayHtml(now: Date, hidden: string[]): string {
  const cards = todayCards(readSummaries(), now).filter((c) => !hidden.includes(c.app));
  if (!cards.length) return '<p class="today-empty">Nothing needs you today.</p>';
  return `<ul class="list" role="list">${cards.map((c) => `
    <li><a class="row" href="${base}${c.app}/${c.link}">
      ${appIcon(byId(c.app), 36)}
      <span class="row-main"><span class="row-title">${esc(c.title)}</span><span class="row-sub">${esc(c.detail)}</span></span>
      <span class="chev">${svg(ICONS.chevron, 18)}</span>
    </a></li>`).join('')}</ul>`;
}

function actionsHtml(hidden: string[]): string {
  const shown = ACTIONS.filter((a) => !hidden.includes(a.app));
  if (!shown.length) return '';
  return `<ul class="actions" role="list" aria-label="Quick actions">${shown.map((a) => `
    <li><a class="action" href="${base}${a.app}/${a.link}"><span style="color:${byId(a.app).color}">${svg(a.icon, 20)}</span>${esc(a.label)}</a></li>`).join('')}</ul>`;
}

function tilesHtml(apps: HubApp[]): string {
  return `<ul class="apps" role="list">${apps.map((app) => `
    <li><a class="app-tile" href="${base}${app.id}/">${appIcon(app, 56)}<span>${esc(app.name)}</span></a></li>`).join('')}</ul>`;
}

function editHtml(apps: HubApp[], hidden: string[]): string {
  return `<ul class="list" role="list">${apps.map((app, i) => {
    const shown = !hidden.includes(app.id);
    const button = (dir: 'up' | 'down', off: boolean) =>
      `<button type="button" class="icon-btn" data-move="${dir}" data-id="${app.id}" aria-label="Move ${esc(app.name)} ${dir}" ${off ? 'disabled' : ''}>${svg(ICONS[dir], 22)}</button>`;
    return `
    <li class="row edit-row">
      ${appIcon(app, 36)}<span class="row-main"><span class="row-title">${esc(app.name)}</span></span>
      ${button('up', i === 0)}${button('down', i === apps.length - 1)}
      <button type="button" class="switch" role="switch" data-toggle data-id="${app.id}" aria-checked="${shown}" aria-label="Show ${esc(app.name)}"></button>
    </li>`;
  }).join('')}</ul>
  <p class="muted small edit-note">A hidden app leaves this page, with its cards and quick actions. It is still backed up.</p>`;
}

/** Backup is one quiet line at the bottom while it works. A problem gets a card at the top. */
interface Backup { line: string; problem?: { tone: 'pending' | 'error'; title: string; detail: string } }

function showBackup({ line, problem }: Backup): void {
  const text = root.querySelector('#backup-text');
  if (text) text.textContent = line;
  const slot = root.querySelector('#backup-problem');
  if (slot) slot.innerHTML = problem
    ? `<a class="problem" data-tone="${problem.tone}" href="#settings">
        <span class="problem-icon">${svg(ICONS.alert, 18)}</span>
        <span class="row-main"><span class="problem-title">${esc(problem.title)}</span><span class="row-sub">${esc(problem.detail)}</span></span>
        <span class="chev">${svg(ICONS.chevron, 18)}</span>
      </a>`
    : '';
}

// ---- page ----

export function renderHome(): void {
  const cloud = readCloud();
  const now = new Date();
  const layout = readLayout();
  const apps = arrange(APPS, layout);
  document.title = 'Hub';
  root.innerHTML = `
    <header class="hero">
      <div class="hero-text">
        <p class="eyebrow">${esc(now.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' }))}</p>
        <h1>${greeting(now)}</h1>
      </div>
      <a class="round-btn" href="#settings" aria-label="Settings">${svg(ICONS.gear, 22)}</a>
    </header>
    <main class="page">
      <div id="backup-problem" role="status"></div>
      <h2 class="sr-only">Today</h2>
      <div id="today">${todayHtml(now, layout.hidden)}</div>
      ${actionsHtml(layout.hidden)}
      <div class="section-head">
        <h2>Apps</h2>
        <button type="button" class="link-btn" id="edit">${editing ? 'Done' : 'Edit'}</button>
      </div>
      ${editing ? editHtml(apps, layout.hidden) : tilesHtml(apps.filter((a) => !layout.hidden.includes(a.id)))}
      ${cloud ? `
      <div class="backup-line">
        <span id="backup-text" role="status">Checking your backups…</span>
        <button type="button" class="link-btn" id="sync-all">Sync all apps</button>
      </div>` : ''}
    </main>`;

  root.querySelector('#edit')!.addEventListener('click', () => {
    editing = !editing;
    renderHome();
    root.querySelector<HTMLElement>('#edit')!.focus();
  });
  if (editing) wireEditing();
  if (cloud) {
    root.querySelector('#sync-all')!.addEventListener('click', () => void runSyncAll());
    void checkBackups(cloud);
  } else {
    showBackup({ line: '', problem: { tone: 'pending', title: 'Cloud backup is off', detail: 'Your data only lives on this phone. Tap to connect.' } });
  }
}

function wireEditing(): void {
  const change = (selector: string, next: (el: HTMLElement) => ReturnType<typeof readLayout>) => {
    root.querySelectorAll<HTMLElement>(selector).forEach((el) => el.addEventListener('click', () => {
      saveLayout(next(el));
      renderHome();
      // The page was drawn again, so the same control is found again to keep the keyboard's place.
      const same = root.querySelector<HTMLButtonElement>(`${selector}[data-id="${el.dataset.id}"]${el.dataset.move ? `[data-move="${el.dataset.move}"]` : ''}`);
      (same?.disabled ? root.querySelector<HTMLElement>(`${selector}[data-id="${el.dataset.id}"]:not(:disabled)`) : same)?.focus();
    }));
  };
  change('[data-move]', (el) => move(APPS, readLayout(), el.dataset.id!, el.dataset.move === 'up' ? -1 : 1));
  change('[data-toggle]', (el) => toggleHidden(readLayout(), el.dataset.id!));
}

/** Draws the page again unless that would interrupt something. */
export function refreshHome(): void {
  if (isHome() && !editing && !syncing) renderHome();
}

function redrawToday(): void {
  const el = root.querySelector('#today');
  if (el) el.innerHTML = todayHtml(new Date(), readLayout().hidden);
}

// ---- backups ----

/** Syncs every app from here, so none has to be opened one by one. */
async function runSyncAll(): Promise<void> {
  if (syncing) return;
  syncing = true;
  const button = root.querySelector<HTMLButtonElement>('#sync-all');
  if (button) button.disabled = true;
  const results = await syncAll(APPS, (app) => runInFrame(app, base, 'hubsync'), (app, state) => {
    if (state === 'syncing') showBackup({ line: `Syncing ${app.name}…` });
  });
  syncing = false;
  const current = root.querySelector<HTMLButtonElement>('#sync-all');
  if (current) current.disabled = false;
  redrawToday();
  const failed = APPS.filter((a) => results.get(a.id)?.ok === false);
  if (!failed.length) return showBackup({ line: 'Everything is synced' });
  const names = listOf(failed.map((a) => a.name));
  // Usually every app fails for the same reason (a token or the network), so the first one's is shown.
  const reason = results.get(failed[0]!.id)!.detail;
  showBackup({
    line: 'Last sync failed',
    problem: { tone: 'error', title: failed.length === APPS.length ? 'No app could sync' : `${names} could not sync`, detail: reason },
  });
}

async function checkBackups(cloud: CloudConfig): Promise<void> {
  if (!navigator.onLine) return showBackup({ line: 'Offline. Backups continue when you are back online.' });
  const checks = await Promise.allSettled(APPS.map((app) => lastBackup(cloud, app.dataFile)));
  // A sync that started meanwhile has newer news.
  if (syncing) return;
  const failed = checks.find((c) => c.status === 'rejected');
  if (failed) {
    const detail = failed.reason instanceof Error ? failed.reason.message : 'Could not check your backups.';
    return showBackup({ line: 'Could not check backups', problem: { tone: 'error', title: 'Backup needs attention', detail } });
  }
  const times = checks.map((c) => (c.status === 'fulfilled' ? c.value : null));
  const missing = APPS.filter((_, i) => !times[i]).map((a) => a.name);
  if (missing.length === APPS.length) return showBackup({ line: 'Nothing backed up yet. Sync to make the first backup.' });
  if (missing.length) return showBackup({ line: `${listOf(missing)} not backed up yet` });
  const latest = Math.max(...times.map((t) => t!.getTime()));
  showBackup({ line: `Backed up ${timeAgo(new Date(latest))}` });
}

// ---- summaries ----

const RETRY_MS = 60 * 60 * 1000;
const FRAME_MS = 20_000;
const lastTry = new Map<string, number>();

/** An app that has not left a summary yet (it was last opened before the Hub showed them) is asked for one in a
 *  hidden frame, so Today is complete without opening every app. */
export async function fillSummaries(): Promise<void> {
  for (const app of APPS) {
    if (syncing || !isHome()) return;
    if (app.noToday || readToday(app.id as TodayApp) || Date.now() - (lastTry.get(app.id) ?? 0) < RETRY_MS) continue;
    lastTry.set(app.id, Date.now());
    await runInFrame(app, base, 'hubtoday', FRAME_MS);
    redrawToday();
  }
}
