import { getCurrentInstance, inject, ref, watch, type Ref } from 'vue';
import { routeLocationKey, type RouteLocationRaw, type Router } from 'vue-router';
import { deskHost } from '../host';
import { DESK_WINDOW_ID } from '../windows/windowContext';
import { inDeskPageDialog } from './pageContext';

/**
 * What a page was showing (its filters, sort, page, open tab), kept while its window is open: a reload and coming back
 * from a record bring it back, a page opened new starts clean. For a filter wanted every day there are layout tabs.
 *
 * It lives in this browser tab's `sessionStorage`, read at once, so the first request already carries it. The key names
 * the company and user (`draftScope`), the desk window, the address and the part. Filter text can name a party, so it is
 * company data: not among the UI settings a user downloads or shares (`deskPrefs`), and gone at logout (`clearDeskKept`).
 */
export interface DeskKept<T> {
  /** What was kept, or null. */
  read: () => T | null;
  /** Keep this in place of what was kept; null keeps nothing (the page is back to how it opens). */
  write: (value: T | null) => void;
}

const PREFIX = 'desk-kept:';
const NOTHING = { read: () => null, write: () => undefined };

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** One part of this page's view (`list:<storageKey>`). Call it in setup. In a page dialog, off a route or signed out it keeps nothing. */
export function useDeskKept<T>(name: string): DeskKept<T> {
  if (!getCurrentInstance() || inDeskPageDialog()) return NOTHING;
  const path = inject(routeLocationKey, null)?.path;
  const scope = deskHost().draftScope?.() ?? null;
  const store = storage();
  if (!path || !scope || !store) return NOTHING;
  const key = `${PREFIX}${scope}|${inject(DESK_WINDOW_ID, '')}|${path}|${name}`;
  return {
    read() {
      try {
        const text = store.getItem(key);
        return text === null ? null : (JSON.parse(text) as T);
      } catch {
        return null;
      }
    },
    write(value) {
      if (value === null) {
        store.removeItem(key);
        return;
      }
      const text = JSON.stringify(value);
      try {
        store.setItem(key, text);
      } catch {
        // Full: what closed windows left goes, and this page's is tried once more.
        clearDeskKept();
        try {
          store.setItem(key, text);
        } catch {
          // It lives until reload.
        }
      }
    },
  };
}

/** A page's choice (an open tab, a status) that a reload and coming back keep. */
export function useDeskKeptRef<T>(name: string, initial: T): Ref<T> {
  const kept = useDeskKept<T>(name);
  const value = ref(kept.read() ?? initial) as Ref<T>;
  watch(value, (next) => kept.write(next === initial ? null : next), { flush: 'sync' });
  return value;
}

/**
 * Opens a page as new: a menu pick, a home tile. What it showed the last time is forgotten once the page left lets go (a
 * leave question answered "stay" forgets nothing). `openDeskWindow` opens through here while windows are off; with them on
 * a new window has nothing kept.
 */
export async function openDeskPageFresh(router: Router, target: RouteLocationRaw): Promise<void> {
  const { path } = router.resolve(target);
  const stop = router.beforeResolve((to, from) => {
    if (to.path === path && from.path !== path) forgetPage(path);
  });
  try {
    await router.push(target);
  } finally {
    stop();
  }
}

/** What the page at `path` kept outside a desk window. */
function forgetPage(path: string): void {
  const scope = deskHost().draftScope?.() ?? null;
  const store = storage();
  if (!scope || !store) return;
  const start = `${PREFIX}${scope}||${path}|`;
  for (const key of Object.keys(store)) if (key.startsWith(start)) store.removeItem(key);
}

/** Everything kept in this browser tab gone, at logout. */
export function clearDeskKept(): void {
  const store = storage();
  if (!store) return;
  for (const key of Object.keys(store)) if (key.startsWith(PREFIX)) store.removeItem(key);
}
