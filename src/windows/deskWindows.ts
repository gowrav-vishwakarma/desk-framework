import { computed, ref, shallowRef } from 'vue';
import type { RouteLocationNormalized, Router } from 'vue-router';
import { askDeskConfirm } from '../form/confirm';
import { askDeskLeave, deskWindowDirty, whenDeskLeaveAsked } from '../form/leaveGuard';
import { trackDeskWork } from '../automation/busy';
import { releaseReservedDeskCombo } from '../keys/combo';
import { openDeskPageFresh } from '../page/kept';
import { deskActiveWindowId, setDeskWindowSwitching } from './windowContext';

export { deskActiveWindowId, deskWindowSwitching } from './windowContext';

/**
 * Desk windows: every menu pick opens its own window in the page, as in a desktop program. Windows open
 * maximized; the footer's taskbar lists them, a click (or a key) brings one back, and minimize or close puts
 * it away. Moving inside a window (list to form and back) stays in that window. Only the window on screen
 * is live: the others are kept alive off screen (state, scroll and unsaved edits stay), and their keys and
 * automation nodes are suspended.
 *
 * The address bar always shows the window on screen, so a reload opens it again; the list of windows is
 * kept per browser tab (sessionStorage) and per desk place (company, branch, year), so several browser
 * tabs can hold different companies side by side.
 */

export interface DeskWindow {
  /** Stable within this browser tab. */
  readonly id: string;
  /** Where the window was opened from (the menu's address as `deskPageKey` reads it): a second pick of it brings it back. */
  readonly origin: string;
  /** Where the window is now (address with query). */
  fullPath: string;
  title: string;
  minimized: boolean;
  /** Its page is alive (it was shown since this load). Windows restored after a reload load when shown. */
  kept: boolean;
  /** Order of last use: higher is more recent. */
  used: number;
  /** When its page last loaded (ms); 0 until shown in this load. The taskbar shows its age. */
  loadedAt: number;
  /** Bumped by a reload: the page under it is built again, so it fetches fresh data. */
  generation: number;
  /** When the age turns a warning colour and when stale (ms), as the page set them (`useDeskFreshness`). */
  freshness: DeskFreshness;
}

/** How long a page's data stays fresh: after `warnAfter` ms its age shows orange, after `staleAfter` red. */
export interface DeskFreshness {
  warnAfter: number;
  staleAfter: number;
}

/** One minute, five minutes: right for lists and entry; a report that changes slowly sets its own. */
export const DESK_DEFAULT_FRESHNESS: DeskFreshness = { warnAfter: 60_000, staleAfter: 300_000 };

/** Where an address sits on the desk: `scope` names the company, branch and year; `rest` '' is the desktop (home). */
export interface DeskWindowPlace {
  scope: string;
  rest: string;
}

export interface DeskWindowsConfig {
  /** Where `path` sits on the desk, or null for an address that is not a desk page (sign-in, company choice). */
  place: (path: string) => DeskWindowPlace | null;
  /** The desktop's address for a scope: where the desk goes when no window is left on screen. */
  home: (scope: string) => string;
  /** A window's title for its address; the page's own heading replaces it once shown. */
  titleOf?: (path: string) => string;
  /**
   * Query keys that make an address another page (`['noteType']`: a new debit note is not a new credit note, though one
   * form serves both). Each value gets its own window and its own page; any other query is the same page.
   */
  pageQuery?: readonly string[];
  /**
   * Pages a window only passes through (a print page opened from its list): picking the menu row that opened the window
   * goes back to that row's page in it, where any other page (a form half typed) comes back as it was left.
   */
  passing?: (path: string) => boolean;
  /** How many windows stay alive off screen; older ones (without unsaved changes) reload when shown. */
  maxKept?: number;
  /**
   * How many windows the taskbar holds: opening one more closes the one untouched longest (never the one on screen,
   * never one with unsaved changes). The taskbar squeezes tabs to the screen's width before that.
   */
  maxOpen?: number;
}

const STORAGE_PREFIX = 'desk-windows:';
const PREF_KEY = 'desk-windows';
const DEFAULT_MAX_KEPT = 8;
// Up to four whole tabs (the newest three and the one on screen) and the rest squeezed (DeskWindowTaskbar.vue).
const DEFAULT_MAX_OPEN = 8;

