import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { defineComponent } from 'vue';
import {
  activateDeskWindow,
  askCloseDeskWindow,
  closeDeskWindow,
  DESK_WINDOW_DOUBLE_MS,
  deskActiveWindowId,
  deskKeptWindowNames,
  deskWindows,
  deskWindowsOn,
  installDeskWindows,
  minimizeDeskWindow,
  nthDeskWindow,
  openDeskWindow,
  refreshDeskWindow,
  resetDeskWindows,
  stepDeskWindow,
  deskAgeLabel,
  deskAgeState,
} from '../src/windows/deskWindows';
import { deskWindowSwitching } from '../src/windows/windowContext';
import { pendingDeskWork } from '../src/automation/busy';
import { answerDeskConfirm, deskConfirmAsked } from '../src/form/confirm';
import { askDeskLeave, answerDeskLeave, deskIsDirty, deskLeaveAsked, pushDeskDirty } from '../src/form/leaveGuard';
import { createDeskLayer, deskLayers, popDeskLayer, pushDeskLayer, runDeskAction, addDeskHandlers } from '../src/keys/layers';

const Page = defineComponent({ render: () => null });

/** Desk addresses as /c<id>/<rest>: the scope is the company, '' the desktop. */
function makeRouter(): Router {
  return createRouter({ history: createMemoryHistory(), routes: [{ path: '/:company/:rest(.*)*', component: Page }] });
}

const config = {
  place: (path: string) => {
    const found = /^\/(c\d+)(?:\/(.*))?$/.exec(path);
    return found ? { scope: found[1]!, rest: found[2] ?? '' } : null;
  },
  home: (scope: string) => `/${scope}`,
  titleOf: (path: string) => path.split('/').pop() ?? '',
};

const titles = () => deskWindows.value.map((win) => win.title);
const active = () => deskWindows.value.find((win) => win.id === deskActiveWindowId.value)?.title ?? null;

async function start(at = '/c1'): Promise<{ router: Router; stop: () => void }> {
  const router = makeRouter();
  await router.push(at);
  const stop = installDeskWindows(router, config);
  return { router, stop };
}

