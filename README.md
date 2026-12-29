# Hub

One home for all my helpers. Live at **https://duplic8e.github.io/H-U-B/**.

| Path | Helper | Source |
|---|---|---|
| `/H-U-B/` | The Hub: Today, the apps, and the one cloud connection | repo root |
| `/H-U-B/ledger/` | Ledger: budget, investments, planning | `apps/ledger` |
| `/H-U-B/torque/` | Torque: car maintenance | `apps/torque` |
| `/H-U-B/lift/` | Lift: gym workouts, records, progress | `apps/lift` |
| `/H-U-B/french/` | French: vocabulary with spaced repetition | `apps/french` |
| `/H-U-B/pantry/` | Pantry: scan barcodes to track food at home | `apps/pantry` |
| `/H-U-B/vault/` | Vault: private documents, encrypted, with a PDF viewer | `apps/vault` |

All the code lives in this repo, one folder per app under `apps/`. Each app is a separate project with
its own `package.json`; work on one with `cd apps/<app> && npm ci && npm test && npm run dev`.
`.github/workflows/deploy.yml` tests and builds all of them and serves them as one site.

Ledger and Torque were brought in from their old repos (Duplic8e/Financial and Duplic8e/Torque) with
their full history, so `git log apps/ledger` still shows every change.

## Your data lives online

On iPhone, deleting a home-screen app deletes everything it stored. So every helper also keeps its data in
one **private** GitHub repo you own, [Duplic8e/H-U-B-helper](https://github.com/Duplic8e/H-U-B-helper):

```
H-U-B-helper/
  ledger/data.json      Ledger's full backup
  torque/data.json      Torque's records (photos in torque/attachments/)
  lift/data.json        Lift's routines, workouts and sets
  french/data.json      French progress on each word, and your own words
  pantry/data.json      Pantry's items, quantities and expiry dates
  vault/data.json       Vault's list of documents, encrypted
  vault/files/          Vault's documents, encrypted
```

Every sync is a commit, so the repo's history is also a full undo history.

### One-time setup

1. Create a fine-grained token at GitHub → Settings → Developer settings → Fine-grained tokens:
   **Only select repositories → H-U-B-helper**, **Repository permissions → Contents: Read and write**, nothing else.
   Save it in your password manager.
2. Open the Hub → ⚙ Settings → paste the token → **Connect**.
3. Tap **Sync all apps** on the Hub's home page. Every app picks up the connection and uploads.

### After deleting the app or getting a new phone

Open the Hub in Safari → Share → Add to Home Screen → ⚙ Settings → same token → Connect. Then tap
**Sync all apps**: every app gets its own data back from the cloud.

### Sync all apps

The Hub's home page has a **Sync all apps** button (shown once the cloud is connected). It syncs every
helper in turn without opening them: each app is loaded in a hidden frame with `?hubsync=1`, where it only
runs its own sync (`src/hubSyncRun.ts` in each app) and posts the result back. While backups work they are one
line at the bottom of the page. When some app could not sync, a card at the top names it and says why. Each
app's last backup time is in Settings. An app that never answers is given up on after a minute. A Ledger conflict still has to be settled in Ledger.

### Today

The Hub opens on Today: a card for each thing that needs you (the next bill, transactions to categorize, food
expiring, a car service coming up, the next workout, French reviews), and nothing for the rest. Under it are
quick actions and the apps, which **Edit** reorders or hides on this phone.

Vault leaves no summary, because summaries are not encrypted.

The Hub never reads an app's database. Each app saves a small summary in localStorage whenever its data
changes (`src/today.ts` in each app, `src/utils/hubToday.ts` in Ledger), in the shape given by
`shared/today.ts`. An app that has no summary yet is opened in a hidden frame with `?hubtoday=1` to write one.
`src/today.ts` in the Hub turns the summaries into cards.

### Shared look

`shared/` holds what every app uses: `tokens.css` (colours, type and shapes for light and dark), `ui.css`
(headers, cards, lists, buttons, forms, sheets), `hub-button.css` (the button back to the Hub), `theme.ts` (the
one Light/Dark setting, in Hub Settings → Appearance) and `vite.ts` (the build plugin that paints the theme before
the first frame). An app adds its own accent colour and its own screens. Ledger is built with Tailwind and
keeps the same colours under its own names; `tests/shared.test.ts` fails if they drift apart.

### How the sync behaves

- **Torque** merges record by record (newest edit wins), so two devices never conflict.
- **Ledger** syncs whole snapshots. If this device and another both changed since the last sync, Ledger
  asks which copy to keep (Settings → Sync). The other copy stays in the repo history.
- The token stays on the device (browser storage on the Hub's origin). It is sent only to `api.github.com`
  and is never written to any repository.

## Deploying

One-time: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

The site rebuilds on every push to `main`, after every app's unit tests pass, and on demand from
**Actions → Build and deploy the Hub → Run workflow**. Ledger's full checks (lint, bundle guards and
the Playwright browser suite) run in **Ledger checks** whenever `apps/ledger` or `shared` changes.

## Adding a helper

1. Create it under `apps/<id>`. Make its Vite build read `BASE_PATH` for `base` and use the `hubShared()`
   plugin, import the styles in `shared/`, and show the Hub button to `VITE_HUB_URL` when it is set.
2. Have it read the `hub-cloud` localStorage entry (`{ owner, repo, token }`) and keep its data under
   `<id>/` in the data repo.
3. For Today, add its summary to `shared/today.ts` and its card to `src/today.ts`.
4. Add it to `src/apps.ts`, and add a build step and a `cp` line to the workflow.

## Develop

```sh
npm ci
npm run dev
npm test
npm run build
```

`tests/e2e/lift.mjs` drives Lift the same way: set up, two workouts, records, a unit switch,
sync, and a fresh-install restore.

`tests/e2e/pantry.mjs` drives Pantry with a fake camera that shows a generated barcode: scan, look up,
save, count, use up, sync, and a fresh-install restore.

`tests/e2e/vault.mjs` drives Vault: create it, add a PDF, an Adobe-only form and a photo of a passport, search, view,
lock, check that nothing readable was uploaded, and restore a lost phone with the recovery code.

`tests/e2e/sync-all.mjs` drives Sync all on the assembled site: a fresh phone syncs all six helpers
without opening them (Pantry pulls another phone's items), and a revoked token is reported with its reason.

`tests/e2e/hub.mjs` drives the assembled site against a simulated GitHub: connect, use both helpers, check
Today, the quick actions, the tiles and the theme, wipe the browser, and check both restore. See the comment at its top for how to run it.

**Browser tests** (`.github/workflows/browser-tests.yml`) builds the site and runs all six scripts, French's
included, on every pull request. Each script is its own check. They do not block the deploy.
