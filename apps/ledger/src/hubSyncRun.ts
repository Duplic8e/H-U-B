import { runForHub, type HubResult } from '../../../shared/hubRun'

async function sync(): Promise<HubResult> {
  const { runHubSync } = await import('./utils/hubSync')
  const result = await runHubSync()
  if (result === 'off') return { ok: false, detail: 'Not connected to the cloud.' }
  if (result === 'conflict') return { ok: false, detail: 'This phone and the cloud both changed. Open Ledger to choose which copy to keep.' }
  return { ok: true, detail: result === 'pulled' ? 'Updated from the cloud' : result === 'pushed' ? 'Uploaded' : 'Already up to date' }
}

/** What Ledger does in the Hub's hidden frame. */
export const runInHub = () => runForHub('ledger', {
  sync,
  saveToday: async () => {
    const { reloadStores, saveSummary } = await import('./utils/hubToday')
    // A sync may just have replaced the saved data underneath the stores.
    await reloadStores()
    saveSummary()
  },
})
