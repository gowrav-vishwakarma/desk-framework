import { inject, onActivated, onBeforeUnmount, watch, type WatchSource } from 'vue';
import { DESK_WINDOW_ID } from './windowContext';
import { DESK_DEFAULT_FRESHNESS, markDeskWindowLoaded, setDeskWindowFreshness, type DeskFreshness } from './deskWindows';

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

/**
 * A paged list in a window: moving to another page (or page size) fetches it again, so the window's age on the taskbar
 * starts over ("just now") once that load ends. `paging` are the page and page size, `loading` the list's fetch.
 */
export function useDeskWindowPaging(paging: WatchSource[], loading: () => boolean): void {
  const id = inject(DESK_WINDOW_ID, null);
  if (!id) return;
  let pending = false;
  watch(paging, () => {
    if (loading()) pending = true;
    else markDeskWindowLoaded(id);
  });
  watch(loading, (busy) => {
    if (busy || !pending) return;
    pending = false;
    markDeskWindowLoaded(id);
  });
}
