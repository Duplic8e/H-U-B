import { runForHub, type HubResult } from '../../../shared/hubRun';
import { saveToday } from '../../../shared/today';
import { getRepo } from './data/repo';
import { getSync } from './sync';
import { summarizeStored } from './today';

async function sync(): Promise<HubResult> {
  const sync = getSync();
  await sync.start();
  await sync.syncNow();
  const snap = sync.getSnapshot();
  if (!snap.configured) return { ok: false, detail: 'Not connected to the cloud.' };
  const error = snap.state.lastError;
  return error ? { ok: false, detail: error.message } : { ok: true, detail: 'Synced' };
}

/** What Torque does in the Hub's hidden frame. */
export const runInHub = () => runForHub('torque', { sync, saveToday: async () => saveToday('torque', await summarizeStored(getRepo())) });
