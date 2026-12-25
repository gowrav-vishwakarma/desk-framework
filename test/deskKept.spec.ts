import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { computed, defineComponent, h, nextTick, provide, ref, type Ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configureDesk } from '../src/host';
import DeskGrid from '../src/grid/DeskGrid.vue';
import { useDeskColumnFilters, type DeskColumnFilters } from '../src/grid/columnFilters';
import { useDeskFilterLayouts, type DeskFilterLayoutsApi } from '../src/filter/useDeskFilterLayouts';
import { useDeskKeptFilter } from '../src/filter/keptFilter';
import type { DeskFilterSpec } from '../src/filter/types';
import { useDeskGridLayouts, type DeskGridLayoutsApi } from '../src/grid/layout/useDeskGridLayouts';
import type { DeskFieldCatalog } from '../src/grid/layout/types';
import type { DeskColumn } from '../src/grid/types';
import { provideDeskPageFrame } from '../src/page/pageContext';
import { clearDeskKept, openDeskPageFresh, useDeskKeptRef } from '../src/page/kept';
import { DESK_WINDOW_ID } from '../src/windows/windowContext';

const stored = new Map<string, unknown>();
vi.mock('../src/storage/deskPrefs', () => ({
  readDeskPref: vi.fn((key: string) => Promise.resolve(stored.get(key) ?? null)),
  writeDeskPref: vi.fn((key: string, value: unknown) => {
    stored.set(key, value);
    return Promise.resolve();
  }),
}));

let scope: string | null = 'c1:u1';
beforeEach(() => {
  scope = 'c1:u1';
  sessionStorage.clear();
  configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id, draftScope: () => scope });
});

/** A page's setup run at `path` in a desk window, as a reload or coming back to it does. */
async function visit<T>(setup: () => T, place: { path?: string; window?: string; dialog?: boolean } = {}): Promise<{ page: T; leave: () => void }> {
  let page!: T;
  const Page = defineComponent({ setup() { page = setup(); return () => null; } });
  const Host = defineComponent({
    setup() {
      provide(DESK_WINDOW_ID, place.window ?? 'w1');
      if (place.dialog) provideDeskPageFrame({ params: {}, close: () => undefined, saved: () => undefined });
      return () => h(Page);
    },
  });
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:rest(.*)*', component: Page }] });
  await router.push(place.path ?? '/c1/invoices');
  await router.isReady();
  const wrapper: VueWrapper = mount(Host, { global: { plugins: [router] } });
  await flushPromises();
  return { page, leave: () => wrapper.unmount() };
}

const columns: DeskColumn[] = [{ id: 'name', header: 'Name' }, { id: 'amount', header: 'Amount', type: 'number' }];
const catalog: DeskFieldCatalog = { relations: [], fields: [{ key: 'id', label: 'Id', type: 'number' }, { key: 'name', label: 'Name', type: 'text' }, { key: 'amount', label: 'Amount', type: 'number' }], always: ['id'] };
let seq = 0;

