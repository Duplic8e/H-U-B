import { runForHub, type HubResult } from '../../../shared/hubRun';
import { saveToday } from '../../../shared/today';
import { getRepo } from './data/repo';
import { PantrySync, readHubConfig } from './sync/sync';
import { summarize } from './today';

async function sync(): Promise<HubResult> {
  if (!readHubConfig()) return { ok: false, detail: 'Not connected to the cloud.' };
  const sync = new PantrySync(getRepo());
  await sync.syncNow();
  const status = sync.getStatus();
  return status.state === 'idle' ? { ok: true, detail: 'Synced' } : { ok: false, detail: status.message ?? 'Sync failed.' };
}

/** What Pantry does in the Hub's hidden frame. */
export const runInHub = () => runForHub('pantry', { sync, saveToday: async () => saveToday('pantry', await summarize(getRepo())) });
