import { getSetting, setSetting } from './repo';

/**
 * First launch: ask the browser to keep our IndexedDB data (Safari otherwise
 * may evict it after weeks without use) and remember when we started, which
 * the backup reminder uses as its baseline.
 */
export async function initStorage(): Promise<void> {
  if (!(await getSetting<number | null>('firstLaunchAt', null))) {
    await setSetting('firstLaunchAt', Date.now());
  }
  if (await getSetting('persistRequested', false)) return;
  let granted: boolean;
  try {
    granted =
      (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false;
  } catch {
    granted = false;
  }
  await setSetting('persistRequested', true);
  await setSetting('persistGranted', granted);
}
