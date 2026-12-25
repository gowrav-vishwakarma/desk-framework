import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DeskGrid from '../src/grid/DeskGrid.vue';
import DeskHeaderFilter from '../src/grid/DeskHeaderFilter.vue';
import { columnFilterEnabled, columnFilterProblem, nearestFilterColumn } from '../src/grid/listFilter';
import type { DeskColumn } from '../src/grid/types';
import { configureDesk } from '../src/host';
import { loadDeskKeymap } from '../src/keys/deskKeymap';
import { installDeskKeys } from '../src/keys/dispatcher';
import { useDeskShellLayer } from '../src/layout/useDeskShellLayer';
import { defineComponent, h } from 'vue';

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('desk grid filter row focus', () => {
  it('a click on a cell after typing in a filter box moves typing to the cells (the link picker: Use qty after a Document filter)', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    const wrapper = mount(DeskGrid, {
      props: {
        mode: 'entry',
        showFilter: true,
        rows: [
          { id: 1, name: 'Pen', useQty: 0 },
          { id: 2, name: 'Ink', useQty: 0 },
        ],
        columns: [
          { id: 'name', header: 'Name', width: 120, readonly: true },
          { id: 'useQty', header: 'Use qty', width: 80, editor: 'number' },
        ],
      },
      attachTo: document.body,
    });
    await flushPromises();
    const box = wrapper.get('td.column-filter[data-filter="name"] input').element as HTMLInputElement;
    box.focus();
    expect(document.activeElement).toBe(box);
    const cell = wrapper.get('td[data-cell="1-1"]').element;
    cell.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await flushPromises();
    expect(document.activeElement).not.toBe(box);
    expect(wrapper.get('.table-content').element.contains(document.activeElement)).toBe(true);
  });
});

/** A voucher list: a pick-list status between typed columns, and a count the row derives (no filter, no sort). */
const LIST: DeskColumn[] = [
  { id: 'number', header: 'Number', width: 100 },
  { id: 'status', header: 'Status', width: 100, filterChoices: [{ value: 'paid', label: 'Paid' }, { value: 'open', label: 'Open' }] },
  { id: 'total', header: 'Total', width: 100, type: 'currency' },
  { id: 'items', header: 'Items', width: 80, type: 'number', fields: [], sortable: false },
  { id: 'date', header: 'Date', width: 100, type: 'date', filterOn: 'Bill date' },
];

enableAutoUnmount(afterEach);

