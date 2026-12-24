import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { defineComponent, h, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterView, createMemoryHistory, createRouter, useRoute, type Router } from 'vue-router';
import DeskWindowHost from '../src/windows/DeskWindowHost.vue';
import { activateDeskWindow, deskActiveWindowId, deskWindows, deskWindowsOn, installDeskWindows, openDeskWindow, refreshDeskWindow, resetDeskWindows } from '../src/windows/deskWindows';
import { useDeskFreshness, useDeskWindowPaging } from '../src/windows/useDeskFreshness';

/** The paged list page's state, driven by the spec as a list page's fetch would. */
const listPage = ref(1);
const listLoading = ref(false);

let mounts: string[] = [];
let unmounts: string[] = [];
/** Route params each page saw change: a page in a background window must never see another window's route. */
let seen: string[] = [];

function page(name: string) {
  return defineComponent({
    name: `Page_${name}`,
    setup() {
      const route = useRoute();
      const typed = ref('');
      onMounted(() => mounts.push(name));
      onUnmounted(() => unmounts.push(name));
      watch(() => route.fullPath, (path) => seen.push(`${name}:${path}`));
      return () => h('input', { class: `page-${name}`, value: typed.value, onInput: (event: Event) => (typed.value = (event.target as HTMLInputElement).value) });
    },
  });
}

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/c1',
        component: { render: () => h(DeskWindowHost) },
        children: [
          { path: '', component: page('home') },
          { path: 'accounts', component: page('accounts') },
          { path: 'items', component: page('items') },
          { path: 'items/:id', component: page('item') },
          {
            path: 'list',
            component: defineComponent({
              setup() {
                useDeskWindowPaging([listPage], () => listLoading.value);
                return () => h('p', 'list');
              },
            }),
          },
          {
            path: 'report',
            component: defineComponent({
              setup() {
                useDeskFreshness({ warnAfter: 3_600_000, staleAfter: 21_600_000 });
                return () => h('p', 'report');
              },
            }),
          },
        ],
      },
    ],
  });
}

const config = {
  place: (path: string) => {
    const found = /^\/(c\d+)(?:\/(.*))?$/.exec(path);
    return found ? { scope: found[1]!, rest: found[2] ?? '' } : null;
  },
  home: (scope: string) => `/${scope}`,
};

describe('desk window host: query keys that make another page (`pageQuery`)', () => {
  it('each value has its own page and window, typing kept; any other query is the same page; windows off too', async () => {
    for (const on of [true, false]) {
      sessionStorage.clear();
      resetDeskWindows();
      deskWindowsOn.value = on;
      mounts = [];
      const router = makeRouter();
      await router.push('/c1');
      const stop = installDeskWindows(router, { ...config, pageQuery: ['kind'] });
      const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });
      const open = async (path: string) => {
        await openDeskWindow(path);
        await flushPromises();
      };
      const typed = () => (wrapper.get('input.page-items').element as HTMLInputElement).value;
      const items = () => mounts.filter((name) => name === 'items').length;
      await open('/c1/items');
      await wrapper.get('input.page-items').setValue('credit');
      await open('/c1/items?kind=debit');
      expect(typed(), `windows ${on}`).toBe('');
      expect(items(), `windows ${on}`).toBe(2);
      // Decoy: another query on the same kind is that page still.
      await wrapper.get('input.page-items').setValue('debit');
      await open('/c1/items?kind=debit&tab=two');
      expect([typed(), items()], `windows ${on}`).toEqual(['debit', 2]);
      if (on) {
        expect(deskWindows.value.map((win) => win.fullPath)).toEqual(['/c1/items?kind=debit&tab=two', '/c1/items']);
        await open('/c1/items');
        expect([typed(), items()]).toEqual(['credit', 2]);
        await open('/c1/items?kind=debit');
        expect([typed(), items()]).toEqual(['debit', 2]);
      }
      wrapper.unmount();
      stop();
    }
  });
});

