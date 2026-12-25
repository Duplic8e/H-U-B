/**
 * The Hub opens an app in a hidden frame to work without drawing anything: `?hubsync` to sync it, `?hubtoday`
 * to only refresh its summary for the Today screen. The app posts the result back.
 */
export interface HubResult { ok: boolean; detail: string }
export interface HubSyncReport extends HubResult { type: 'hub-sync-result'; app: string }

const asked = (param: string) => typeof window !== 'undefined' && window.parent !== window && new URLSearchParams(location.search).has(param);

export const isHubRun = () => asked('hubsync') || asked('hubtoday');

export async function runForHub(app: string, work: { sync: () => Promise<HubResult>; saveToday: () => Promise<void> }): Promise<void> {
  let result: HubResult = { ok: true, detail: '' };
  if (asked('hubsync')) {
    try {
      result = await work.sync();
    } catch (e) {
      result = { ok: false, detail: e instanceof Error ? e.message : 'Sync failed.' };
    }
  }
  try {
    await work.saveToday();
  } catch (e) {
    console.error(`The ${app} summary for the Hub could not be saved`, e);
  }
  window.parent.postMessage({ type: 'hub-sync-result', app, ...result } satisfies HubSyncReport, location.origin);
}