describe('columns that filter and columns that do not', () => {
  let uninstall: (() => void) | null = null;
  afterEach(() => {
    uninstall?.();
    uninstall = null;
  });

  async function list() {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id, extraBindings: { 'action-filter': ['Ctrl+F'] } });
    loadDeskKeymap(null);
    uninstall = installDeskKeys();
    const Page = defineComponent({
      setup() {
        useDeskShellLayer();
        return () => h(DeskGrid, { mode: 'list', showFilter: true, rows: [{ id: 1, number: 'A1', status: 'paid', total: 5, items: 2, date: '2026-12-01' }], columns: LIST });
      },
    });
    const wrapper = mount(Page, { attachTo: document.body }).getComponent(DeskGrid);
    await flushPromises();
    const at = async (column: string): Promise<void> => {
      await wrapper.get(`td[data-col="${column}"]`).trigger('mousedown');
      await flushPromises();
    };
    const key = async (init: KeyboardEventInit): Promise<void> => {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
      await flushPromises();
    };
    const focused = (): string | null => document.activeElement?.closest('td.column-filter')?.getAttribute('data-filter') ?? null;
    const refusal = (): string => wrapper.find('[data-desk-grid-refusal]').exists() ? wrapper.get('[data-desk-grid-refusal]').text() : '';
    return { wrapper, at, key, focused, refusal };
  }

  it('Ctrl+F goes to the box of the column under the cursor, a pick list counted as one; without a filter the nearest one, saying why', async () => {
    const { wrapper, at, key, focused, refusal } = await list();
    const landed: Record<string, string | null> = {};
    const said: Record<string, string> = {};
    for (const column of LIST) {
      await at(column.id);
      await key({ key: 'f', code: 'KeyF', ctrlKey: true });
      landed[column.id] = focused();
      said[column.id] = refusal();
    }
    expect(landed).toEqual({ number: 'number', status: 'status', total: 'total', items: 'date', date: 'date' });
    expect(said).toEqual({ number: '', status: '', total: '', items: "Items can't be filtered", date: '' });
    await at('items');
    await key({ key: 'f', code: 'KeyF', ctrlKey: true });
    await wrapper.get('td[data-filter="date"] input').setValue('today');
    expect(refusal(), 'typed in the box it went to: said no more').toBe('');
  });

  it('a column that takes no filter has no box, and typing, its menu and its header say so without a filter or a sort', async () => {
    const { wrapper, at, key, refusal } = await list();
    const boxes = wrapper.findAll('td.column-filter').map((cell) => [cell.attributes('data-filter'), cell.find('input, select').exists(), cell.classes('desk-filter-none')]);
    expect(boxes).toEqual([['number', true, false], ['status', true, false], ['total', true, false], ['items', false, true], ['date', true, false]]);
    expect(wrapper.get('td[data-filter="items"]').attributes('title')).toBe("Items can't be filtered");
    expect(wrapper.get('td[data-filter="date"] input').attributes('title')).toBe('Filters on Bill date');

    await at('items');
    await key({ key: '5' });
    await key({ key: 'Enter' });
    expect(refusal()).toBe("Items can't be filtered");
    expect(wrapper.find('.desk-filter-draft').exists()).toBe(false);
    expect(wrapper.emitted('filter')).toBeUndefined();
    await at('number');
    expect(refusal()).toBe('');

    const head = wrapper.get('th[data-desk-col-id="items"]');
    expect(head.attributes('title')).toBe("Items can't be sorted");
    expect(wrapper.get('th[data-desk-col-id="number"]').attributes('title')).toBeUndefined();
    await head.trigger('click');
    expect(wrapper.emitted('sort')).toBeUndefined();
    await head.trigger('contextmenu');
    const menu = [...document.body.querySelectorAll<HTMLButtonElement>('.desk-header-column-menu-item')];
    expect(menu.map((item) => [item.textContent?.trim(), item.disabled])).toEqual([['Filter…', true]]);
    await wrapper.get('td[data-filter="items"]').trigger('contextmenu');
    expect(document.body.querySelector('.desk-header-filter')).toBeNull();
  });

  it('text that cannot filter its column is kept, marked and not sent; corrected, it is sent', async () => {
    const { wrapper } = await list();
    const cell = wrapper.get('td[data-filter="total"]');
    const box = cell.get('input');
    await box.setValue('abc');
    await box.trigger('keydown', { key: 'Enter' });
    expect(wrapper.emitted('filter')).toBeUndefined();
    expect(cell.classes('desk-filter-invalid')).toBe(true);
    expect((box.element as HTMLInputElement).value).toBe('abc');
    expect(wrapper.get('.desk-filter-draft').text()).toContain('Enter a number');
    await box.setValue('> 500');
    expect(cell.classes('desk-filter-invalid')).toBe(false);
    await box.trigger('keydown', { key: 'Enter' });
    expect(wrapper.emitted('filter')).toEqual([[expect.objectContaining({ total: '> 500' })]]);
  });

  it('the filter dialog stays open on such text and says why', async () => {
    const [total] = LIST.filter((column) => column.id === 'total');
    const wrapper = mount(DeskHeaderFilter, {
      props: { header: 'Total', kind: 'number', value: '= abc', x: 0, y: 0, check: (text: string) => columnFilterProblem(total!, text) },
      attachTo: document.body,
    });
    await flushPromises();
    document.body.querySelector<HTMLButtonElement>('[data-desk-field="header-filter-apply"]')!.click();
    await flushPromises();
    expect(wrapper.emitted('apply')).toBeUndefined();
    expect(document.body.querySelector('.desk-header-filter-problem')?.textContent).toContain('Enter a number');
  });

  it('what decides it: pick and derived columns take none unless they say so; the stored type picks the syntax', () => {
    const column = (over: Partial<DeskColumn>): DeskColumn => ({ id: 'x', header: 'X', ...over });
    expect([{}, { filterable: false }, { pick: true }, { fields: [] }, { fields: [], filterable: true }, { fields: ['a'] }].map((over) => columnFilterEnabled(column(over)))).toEqual([true, false, false, false, true, true]);
    expect(columnFilterProblem(column({}), 'abc')).toBeNull();
    expect(columnFilterProblem(column({ filterAs: 'number' }), 'abc')).toContain('number');
    expect(columnFilterProblem(column({ type: 'date' }), 'abc')).toContain('date');
    expect(columnFilterProblem(column({ type: 'date' }), 'this month')).toBeNull();
    expect(columnFilterProblem(column({ type: 'number', filterCheck: null }), 'abc')).toBeNull();
    expect(columnFilterProblem(column({ filterCheck: () => 'No' }), 'abc')).toBe('No');
    expect(nearestFilterColumn([column({ id: 'a' }), column({ id: 'b', filterable: false }), column({ id: 'c', filterable: false })], 2)?.id).toBe('a');
    expect(nearestFilterColumn([column({ filterable: false })], 0)).toBeNull();
  });
});