describe('desk windows', () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetDeskWindows();
    deskWindowsOn.value = true;
  });

  it('a window left on a passing page (a print) goes back to its menu page when picked again; left on a form it stays there', async () => {
    const router = makeRouter();
    await router.push('/c1');
    const stop = installDeskWindows(router, { ...config, passing: (path) => path.includes('/print/') });
    await openDeskWindow('/c1/invoices');
    await router.push('/c1/invoices/print/7');
    await openDeskWindow('/c1/invoices');
    expect([router.currentRoute.value.fullPath, deskWindows.value.length]).toEqual(['/c1/invoices', 1]);
    await router.push('/c1/invoices/edit/7');
    await openDeskWindow('/c1/items');
    await openDeskWindow('/c1/invoices');
    expect([router.currentRoute.value.fullPath, deskWindows.value.length]).toEqual(['/c1/invoices/edit/7', 2]);
    stop();
  });

  it('an opening is desk work (waitIdle) until its page is on screen, or until the page left asks about unsaved changes', async () => {
    // A page's code loads once (the router keeps it): one slow page per pass.
    let load: () => void = () => undefined;
    const slow = () => new Promise<typeof Page>((resolve) => { load = () => resolve(Page); });
    const slowPages = ['/c1/slow-off', '/c1/slow-on'].map((path) => ({ path, component: slow }));
    const router = createRouter({ history: createMemoryHistory(), routes: [...slowPages, { path: '/:company/:rest(.*)*', component: Page }] });
    await router.push('/c1');
    const stop = installDeskWindows(router, config);
    const ticks = async () => { for (let i = 0; i < 3; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); };
    for (const on of [false, true]) {
      deskWindowsOn.value = on;
      await router.push('/c1');
      const opening = openDeskWindow(on ? '/c1/slow-on' : '/c1/slow-off');
      await ticks();
      expect(pendingDeskWork().count, `windows ${on ? 'on' : 'off'}: the page's code is still loading`).toBe(1);
      load();
      await opening;
      await ticks();
      expect(pendingDeskWork().count, 'on screen: nothing pending').toBe(0);
    }
    // The page left asks: the opening waits for the answer, but it is no longer desk work (a test answers the question).
    deskWindowsOn.value = false;
    const pop = pushDeskDirty(() => true);
    const guard = router.beforeEach(async () => askDeskLeave());
    const leaving = openDeskWindow('/c1/other');
    await ticks();
    expect(deskLeaveAsked.value).toBe(true);
    expect(pendingDeskWork().count).toBe(0);
    answerDeskLeave(true);
    await leaving;
    expect(router.currentRoute.value.fullPath).toBe('/c1/other');
    guard();
    pop();
    stop();
  });

  it('opens a window per menu pick and brings an open one back where it was left', async () => {
    const { router, stop } = await start();
    await openDeskWindow('/c1/accounts');
    await openDeskWindow('/c1/items');
    // Newest on the left: the taskbar's numbers (Ctrl+1..9) start at the window opened last.
    expect(titles()).toEqual(['items', 'accounts']);
    expect(active()).toBe('items');
    // Inside the accounts window: to a form. Same window. A second menu pick brings it to the left end.
    await openDeskWindow('/c1/accounts');
    await router.push('/c1/accounts/5/edit');
    expect(titles()).toEqual(['accounts', 'items']);
    expect(deskWindows.value[0]!.fullPath).toBe('/c1/accounts/5/edit');
    await openDeskWindow('/c1/items');
    await openDeskWindow('/c1/accounts');
    expect(router.currentRoute.value.fullPath).toBe('/c1/accounts/5/edit');
    expect(deskWindows.value).toHaveLength(2);
    stop();
  });

  it('a link with a query moves the open window still on that page to it; one on another page stays put', async () => {
    const { router, stop } = await start();
    await openDeskWindow('/c1/settings?tab=general');
    await openDeskWindow('/c1/items');
    // The spotlight's setting link: the settings window, still on its page, goes to the asked tab and setting.
    await openDeskWindow('/c1/settings?tab=inventory&setting=itemSettings.manageBatch');
    expect(router.currentRoute.value.fullPath).toBe('/c1/settings?tab=inventory&setting=itemSettings.manageBatch');
    expect(titles()).toEqual(['settings', 'items']);
    // A menu pick without a query brings it back where it was left (the link's address).
    await openDeskWindow('/c1/items');
    await openDeskWindow('/c1/settings');
    expect(router.currentRoute.value.fullPath).toBe('/c1/settings?tab=inventory&setting=itemSettings.manageBatch');
    // The items window moved on to a form: a query link to the list does not throw the form away.
    await openDeskWindow('/c1/items');
    await router.push('/c1/items/5/edit');
    await openDeskWindow('/c1/items?status=active');
    expect(router.currentRoute.value.fullPath).toBe('/c1/items/5/edit');
    expect(deskWindows.value).toHaveLength(2);
    stop();
  });

  it('minimizes to the last used window, and to the desktop when none is left up', async () => {
    const { router, stop } = await start();
    await openDeskWindow('/c1/accounts');
    await openDeskWindow('/c1/items');
    await minimizeDeskWindow();
    expect(active()).toBe('accounts');
    expect(deskWindows.value.find((win) => win.title === 'items')?.minimized).toBe(true);
    await minimizeDeskWindow();
    expect(deskActiveWindowId.value).toBeNull();
    expect(router.currentRoute.value.path).toBe('/c1');
    // From the desktop the step lands on the first tab: the newest, items (minimized, it comes back).
    await stepDeskWindow(1);
    expect(active()).toBe('items');
    expect(deskWindows.value.find((win) => win.title === 'items')?.minimized).toBe(false);
    stop();
  });

  it('closes a window and drops it from the kept list', async () => {
    const { stop } = await start();
    await openDeskWindow('/c1/accounts');
    await openDeskWindow('/c1/items');
    const items = deskActiveWindowId.value!;
    expect(deskKeptWindowNames.value).toContain(`DeskWindow_${items}`);
    expect(await closeDeskWindow()).toBe(true);
    expect(titles()).toEqual(['accounts']);
    expect(active()).toBe('accounts');
    expect(deskKeptWindowNames.value).not.toContain(`DeskWindow_${items}`);
    stop();
  });

  it('asks before closing a window with unsaved changes, and keeps it when the user stays', async () => {
    const { stop } = await start();
    await openDeskWindow('/c1/accounts');
    const accounts = deskActiveWindowId.value!;
    await openDeskWindow('/c1/items');
    const pop = pushDeskDirty(() => true, null, accounts);
    const closing = closeDeskWindow(accounts);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(active()).toBe('accounts');
    expect(deskLeaveAsked.value).toBe(true);
    answerDeskLeave(false);
    expect(await closing).toBe(false);
    // Shown to ask, not reopened: it keeps its place.
    expect(titles()).toEqual(['items', 'accounts']);
    pop();
    stop();
  });

  it('closes a window on the same Ctrl+number twice in quick succession, after asking; slow or different presses only switch', async () => {
    const { stop } = await start();
    await openDeskWindow('/c1/accounts');
    await openDeskWindow('/c1/items');
    await openDeskWindow('/c1/ledger');
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    // Slow presses of one key, and quick presses of two keys, switch and never ask.
    await nthDeskWindow(3, 1_000);
    await nthDeskWindow(3, 1_000 + DESK_WINDOW_DOUBLE_MS + 1);
    await nthDeskWindow(2, 1_000 + DESK_WINDOW_DOUBLE_MS + 50);
    expect(deskConfirmAsked.value).toBeNull();
    expect(active()).toBe('items');
    // Twice quickly: asks about the window of that number, the user keeps it.
    await nthDeskWindow(3, 5_000);
    let closing = nthDeskWindow(3, 5_200);
    await settle();
    expect(active()).toBe('accounts');
    expect(deskConfirmAsked.value?.message).toBe('Close accounts?');
    answerDeskConfirm(false);
    await closing;
    expect(titles()).toEqual(['ledger', 'items', 'accounts']);
    // A third quick press starts again: it switches, it does not ask.
    await nthDeskWindow(3, 5_300);
    expect(deskConfirmAsked.value).toBeNull();
    // Twice quickly again, the user says Close.
    await nthDeskWindow(1, 9_000);
    closing = nthDeskWindow(1, 9_100);
    await settle();
    expect(deskConfirmAsked.value?.message).toBe('Close ledger?');
    answerDeskConfirm(true);
    await closing;
    expect(titles()).toEqual(['items', 'accounts']);
    stop();
  });

  it('asks only the unsaved-changes question when the window to close has changes', async () => {
    const { stop } = await start();
    await openDeskWindow('/c1/accounts');
    const accounts = deskActiveWindowId.value!;
    await openDeskWindow('/c1/items');
    const pop = pushDeskDirty(() => true, null, accounts);
    const closing = askCloseDeskWindow(accounts);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(deskConfirmAsked.value).toBeNull();
    expect(deskLeaveAsked.value).toBe(true);
    answerDeskLeave(true);
    expect(await closing).toBe(true);
    expect(titles()).toEqual(['items']);
    pop();
    stop();
  });

  it('marks window switches so a page left in its own window is not asked about', async () => {
    const { router, stop } = await start();
    let seen: boolean | null = null;
    router.beforeEach(() => {
      seen = deskWindowSwitching();
    });
    await openDeskWindow('/c1/accounts');
    expect(seen).toBe(true);
    await router.push('/c1/accounts/1');
    expect(seen).toBe(false);
    stop();
  });

  it('keeps the window list per browser tab and per company, and a reload shows the window in the address', async () => {
    let run = await start();
    await openDeskWindow('/c1/accounts');
    await openDeskWindow('/c1/items');
    await activateDeskWindow(deskWindows.value.find((win) => win.title === 'accounts')!.id);
    run.stop();
    // Another company in the same tab has its own list.
    resetDeskWindows();
    run = await start('/c2');
    await openDeskWindow('/c2/ledger');
    expect(titles()).toEqual(['ledger']);
    run.stop();
    // Reload on c1's accounts.
    resetDeskWindows();
    run = await start('/c1/accounts');
    // A tab pick does not move it: the order stays as opened, newest first.
    expect(titles()).toEqual(['items', 'accounts']);
    expect(active()).toBe('accounts');
    expect(deskWindows.value.map((win) => win.kept)).toEqual([false, true]);
    run.stop();
  });

  it('a reload whose address gained a query finds its window by page (no second window)', async () => {
    let run = await start();
    await openDeskWindow('/c1/accounts');
    await openDeskWindow('/c1/items');
    run.stop();
    resetDeskWindows();
    run = await start('/c1/items?deskAutomation=1');
    expect(titles()).toEqual(['items', 'accounts']);
    expect(active()).toBe('items');
    run.stop();
  });

  it('puts a window opened, picked again from the menu or reloaded at the left end; a tab pick keeps its place', async () => {
    const { stop } = await start();
    await openDeskWindow('/c1/accounts');
    await openDeskWindow('/c1/items');
    await openDeskWindow('/c1/ledger');
    expect(titles()).toEqual(['ledger', 'items', 'accounts']);
    // Ctrl+3 / a click on the tab: the numbers stay put, so the same key keeps reaching the same window.
    await nthDeskWindow(3);
    expect(active()).toBe('accounts');
    expect(titles()).toEqual(['ledger', 'items', 'accounts']);
    await stepDeskWindow(-1);
    expect(titles()).toEqual(['ledger', 'items', 'accounts']);
    // A second menu pick of an open window, and a reload, move it to the left end.
    await openDeskWindow('/c1/items');
    expect(titles()).toEqual(['items', 'ledger', 'accounts']);
    expect(await refreshDeskWindow(deskWindows.value.find((win) => win.title === 'accounts')!.id)).toBe(true);
    expect(titles()).toEqual(['accounts', 'items', 'ledger']);
    expect(active()).toBe('accounts');
    stop();
  });

  it('closes the window untouched longest past the open limit, never the one on screen or one with unsaved changes', async () => {
    const router = makeRouter();
    await router.push('/c1');
    const stop = installDeskWindows(router, { ...config, maxOpen: 3 });
    await openDeskWindow('/c1/a');
    const a = deskActiveWindowId.value!;
    await openDeskWindow('/c1/b');
    await openDeskWindow('/c1/c');
    // a has unsaved changes: b (untouched since its opening) goes instead.
    const pop = pushDeskDirty(() => true, null, a);
    await openDeskWindow('/c1/d');
    expect(titles()).toEqual(['d', 'c', 'a']);
    // A tab pick touches c, so the next opening drops d (untouched longest now); a still stays for its edits.
    await activateDeskWindow(deskWindows.value.find((win) => win.title === 'c')!.id);
    await openDeskWindow('/c1/e');
    expect(titles()).toEqual(['e', 'c', 'a']);
    pop();
    await openDeskWindow('/c1/f');
    // Clean now, a is the one untouched longest.
    expect(titles()).toEqual(['f', 'e', 'c']);
    expect(active()).toBe('f');
    stop();
  });

  it('is a plain navigation with windows off', async () => {
    deskWindowsOn.value = false;
    const { router, stop } = await start();
    await openDeskWindow('/c1/accounts');
    expect(router.currentRoute.value.path).toBe('/c1/accounts');
    expect(deskWindows.value).toHaveLength(0);
    stop();
  });
});