/** Windows mode on (the default for people) or off (one page at a time, as before). */
export const deskWindowsOn = ref(readWindowsPref());
export const deskWindows = ref<DeskWindow[]>([]);
export const deskActiveWindow = computed(() => deskWindows.value.find((win) => win.id === deskActiveWindowId.value) ?? null);
/** Component names of windows alive off screen: the KeepAlive include list. */
export const deskKeptWindowNames = computed(() => deskWindows.value.filter((win) => win.kept).map((win) => deskWindowComponentName(win.id)));

let config: DeskWindowsConfig | null = null;
let router: Router | null = null;
const scope = shallowRef<string | null>(null);
let counter = 0;
let tick = 0;
/** The window the navigation under way belongs to; set by open, activate, minimize and close. */
/** The last Ctrl+number: which tab and when, so the same key again soon after closes that window. */
let lastNth: { n: number; at: number } | null = null;
let intended: { fullPath: string; windowId: string | null; newOrigin?: string | undefined } | null = null;

/**
 * Windows on or off at load: `?deskWindows=1|0` in the address, else `window.__DESK_WINDOWS__` (a test runner sets it
 * with an init script; automation alone cannot tell a test from a person, since the in-app AI turns it on too), else the
 * user's choice (on by default).
 */
function readWindowsPref(): boolean {
  if (typeof window === 'undefined') return false;
  const forced = new URLSearchParams(window.location.search).get('deskWindows');
  if (forced === '1') return true;
  if (forced === '0') return false;
  const runner = (window as { __DESK_WINDOWS__?: unknown }).__DESK_WINDOWS__;
  if (typeof runner === 'boolean') return runner;
  try {
    return localStorage.getItem(PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setDeskWindowsOn(on: boolean): void {
  deskWindowsOn.value = on;
  try {
    localStorage.setItem(PREF_KEY, on ? 'on' : 'off');
  } catch {
    // A private window keeps it until reload.
  }
  if (!on) {
    deskWindows.value = [];
    deskActiveWindowId.value = null;
    persist();
    return;
  }
  // Turned on: the page on screen becomes the first window.
  if (router) resolve(router.currentRoute.value);
}

export function deskWindowComponentName(id: string): string {
  return `DeskWindow_${id}`;
}

function pathOf(fullPath: string): string {
  return fullPath.split(/[?#]/)[0] ?? fullPath;
}

/** What page an address is: its path, with the query keys the host says make another page (`pageQuery`). */
export function deskPageKey(fullPath: string): string {
  const path = pathOf(fullPath);
  const keys = config?.pageQuery ?? [];
  if (keys.length === 0 || !fullPath.includes('?')) return path;
  const query = new URLSearchParams(fullPath.slice(fullPath.indexOf('?')).split('#')[0]);
  const own = keys.flatMap((key) => (query.get(key) ? [`${key}=${query.get(key)}`] : []));
  return own.length ? `${path}?${own.join('&')}` : path;
}

function titleFor(fullPath: string): string {
  return config?.titleOf?.(pathOf(fullPath)) ?? pathOf(fullPath).split('/').filter(Boolean).pop() ?? 'Window';
}

interface Stored {
  counter: number;
  active: string | null;
  windows: Pick<DeskWindow, 'id' | 'origin' | 'fullPath' | 'title' | 'minimized' | 'used'>[];
}

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

function persist(): void {
  if (!scope.value) return;
  const stored: Stored = {
    counter,
    active: deskActiveWindowId.value,
    windows: deskWindows.value.map(({ id, origin, fullPath, title, minimized, used }) => ({ id, origin, fullPath, title, minimized, used })),
  };
  try {
    storage()?.setItem(STORAGE_PREFIX + scope.value, JSON.stringify(stored));
  } catch {
    // Full storage: the list lives until reload.
  }
}

/** The windows of `next` (company, branch, year), as this browser tab left them. Their pages load when shown. */
function load(next: string): void {
  persist();
  scope.value = next;
  let stored: Stored | null = null;
  try {
    const raw = storage()?.getItem(STORAGE_PREFIX + next);
    stored = raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    stored = null;
  }
  counter = Math.max(counter, stored?.counter ?? 0);
  deskWindows.value = (stored?.windows ?? []).map((win) => ({ ...win, kept: false, loadedAt: 0, generation: 0, freshness: { ...DESK_DEFAULT_FRESHNESS } }));
  tick = Math.max(0, ...deskWindows.value.map((win) => win.used));
  deskActiveWindowId.value = null;
}

function newWindow(fullPath: string, origin: string): DeskWindow {
  counter += 1;
  return { id: `w${counter}`, origin, fullPath, title: titleFor(fullPath), minimized: false, kept: true, used: 0, loadedAt: 0, generation: 0, freshness: { ...DESK_DEFAULT_FRESHNESS } };
}

/** Keep at most maxKept windows alive: the least recently used without unsaved changes reload when shown again. */
function trimKept(): void {
  const max = config?.maxKept ?? DEFAULT_MAX_KEPT;
  const kept = deskWindows.value.filter((win) => win.kept && win.id !== deskActiveWindowId.value);
  const over = kept.length - (max - 1);
  if (over <= 0) return;
  kept
    .filter((win) => !deskWindowDirty(win.id))
    .sort((a, b) => a.used - b.used)
    .slice(0, over)
    .forEach((win) => {
      win.kept = false;
    });
}

/** The taskbar runs newest first: a window opened, picked again from the menu or reloaded moves to the left end. */
function toFront(win: DeskWindow): void {
  const list = deskWindows.value;
  const at = list.indexOf(win);
  if (at > 0) list.unshift(...list.splice(at, 1));
}

/** Over maxOpen: close the windows untouched longest, leaving the one on screen and any with unsaved changes. */
function trimOpen(): void {
  const over = deskWindows.value.length - (config?.maxOpen ?? DEFAULT_MAX_OPEN);
  if (over <= 0) return;
  const drop = new Set(
    deskWindows.value
      .filter((win) => win.id !== deskActiveWindowId.value && !deskWindowDirty(win.id))
      .sort((a, b) => a.used - b.used)
      .slice(0, over)
      .map((win) => win.id),
  );
  deskWindows.value = deskWindows.value.filter((win) => !drop.has(win.id));
}

/** Which window `to` belongs to, once the router has moved there. */
function resolve(to: RouteLocationNormalized): void {
  const place = config?.place(to.path);
  if (!place) return;
  if (place.scope !== scope.value) load(place.scope);
  const want = intended && intended.fullPath === to.fullPath ? intended : null;
  intended = null;
  if (place.rest === '') {
    deskActiveWindowId.value = null;
    persist();
    return;
  }
  let win: DeskWindow | null = null;
  let opened = false;
  if (want?.windowId) win = deskWindows.value.find((item) => item.id === want.windowId) ?? null;
  if (!win && want?.newOrigin !== undefined) {
    win = newWindow(to.fullPath, want.newOrigin);
    deskWindows.value.unshift(win);
    opened = true;
  }
  // A reload, or Back / Forward onto another window's page: that window.
  if (!win) win = deskWindows.value.find((item) => item.fullPath === to.fullPath) ?? null;
  // Just restored (no window on screen yet): the window of that page, though the address gained a query on the way
  // (`?deskAutomation=1`, a link with filters).
  if (!win && !deskActiveWindow.value) win = deskWindows.value.find((item) => deskPageKey(item.fullPath) === deskPageKey(to.fullPath)) ?? null;
  // A move inside the page on screen (list to form): the same window.
  if (!win) win = deskActiveWindow.value;
  if (!win) {
    win = newWindow(to.fullPath, deskPageKey(to.fullPath));
    deskWindows.value.unshift(win);
    opened = true;
  }
  win.fullPath = to.fullPath;
  win.kept = true;
  win.minimized = false;
  tick += 1;
  win.used = tick;
  deskActiveWindowId.value = win.id;
  if (opened) trimOpen();
  trimKept();
  persist();
}

/** The window list follows the router from now on. Returns the uninstall. */
export function installDeskWindows(nextRouter: Router, nextConfig: DeskWindowsConfig): () => void {
  router = nextRouter;
  config = nextConfig;
  const current = nextRouter.currentRoute.value;
  if (deskWindowsOn.value) resolve(current);
  // Decided together with the route change (afterEach runs in the same tick as it), so a render never pairs one
  // window with another window's page: that would drop the kept page of the window shown for a moment.
  const removeAfter = nextRouter.afterEach((to, _from, failure) => {
    setDeskWindowSwitching(false);
    if (failure) {
      intended = null;
      return;
    }
    if (deskWindowsOn.value) resolve(to);
  });
  // Ctrl+R reloads the window on screen while windows are on; off, it is the browser's reload again. Ctrl+Shift+R stays
  // the browser's in both.
  const giveBackReload = releaseReservedDeskCombo('ctrl+r', () => deskWindowsOn.value);
  return () => {
    persist();
    removeAfter();
    giveBackReload();
    router = null;
    config = null;
  };
}

async function go(fullPath: string, windowId: string | null, newOrigin?: string): Promise<void> {
  if (!router) return;
  intended = { fullPath, windowId, newOrigin };
  setDeskWindowSwitching(true);
  try {
    await router.push(fullPath);
  } finally {
    setDeskWindowSwitching(false);
  }
}

/** Whether a desk host runs windows now (installed and on). */
export function deskWindowsActive(): boolean {
  return router !== null && deskWindowsOn.value;
}

/**
 * Open `fullPath` as a window: a menu pick. An open window from the same menu address comes back instead
 * (where it was left), except that a link with a query (`?tab=…&setting=…`, the spotlight's) moves a window still on
 * that page to it; one moved on to another page (list to form) is left as it was. With windows off, it is a plain
 * navigation to the page as new (`openDeskPageFresh`). Menu picks, menu keys and Spotlight all open through here. The opening is desk work (`waitIdle` waits for it)
 * until the page is on screen, its code loaded on a first visit, or until the page left asks about unsaved changes.
 */
export function openDeskWindow(fullPath: string): Promise<void> {
  const leave = whenDeskLeaveAsked();
  const opening = openWindow(fullPath);
  void trackDeskWork(Promise.race([opening, leave.asked]).finally(() => leave.stop()), `open ${fullPath}`);
  return opening;
}

async function openWindow(fullPath: string): Promise<void> {
  if (!router) return;
  if (!deskWindowsOn.value) {
    await openDeskPageFresh(router, fullPath);
    return;
  }
  const resolved = router.resolve(fullPath);
  const place = config?.place(resolved.path);
  if (!place || place.rest === '') {
    await go(resolved.fullPath, null);
    return;
  }
  const origin = deskPageKey(resolved.fullPath);
  const open = deskWindows.value.find((win) => win.origin === origin);
  if (open) {
    toFront(open);
    const relink = Object.keys(resolved.query).length > 0 && deskPageKey(open.fullPath) === origin && open.fullPath !== resolved.fullPath;
    if (relink || (deskPageKey(open.fullPath) !== origin && config?.passing?.(pathOf(open.fullPath)))) await go(resolved.fullPath, open.id);
    else await activateDeskWindow(open.id);
    persist();
    return;
  }
  await go(resolved.fullPath, null, origin);
}

export async function activateDeskWindow(id: string): Promise<void> {
  const win = deskWindows.value.find((item) => item.id === id);
  if (!win) return;
  if (win.id === deskActiveWindowId.value) {
    win.minimized = false;
    return;
  }
  await go(win.fullPath, win.id);
}

/** The window to show when `leaving` goes away: the last used one still up, else the desktop. */
function nextAfter(leaving: string): DeskWindow | null {
  return [...deskWindows.value].filter((win) => win.id !== leaving && !win.minimized).sort((a, b) => b.used - a.used)[0] ?? null;
}

async function showNext(leaving: string): Promise<void> {
  const next = nextAfter(leaving);
  if (next) {
    await go(next.fullPath, next.id);
    return;
  }
  if (scope.value && config) await go(config.home(scope.value), null);
}

export async function minimizeDeskWindow(id = deskActiveWindowId.value): Promise<void> {
  const win = deskWindows.value.find((item) => item.id === id);
  if (!win) return;
  win.minimized = true;
  persist();
  if (win.id === deskActiveWindowId.value) await showNext(win.id);
}

/** Close a window. One with unsaved changes is shown first and asks; resolves false when the user keeps it. */
export async function closeDeskWindow(id = deskActiveWindowId.value): Promise<boolean> {
  const win = deskWindows.value.find((item) => item.id === id);
  if (!win) return false;
  if (deskWindowDirty(win.id)) {
    if (win.id !== deskActiveWindowId.value) await activateDeskWindow(win.id);
    if (!(await askDeskLeave())) return false;
  }
  if (win.id === deskActiveWindowId.value) await showNext(win.id);
  deskWindows.value = deskWindows.value.filter((item) => item.id !== win.id);
  persist();
  return true;
}

/** Alt+PageDown / PageUp: the next or previous window in taskbar order (a minimized one comes back). */
export async function stepDeskWindow(delta: 1 | -1): Promise<void> {
  const list = deskWindows.value;
  if (list.length === 0) return;
  const at = list.findIndex((win) => win.id === deskActiveWindowId.value);
  const next = list[(at + delta + list.length) % list.length];
  if (next) await activateDeskWindow(next.id);
}

/** Two presses of one Ctrl+number within this many milliseconds close its window (Ctrl+W is the browser's). */
export const DESK_WINDOW_DOUBLE_MS = 500;

/**
 * Ctrl+1..9: the nth window on the taskbar (the number its tab shows). The same key twice in quick succession asks to
 * close that window (`askCloseDeskWindow`).
 */
export async function nthDeskWindow(n: number, now = Date.now()): Promise<void> {
  const win = deskWindows.value[n - 1];
  const twice = lastNth !== null && lastNth.n === n && now - lastNth.at <= DESK_WINDOW_DOUBLE_MS;
  lastNth = twice ? null : { n, at: now };
  if (!win) return;
  if (twice) await askCloseDeskWindow(win.id);
  else await activateDeskWindow(win.id);
}

/**
 * Close a window after asking. One with unsaved changes asks the unsaved-changes question instead (`closeDeskWindow`),
 * so the user is asked once.
 */
export async function askCloseDeskWindow(id = deskActiveWindowId.value): Promise<boolean> {
  const win = deskWindows.value.find((item) => item.id === id);
  if (!win) return false;
  if (!deskWindowDirty(win.id)) {
    if (win.id !== deskActiveWindowId.value) await activateDeskWindow(win.id);
    const ok = await askDeskConfirm({ title: 'Close window', message: `Close ${win.title}?`, okLabel: 'Close' });
    if (!ok) return false;
  }
  return closeDeskWindow(win.id);
}

/** The page's own heading names its window once shown ("Edit Account: Cash" over the menu's "Accounts"). */
export function setDeskWindowTitle(id: string, title: string): void {
  const win = deskWindows.value.find((item) => item.id === id);
  if (!win || !title || win.title === title) return;
  win.title = title;
  persist();
}

/** The page in window `id` has (re)loaded now. */
export function markDeskWindowLoaded(id: string): void {
  const win = deskWindows.value.find((item) => item.id === id);
  if (win) win.loadedAt = Date.now();
}

/** The page in window `id` says how long its data stays fresh; null puts the default back. */
export function setDeskWindowFreshness(id: string, freshness: DeskFreshness | null): void {
  const win = deskWindows.value.find((item) => item.id === id);
  if (win) win.freshness = freshness ? { ...freshness } : { ...DESK_DEFAULT_FRESHNESS };
}

/**
 * Load a window's page again (fresh data): it comes on screen and its page is built anew. Switching windows never
 * reloads; this is the only way, so a quick look at another window costs no request. Unsaved changes ask first.
 */
export async function refreshDeskWindow(id = deskActiveWindowId.value): Promise<boolean> {
  const win = deskWindows.value.find((item) => item.id === id);
  if (!win) return false;
  if (win.id !== deskActiveWindowId.value) await activateDeskWindow(win.id);
  if (deskWindowDirty(win.id) && !(await askDeskLeave())) return false;
  win.generation += 1;
  win.loadedAt = Date.now();
  toFront(win);
  persist();
  return true;
}

/** "just now", "5 min", "2 h": the age the taskbar shows. */
export function deskAgeLabel(ms: number): string {
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)} min`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)} h`;
  return `${Math.floor(ms / 86_400_000)} d`;
}

/** fresh, warn (orange) or stale (red), for an age against the page's freshness. */
export function deskAgeState(ms: number, freshness: DeskFreshness): 'fresh' | 'warn' | 'stale' {
  if (ms >= freshness.staleAfter) return 'stale';
  if (ms >= freshness.warnAfter) return 'warn';
  return 'fresh';
}

/** Clears all state; for specs. */
export function resetDeskWindows(): void {
  deskWindows.value = [];
  deskActiveWindowId.value = null;
  scope.value = null;
  counter = 0;
  tick = 0;
  intended = null;
  lastNth = null;
  setDeskWindowSwitching(false);
}
