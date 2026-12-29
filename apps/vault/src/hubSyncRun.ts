import { runForHub, type HubResult } from '../../../shared/hubRun';
import { getRepo } from './data/repo';
import { VaultSync, readHubConfig } from './sync/sync';

async function sync(): Promise<HubResult> {
  if (!readHubConfig()) return { ok: false, detail: 'Not connected to the cloud.' };
  const sync = new VaultSync(getRepo());
  await sync.syncNow();
  const status = sync.getStatus();
  return status.state === 'idle' ? { ok: true, detail: 'Synced' } : { ok: false, detail: status.message ?? 'Sync failed.' };
}

/** What Vault does in the Hub's hidden frame. It leaves no summary: those are not encrypted. */
export const runInHub = () => runForHub('vault', { sync, saveToday: async () => undefined });
