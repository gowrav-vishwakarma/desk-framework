import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { defineComponent } from 'vue';
import {
  activateDeskWindow,
  closeDeskWindow,
  deskActiveWindowId,
  deskKeptWindowNames,
  deskWindows,
  deskWindowsOn,
  installDeskWindows,
  minimizeDeskWindow,
  openDeskWindow,
  resetDeskWindows,
  stepDeskWindow,
  deskAgeLabel,
  deskAgeState,
} from '../src/windows/deskWindows';
import { deskWindowSwitching } from '../src/windows/windowContext';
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

  it('opens a window per menu pick and brings an open one back where it was left', async () => {
    const { router, stop } = await start();
    await openDeskWindow('/c1/accounts');
    await openDeskWindow('/c1/items');
    expect(titles()).toEqual(['accounts', 'items']);
    expect(active()).toBe('items');
    // Inside the accounts window: to a form. Same window.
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
    await stepDeskWindow(1);
    expect(active()).toBe('accounts');
    expect(deskWindows.value.find((win) => win.title === 'accounts')?.minimized).toBe(false);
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
    expect(titles()).toEqual(['accounts', 'items']);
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
    await activateDeskWindow(deskWindows.value[0]!.id);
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
    expect(titles()).toEqual(['accounts', 'items']);
    expect(active()).toBe('accounts');
    expect(deskWindows.value.map((win) => win.kept)).toEqual([true, false]);
    run.stop();
  });

  it('a reload whose address gained a query finds its window by page (no second window)', async () => {
    let run = await start();
    await openDeskWindow('/c1/accounts');
    await openDeskWindow('/c1/items');
    run.stop();
    resetDeskWindows();
    run = await start('/c1/items?deskAutomation=1');
    expect(titles()).toEqual(['accounts', 'items']);
    expect(active()).toBe('items');
    run.stop();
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
