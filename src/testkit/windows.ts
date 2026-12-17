import type { DeskClient } from './client';
import type { DeskUserPage } from './types';

/**
 * Desk windows (`windows/deskWindows.ts`), as a person drives them: the footer's taskbar and the window keys. A
 * window opens from the menu (`deskMenuBarPick` on `deskLocators.shellMenuBar`) or `navigate`, which is a menu pick
 * while windows are on. Reading goes through the driver (`__desk.windows.list`).
 */

export interface DeskWindowView {
  id: string;
  /** Place on the taskbar, from 1, newest first: the number its tab shows (Ctrl+<index> brings it up). */
  index: number;
  title: string;
  route: string;
  active: boolean;
  minimized: boolean;
  dirty: boolean;
  /** When its page last loaded (ISO), null for a window restored after a reload and not shown since. */
  loadedAt: string | null;
}

export interface DeskWindowsView {
  on: boolean;
  active: string | null;
  windows: DeskWindowView[];
}

/** The taskbar's CSS: an entry by window id, its title button, reload pill and close button. */
export const deskWindowLocators = {
  taskbar: '.desk-taskbar',
  entry: (id: string): string => `.desk-taskbar-item:has([data-desk-field="desk-window-${id}"])`,
  title: (id: string): string => `[data-desk-field="desk-window-${id}"]`,
  reload: (id: string): string => `[data-desk-field="desk-window-reload-${id}"]`,
  close: (id: string): string => `[data-desk-field="desk-window-close-${id}"]`,
} as const;

/** The windows as the desk holds them, in taskbar order. */
export function deskWindows(desk: DeskClient): Promise<DeskWindowsView> {
  return desk.call<DeskWindowsView>('windows.list');
}

/** One window by its title (exact, or a RegExp) or id; throws, naming the windows, when none or several match. */
export async function deskWindow(desk: DeskClient, which: string | RegExp): Promise<DeskWindowView> {
  const { windows } = await deskWindows(desk);
  const hits = windows.filter((win) => win.id === which || (typeof which === 'string' ? win.title === which : which.test(win.title)));
  if (hits.length !== 1) throw new Error(`desk window ${String(which)}: ${hits.length} match; open: ${windows.map((win) => `${win.id} "${win.title}"`).join(', ') || 'none'}`);
  return hits[0]!;
}

/**
 * Windows on or off for the page loaded now (`__desk.windows.mode`): on, the page on screen becomes the first window;
 * off, the windows go and the page on screen stays. What a reload starts with is the runner's (`__DESK_WINDOWS__`).
 */
export async function deskWindowsMode(desk: DeskClient, on: boolean): Promise<DeskWindowsView> {
  await desk.call('windows.mode', on);
  await desk.waitIdle();
  return deskWindows(desk);
}

async function settle(desk: DeskClient): Promise<void> {
  await desk.waitIdle();
}

/** As a person: click the window's entry on the taskbar (the one on screen minimizes, as on a desktop). */
export async function deskSwitchWindow(page: DeskUserPage, desk: DeskClient, which: string | RegExp): Promise<DeskWindowView> {
  const win = await deskWindow(desk, which);
  await page.locator(deskWindowLocators.title(win.id)).click();
  await settle(desk);
  return deskWindow(desk, win.id);
}

/** As a person: the window keys. `next` / `prev` Alt+PageDown / PageUp, a number Ctrl+<n>, `minimize`, `close`, `reload` (Ctrl+R). */
export async function deskWindowKey(page: DeskUserPage, desk: DeskClient, key: 'next' | 'prev' | 'minimize' | 'close' | 'reload' | number): Promise<DeskWindowsView> {
  const keys: Record<string, string> = {
    next: 'Alt+PageDown',
    prev: 'Alt+PageUp',
    minimize: 'Control+Alt+KeyM',
    close: 'Control+Alt+KeyW',
    reload: 'Control+KeyR',
  };
  await page.keyboard.press(typeof key === 'number' ? `Control+Digit${key}` : keys[key]!);
  await settle(desk);
  return deskWindows(desk);
}

/** As a person: click the window's age pill ("⟳ 5 min"), which loads that window's page again. Returns the pill's text after. */
export async function deskReloadWindow(page: DeskUserPage, desk: DeskClient, which: string | RegExp): Promise<string> {
  const win = await deskWindow(desk, which);
  await page.locator(deskWindowLocators.reload(win.id)).click();
  await settle(desk);
  return deskWindowAge(page, desk, win.id);
}

/** The age the window's pill shows ("just now", "5 min") and its state (`fresh`, `warn` orange, `stale` red). */
export async function deskWindowAge(page: DeskUserPage, desk: DeskClient, which: string | RegExp): Promise<string> {
  const win = await deskWindow(desk, which);
  const text = await page.locator(deskWindowLocators.reload(win.id)).innerText();
  return text.replace('⟳', '').trim();
}

export async function deskWindowAgeState(page: DeskUserPage, desk: DeskClient, which: string | RegExp): Promise<'fresh' | 'warn' | 'stale'> {
  const win = await deskWindow(desk, which);
  return page.locator(deskWindowLocators.reload(win.id)).evaluate((el) => (el.classList.contains('is-stale') ? 'stale' : el.classList.contains('is-warn') ? 'warn' : 'fresh'));
}

/** As a person: click the window's × (a window with unsaved changes comes up and asks; answer the leave dialog). */
export async function deskCloseWindow(page: DeskUserPage, desk: DeskClient, which: string | RegExp): Promise<void> {
  const win = await deskWindow(desk, which);
  await page.locator(deskWindowLocators.entry(win.id)).hover();
  await page.locator(deskWindowLocators.close(win.id)).click();
  await settle(desk);
}