describe('a list comes back as it was', () => {
  const list = (key: string) => () => {
    const layouts = useDeskGridLayouts({ storageKey: key, catalog, columns });
    layouts.onHidden([]);
    return layouts;
  };
  const shown = (layouts: DeskGridLayoutsApi) => ({ filters: layouts.query.value.filters.map((f) => `${f.field} ${f.text}`), boxes: layouts.filterValues.value, sort: layouts.query.value.sort });

  it('after a reload and on coming back: filters, their boxes and the sort, in the first query', async () => {
    const key = `list-${(seq += 1)}`;
    const first = await visit(list(key));
    first.page.onFilter({ name: 'Acme', amount: '' });
    first.page.onSort('amount');
    first.leave();
    let atSetup: unknown;
    const back = await visit(() => {
      const layouts = list(key)();
      atSetup = shown(layouts);
      return layouts;
    });
    const expected = { filters: ['name Acme'], boxes: { name: 'Acme' }, sort: { field: 'amount', direction: 'asc' } };
    expect(atSetup).toEqual(expected);
    expect(shown(back.page)).toEqual(expected);
    // Cleared again: nothing stays kept.
    back.page.onFilter({ name: '', amount: '' });
    back.page.onSort('amount', 'clear');
    expect(sessionStorage.length).toBe(0);
  });

  it('another window, address, user or a page dialog opens clean', async () => {
    const key = `list-${(seq += 1)}`;
    (await visit(list(key))).page.onFilter({ name: 'Acme' });
    expect(shown((await visit(list(key), { window: 'w2' })).page).filters).toEqual([]);
    expect(shown((await visit(list(key), { path: '/c2/invoices' })).page).filters).toEqual([]);
    const dialog = await visit(list(key), { dialog: true });
    expect(shown(dialog.page).filters).toEqual([]);
    dialog.page.onFilter({ name: 'Other' });
    scope = 'c1:u2';
    expect(shown((await visit(list(key))).page).filters).toEqual([]);
    scope = 'c1:u1';
    expect(shown((await visit(list(key))).page).filters).toEqual(['name Acme']);
    clearDeskKept();
    expect(shown((await visit(list(key))).page).filters).toEqual([]);
  });

  it('a tab picked, or Reset to saved, replaces what was kept; a kept view of another tab is not used', async () => {
    const key = `list-${(seq += 1)}`;
    const first = await visit(list(key));
    await first.page.save({ id: 'big', name: 'Big', kind: 'tab', columns: [{ id: 'amount', header: 'Amount', lines: [['amount']], sortField: 'amount', filterField: 'amount' }], view: { filters: { amount: '> 200' } } });
    first.page.onHidden([]);
    first.page.onFilter({ amount: '> 900' });
    first.leave();
    const back = await visit(list(key));
    expect(shown(back.page).filters).toEqual(['amount > 900']);
    back.page.resetView();
    expect(shown((await visit(list(key))).page).filters).toEqual(['amount > 200']);
    back.page.onFilter({ amount: '' });
    await back.page.select('default');
    expect(shown((await visit(list(key))).page).filters).toEqual([]);
  });
});

interface Panel extends Record<string, unknown> {
  from: string;
  to: string;
  party: string;
}
const spec: DeskFilterSpec<Panel> = {
  title: 'Filter',
  fields: [{ key: 'from', label: 'From', editor: 'date' }, { key: 'to', label: 'To', editor: 'date' }, { key: 'party', label: 'Party', editor: 'text' }],
  defaults: () => ({ from: '2026-04-01', to: '2026-12-25', party: '' }),
  phrases: [],
};

