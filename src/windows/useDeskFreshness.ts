import { inject, onActivated, onBeforeUnmount } from 'vue';
import { DESK_WINDOW_ID } from './windowContext';
import { DESK_DEFAULT_FRESHNESS, setDeskWindowFreshness, type DeskFreshness } from './deskWindows';

/**
 * A page says how long its data stays fresh, for the age its window shows on the taskbar: a ledger may turn
 * orange after a minute, a yearly report only after hours. Outside a desk window (windows off, a dialog) it does
 * nothing. Times in ms; either may be left out to keep the default.
 */
export function useDeskFreshness(freshness: Partial<DeskFreshness>): void {
  const id = inject(DESK_WINDOW_ID, null);
  if (!id) return;
  const own: DeskFreshness = { ...DESK_DEFAULT_FRESHNESS, ...freshness };
  setDeskWindowFreshness(id, own);
  // Another page may have shown in the same window meanwhile (list to report and back).
  onActivated(() => setDeskWindowFreshness(id, own));
  onBeforeUnmount(() => setDeskWindowFreshness(id, null));
}
