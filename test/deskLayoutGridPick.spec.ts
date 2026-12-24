import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import DeskGrid from '../src/grid/DeskGrid.vue';
import DeskLayoutGrid from '../src/grid/layout/DeskLayoutGrid.vue';
import { useDeskGridDesigner } from '../src/grid/layout/useDeskGridDesigner';
import { useDeskGridLayouts } from '../src/grid/layout/useDeskGridLayouts';
import type { DeskColumn, DeskGridRow } from '../src/grid/types';

vi.mock('../src/storage/deskPrefs', async (load) => ({
  ...(await load<object>()),
  readDeskPref: vi.fn(() => Promise.resolve(null)),
  readDeskPrefOrLocal: vi.fn(() => Promise.resolve(null)),
  writeDeskPref: vi.fn(() => Promise.resolve()),
}));

const columns: DeskColumn[] = [{ id: 'name', header: 'Name' }];
const PICK: DeskColumn = { id: 'pick', header: 'Pick', pick: true };

function mountList(pickColumn: DeskColumn | null, picked?: ReturnType<typeof ref<Array<string | number>>>, onFilter?: (values: Record<string, string>, asked: unknown) => void) {
  const rows = ref<DeskGridRow[]>([{ id: 1, name: 'Pen' }, { id: 2, name: 'Ink' }]);
  return mount(
    defineComponent({
      setup() {
        const layouts = useDeskGridLayouts({ storageKey: `pick-${Math.random()}`, catalog: { relations: [], fields: [{ key: 'id', label: 'Id', type: 'number' }, { key: 'name', label: 'Name', type: 'text' }], always: ['id'] }, columns });
        const designer = useDeskGridDesigner(layouts);
        return () =>
          h(DeskLayoutGrid, {
            layouts,
            designer,
            gridPaging: { page: 1, pageCount: 1, pageSize: 50 } as never,
            rowActions: () => [],
            rows: rows.value,
            'onUpdate:rows': (next: DeskGridRow[]) => (rows.value = next),
            ...(pickColumn ? { pickColumn } : {}),
            ...(onFilter ? { onFilter: (values: Record<string, string>) => onFilter(values, layouts.query.value) } : {}),
            ...(picked ? { picked: picked.value, 'onUpdate:picked': (ids: Array<string | number>) => (picked.value = ids) } : {}),
          } as never);
      },
    }),
    { attachTo: document.body },
  );
}

describe('DeskLayoutGrid picking', () => {
  it("draws the pick column before the layout's columns and keeps the picks in the page's list", async () => {
    const picked = ref<Array<string | number>>([2]);
    const wrapper = mountList(PICK, picked);
    await flushPromises();
    const grid = wrapper.findComponent(DeskGrid);
    expect((grid.props('columns') as DeskColumn[]).map((column) => column.id)).toEqual(['pick', 'name']);
    expect(grid.props('picked')).toEqual([2]);
    grid.vm.$emit('update:picked', [1, 2]);
    await flushPromises();
    expect(picked.value).toEqual([1, 2]);
    wrapper.unmount();
  });

  it('a typed filter reaches the layout first, then the page, which may clear its picks', async () => {
    const picked = ref<Array<string | number>>([2]);
    const heard = vi.fn((_values: Record<string, string>, _asked: unknown) => { picked.value = []; });
    const wrapper = mountList(PICK, picked, heard);
    await flushPromises();
    const grid = wrapper.findComponent(DeskGrid);
    grid.vm.$emit('sort', { column: 'name', descending: true });
    await flushPromises();
    expect(picked.value, 'a sort lists the same rows').toEqual([2]);
    grid.vm.$emit('filter', { name: 'pen' });
    await flushPromises();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard.mock.calls[0]![0]).toEqual({ name: 'pen' });
    expect(JSON.stringify(heard.mock.calls[0]![1])).toContain('pen');
    expect(grid.props('picked')).toEqual([]);
    wrapper.unmount();
  });

  it('without them the list is as before: no pick column, no picks list', async () => {
    const wrapper = mountList(null);
    await flushPromises();
    const grid = wrapper.findComponent(DeskGrid);
    expect((grid.props('columns') as DeskColumn[]).map((column) => column.id)).toEqual(['name']);
    expect(grid.props('picked')).toBeUndefined();
    wrapper.unmount();
  });
});