describe('a report comes back with its applied panel', () => {
  it('in layout tabs: the kept panel opens once; the saved one after Reset', async () => {
    const key = `report-${(seq += 1)}`;
    const opened: Panel[] = [];
    const report = () => {
      const applied = ref(spec.defaults()) as Ref<Panel>;
      const api: DeskFilterLayoutsApi = useDeskFilterLayouts({ storageKey: key, columns, spec, applied, onOpen: (values) => { opened.push(values); applied.value = { ...values }; } });
      api.layouts.onHidden([]);
      return { applied, api };
    };
    const first = await visit(report);
    first.page.applied.value = { ...spec.defaults(), party: 'Acme' };
    await nextTick();
    first.leave();
    opened.length = 0;
    const back = await visit(report);
    expect(opened.map((values) => values.party)).toEqual(['Acme']);
    expect(back.page.api.viewModified.value).toBe(true);
    back.page.api.layouts.resetView();
    await nextTick();
    expect(back.page.applied.value.party).toBe('');
    expect(sessionStorage.length).toBe(0);
  });

  it('a page with only a panel, its server column filters and its open tab', async () => {
    const page = () => {
      const values = ref<Panel>(spec.defaults());
      useDeskKeptFilter<Panel>('ageing').open(spec, values);
      const tab = useDeskKeptRef('ageing-tab', 'bills');
      const changed = vi.fn();
      const typed: DeskColumnFilters = useDeskColumnFilters({ keep: 'ageing', onChange: changed });
      return { values, tab, typed, changed };
    };
    const first = await visit(page);
    first.page.values.value = { ...spec.defaults(), party: 'Acme' };
    first.page.tab.value = 'notes';
    first.page.typed.onFilter({ name: 'x', amount: '' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(first.page.changed).toHaveBeenCalledTimes(1);
    first.leave();
    const back = await visit(page);
    expect([back.page.values.value.party, back.page.tab.value, back.page.typed.start.value, back.page.typed.active()]).toEqual(['Acme', 'notes', { name: 'x' }, true]);
    // The grid repeating what is already on is not a change.
    back.page.typed.onFilter({ name: 'x' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(back.page.changed).not.toHaveBeenCalled();
    back.page.typed.clear();
    back.page.tab.value = 'bills';
    back.page.values.value = spec.defaults();
    await nextTick();
    expect(sessionStorage.length).toBe(0);
  });
});

describe('a list whose field types load after it opens', () => {
  const part: DeskFieldCatalog = { ...catalog, fields: catalog.fields.filter((field) => field.key !== 'amount') };
  const opened = (key: string, own: Ref<DeskFieldCatalog>, ready: Ref<boolean>) => visit(() => {
    const layouts = useDeskGridLayouts({ storageKey: key, catalog: own, catalogReady: ready, columns });
    layouts.onHidden([]);
    return layouts;
  });

  it('waits for them when it opens with filters, and only then', async () => {
    const key = `late-${(seq += 1)}`;
    const own = ref(part) as Ref<DeskFieldCatalog>;
    const ready = ref(false);
    const first = await opened(key, own, ready);
    expect(first.page.ready.value, 'no filters: loads at once').toBe(true);
    own.value = catalog;
    ready.value = true;
    first.page.onFilter({ amount: '> 1' });
    first.leave();

    own.value = part;
    ready.value = false;
    const back = await opened(key, own, ready);
    expect(back.page.ready.value).toBe(false);
    own.value = catalog;
    ready.value = true;
    expect(back.page.ready.value).toBe(true);
    expect(back.page.query.value.filters).toEqual([expect.objectContaining({ field: 'amount', type: 'number', text: '> 1' })]);
  });
});

describe('a page opened new starts clean', () => {
  it('from a menu or tile it forgets what it kept; from a record, or when the page left says stay, it does not', async () => {
    const key = (path: string, window = '') => `desk-kept:c1:u1|${window}|${path}|list:x`;
    const keep = () => ['/c1/invoices', '/c1/invoices/7', '/c1/orders'].forEach((path) => sessionStorage.setItem(key(path), '1'));
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:rest(.*)*', component: { render: () => null } }] });
    await router.push('/c1/invoices/7');
    keep();
    sessionStorage.setItem(key('/c1/invoices', 'w1'), '1');
    await router.push('/c1/invoices');
    expect(sessionStorage.getItem(key('/c1/invoices')), 'back from a record').toBe('1');
    await openDeskPageFresh(router, '/c1/invoices');
    expect(sessionStorage.getItem(key('/c1/invoices')), 'already on it').toBe('1');

    await router.push('/c1/home');
    let stay = true;
    const unguard = router.beforeEach(() => !stay);
    await openDeskPageFresh(router, '/c1/invoices?tab=open');
    expect(router.currentRoute.value.path).toBe('/c1/home');
    expect(sessionStorage.getItem(key('/c1/invoices')), 'stayed').toBe('1');
    stay = false;
    await openDeskPageFresh(router, '/c1/invoices?tab=open');
    unguard();
    expect(router.currentRoute.value.fullPath).toBe('/c1/invoices?tab=open');
    expect(sessionStorage.getItem(key('/c1/invoices')), 'opened new').toBeNull();
    expect([key('/c1/invoices/7'), key('/c1/orders'), key('/c1/invoices', 'w1')].map((k) => sessionStorage.getItem(k)), 'the others stay').toEqual(['1', '1', '1']);
  });
});

describe('the grid says it is filtered', () => {
  it('names the filtered columns, a hidden one too, and Clear shows every row again', async () => {
    const wrapper = mount(DeskGrid, { props: { columns: computed(() => columns).value, rows: [{ id: 1, name: 'Acme', amount: 5 }], mode: 'list', showFilter: true, filterValues: { name: 'Ac', amount: '> 1' } } });
    await flushPromises();
    expect(wrapper.get('.desk-grid-filtered').text()).toContain('Filtered by Name, Amount');
    await wrapper.get('[data-desk-field="grid-clear-filters"]').trigger('click');
    expect(wrapper.emitted('filter')).toEqual([[{ name: '', amount: '' }]]);
    expect(wrapper.find('.desk-grid-filtered').exists()).toBe(false);
  });
});