describe('desk window host', () => {
  let wrapper: VueWrapper;
  let router: Router;
  let stop: () => void;

  beforeEach(async () => {
    sessionStorage.clear();
    resetDeskWindows();
    deskWindowsOn.value = true;
    mounts = [];
    unmounts = [];
    seen = [];
    router = makeRouter();
    await router.push('/c1');
    stop = installDeskWindows(router, config);
    wrapper = mount({ render: () => h(RouterView) }, {
      global: { plugins: [router] },
    });
    await flushPromises();
  });

  afterEach(() => {
    wrapper.unmount();
    stop();
  });

  it('keeps each window page alive across switches, with what was typed', async () => {
    await openDeskWindow('/c1/accounts');
    await flushPromises();
    await wrapper.find('.page-accounts').setValue('cash');
    await openDeskWindow('/c1/items');
    await flushPromises();
    expect(wrapper.find('.page-accounts').exists()).toBe(false);
    await openDeskWindow('/c1/accounts');
    await flushPromises();
    expect((wrapper.find('.page-accounts').element as HTMLInputElement).value).toBe('cash');
    expect(mounts.filter((name) => name === 'accounts')).toHaveLength(1);
    expect(unmounts).not.toContain('accounts');
    expect(unmounts).not.toContain('items');
    expect(deskWindows.value.map((win) => win.origin)).toEqual(['/c1/accounts', '/c1/items']);
  });

  it('never shows a background page the route of another window', async () => {
    await openDeskWindow('/c1/accounts');
    await flushPromises();
    await openDeskWindow('/c1/items');
    await flushPromises();
    await router.push('/c1/items/7');
    await flushPromises();
    await openDeskWindow('/c1/accounts');
    await flushPromises();
    expect(seen.filter((line) => line.startsWith('accounts:'))).toEqual([]);
    expect(deskActiveWindowId.value).toBe(deskWindows.value[0]!.id);
  });

  it('drops the page of a closed window', async () => {
    await openDeskWindow('/c1/accounts');
    await flushPromises();
    await openDeskWindow('/c1/items');
    await flushPromises();
    const { closeDeskWindow } = await import('../src/windows/deskWindows');
    await closeDeskWindow(deskWindows.value.find((win) => win.origin === '/c1/accounts')!.id);
    await flushPromises();
    expect(unmounts).toContain('accounts');
    expect(unmounts).not.toContain('items');
  });

  it('switching never reloads; a reload builds the page again and resets its age', async () => {
    await openDeskWindow('/c1/accounts');
    await flushPromises();
    const accounts = deskWindows.value[0]!;
    const first = accounts.loadedAt;
    expect(first).toBeGreaterThan(0);
    await openDeskWindow('/c1/items');
    await flushPromises();
    await openDeskWindow('/c1/accounts');
    await flushPromises();
    expect(mounts.filter((name) => name === 'accounts')).toHaveLength(1);
    accounts.loadedAt = first - 400_000;
    expect(await refreshDeskWindow()).toBe(true);
    await flushPromises();
    expect(mounts.filter((name) => name === 'accounts')).toHaveLength(2);
    expect(unmounts.filter((name) => name === 'accounts')).toHaveLength(1);
    // Only that window: the page kept in the other one stays as it was.
    expect(mounts.filter((name) => name === 'items')).toHaveLength(1);
    expect(unmounts).not.toContain('items');
    expect(Date.now() - accounts.loadedAt).toBeLessThan(1000);
  });

  it('takes the freshness a page sets, and the default back when it goes', async () => {
    await openDeskWindow('/c1/report');
    await flushPromises();
    expect(deskWindows.value[0]!.freshness).toEqual({ warnAfter: 3_600_000, staleAfter: 21_600_000 });
    await router.push('/c1/items');
    await flushPromises();
    expect(deskWindows.value[0]!.freshness).toEqual({ warnAfter: 60_000, staleAfter: 300_000 });
  });

  it('a page change in a paged list restarts its window\u2019s age once the new page has loaded', async () => {
    listPage.value = 1;
    listLoading.value = false;
    await openDeskWindow('/c1/list');
    await flushPromises();
    const list = deskWindows.value.find((win) => win.origin === '/c1/list')!;
    const aged = Date.now() - 400_000;
    list.loadedAt = aged;
    // Next page asked for: the fetch runs, the age stays until it is in.
    listLoading.value = true;
    listPage.value = 2;
    await flushPromises();
    expect(list.loadedAt).toBe(aged);
    listLoading.value = false;
    await flushPromises();
    expect(Date.now() - list.loadedAt).toBeLessThan(1_000);
    // A list that sets its page after the rows came in: fresh at once.
    list.loadedAt = aged;
    listPage.value = 3;
    await flushPromises();
    expect(Date.now() - list.loadedAt).toBeLessThan(1_000);
    // A load without a page change (another fetch on the page) is not the paginator: the age stays.
    list.loadedAt = aged;
    listLoading.value = true;
    await flushPromises();
    listLoading.value = false;
    await flushPromises();
    expect(list.loadedAt).toBe(aged);
  });

  it('brings an aged window back with its old data: a tab click never reloads', async () => {
    await openDeskWindow('/c1/accounts');
    await flushPromises();
    await openDeskWindow('/c1/items');
    await flushPromises();
    const accounts = deskWindows.value.find((win) => win.origin === '/c1/accounts')!;
    const aged = Date.now() - 90_000;
    accounts.loadedAt = aged;
    await activateDeskWindow(accounts.id);
    await flushPromises();
    expect(mounts.filter((name) => name === 'accounts')).toHaveLength(1);
    expect(mounts.filter((name) => name === 'items')).toHaveLength(1);
    expect(accounts.loadedAt).toBe(aged);
  });
});