describe('desk windows and the page on top', () => {
  beforeEach(() => {
    resetDeskWindows();
  });

  it('asks only about the page in the window on screen', async () => {
    const popA = pushDeskDirty(() => true, null, 'w1');
    const popB = pushDeskDirty(() => false, null, 'w2');
    deskActiveWindowId.value = 'w2';
    expect(deskIsDirty()).toBe(false);
    expect(await askDeskLeave()).toBe(true);
    deskActiveWindowId.value = 'w1';
    expect(deskIsDirty()).toBe(true);
    popA();
    popB();
  });

  it('keeps suspended layers (background windows) out of reach of keys', () => {
    const shell = createDeskLayer();
    const page = createDeskLayer();
    let ran = '';
    addDeskHandlers(shell, { 'x-act': () => (ran = 'shell') });
    addDeskHandlers(page, { 'x-act': () => (ran = 'page') });
    pushDeskLayer(shell);
    pushDeskLayer(page);
    page.suspended = true;
    expect(deskLayers()).not.toContain(page);
    expect(runDeskAction('x-act')).toBe(true);
    expect(ran).toBe('shell');
    page.suspended = false;
    runDeskAction('x-act');
    expect(ran).toBe('page');
    popDeskLayer(page);
    popDeskLayer(shell);
  });

  it('says a window\u2019s age in plain words and colours it by the page\u2019s freshness', () => {
    expect(deskAgeLabel(10_000)).toBe('just now');
    expect(deskAgeLabel(5 * 60_000 + 5)).toBe('5 min');
    expect(deskAgeLabel(2 * 3_600_000)).toBe('2 h');
    expect(deskAgeLabel(3 * 86_400_000)).toBe('3 d');
    const page = { warnAfter: 60_000, staleAfter: 300_000 };
    expect(deskAgeState(59_000, page)).toBe('fresh');
    expect(deskAgeState(60_000, page)).toBe('warn');
    expect(deskAgeState(300_000, page)).toBe('stale');
    const report = { warnAfter: 3_600_000, staleAfter: 21_600_000 };
    expect(deskAgeState(300_000, report)).toBe('fresh');
  });
});

describe('desk windows on or off at load', () => {
  const load = async () => {
    vi.resetModules();
    return (await import('../src/windows/deskWindows')).deskWindowsOn.value;
  };
  const flag = window as { __DESK_WINDOWS__?: boolean };

  beforeEach(() => {
    localStorage.clear();
    delete flag.__DESK_WINDOWS__;
    window.history.replaceState(null, '', '/');
  });

  it('is on for a person by default and keeps their choice', async () => {
    expect(await load()).toBe(true);
    localStorage.setItem('desk-windows', 'off');
    expect(await load()).toBe(false);
  });

  it('follows the test runner flag over the saved choice, and the address over both', async () => {
    flag.__DESK_WINDOWS__ = false;
    expect(await load()).toBe(false);
    flag.__DESK_WINDOWS__ = true;
    localStorage.setItem('desk-windows', 'off');
    expect(await load()).toBe(true);
    window.history.replaceState(null, '', '/?deskWindows=0');
    expect(await load()).toBe(false);
  });
});
