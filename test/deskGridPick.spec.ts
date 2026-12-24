import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import DeskGrid from '../src/grid/DeskGrid.vue';
import { configureDesk, deskHost } from '../src/host';
import { resolveGridKey, type GridKeyInput, type GridKeyState } from '../src/grid/keyboard';
import { DESK_PICK_LOOKS, nextPicked, pickColumnOf, pickHeader, pickRefusal, rowIdOf, spacePicks } from '../src/grid/pick';
import type { DeskColumn, DeskGridRow } from '../src/grid/types';

/**
 * Row picking (`grid/pick.ts`; owner 2026-12-02, after the party balance page's Yes/No dropdown per row): Y / N / Space
 * on the pick column, Space on any cell when picking is all the grid does, a double-click (never a single click),
 * Shift+Up/Down, Ctrl+A / Ctrl+Shift+A on the rows shown; `pickable` and `pickMax` refuse with a reason; picks by id.
 */
const key = (k: string, extra: Partial<GridKeyInput> = {}): GridKeyInput => ({ key: k, ctrl: false, meta: false, shift: false, alt: false, ...extra });
const state = (extra: Partial<GridKeyState> = {}): GridKeyState => ({ mode: 'report', rowCount: 4, colCount: 3, cursor: { row: 1, col: 0 }, editing: false, pageSize: 12, ...extra });
const pick = { onColumn: true, anywhere: true };

describe('pick rules', () => {
  const columns: DeskColumn[] = [{ id: 'pick', header: 'Pick', pick: true }, { id: 'name', header: 'Party' }, { id: 'qty', header: 'Qty' }];

  it('one pick column per grid', () => {
    expect(pickColumnOf(columns)?.id).toBe('pick');
    expect(pickColumnOf(columns.slice(1))).toBeNull();
    expect(() => pickColumnOf([...columns, { id: 'again', header: 'Again', pick: true }])).toThrow('one pick column');
  });

  it('Space picks from any cell when picking is all the grid does; not where other cells take typing; the page decides first', () => {
    const p = columns[0]!;
    expect(spacePicks('report', columns, p)).toBe(true);
    expect(spacePicks('list', columns, p)).toBe(true);
    expect(spacePicks('entry', columns, p)).toBe(false);
    expect(spacePicks('entry', columns.map((c) => (c.pick ? c : { ...c, readonly: true })), p)).toBe(true);
    expect(spacePicks('report', columns, p, false)).toBe(false);
    expect(spacePicks('entry', columns, p, true)).toBe(true);
    expect(spacePicks('report', columns.slice(1), null)).toBe(false);
  });

  it('ids kept in order without repeats; refusals: the page first, then the cap; the header counts', () => {
    expect(nextPicked([3, 1], [1, 5, 7], true)).toEqual([3, 1, 5, 7]);
    expect(nextPicked([3, 1, 5], [1, 9], false)).toEqual([3, 5]);
    const row = { id: 1, posted: true } as DeskGridRow;
    expect(pickRefusal(row, { pickable: (r) => (r.posted ? 'Already posted' : true), pickMax: 1, pickedCount: 5 })).toBe('Already posted');
    expect(pickRefusal({ id: 2 }, { pickMax: 5, pickedCount: 5 })).toBe('Only 5 can be picked');
    expect(pickRefusal({ id: 2 }, { pickMax: 5, pickedCount: 4 })).toBeNull();
    expect([pickHeader('Pick', 0), pickHeader('Pick', 3)]).toEqual(['Pick', 'Pick · 3']);
  });

  it('picks by model need row ids: a row without one is a mistake named at once', () => {
    expect(rowIdOf({ id: 'p-7' })).toBe('p-7');
    expect(() => rowIdOf({ name: 'no id' })).toThrow('needs an id on every row');
  });
});

describe('pick keys', () => {
  it('on the pick column: Y picks, N unpicks (any case), Space toggles', () => {
    expect(resolveGridKey(key('y'), state({ pick }))).toEqual({ type: 'pick', value: true });
    expect(resolveGridKey(key('N'), state({ pick }))).toEqual({ type: 'pick', value: false });
    expect(resolveGridKey(key(' '), state({ pick }))).toEqual({ type: 'pick', value: 'toggle' });
  });

  it('elsewhere: Space picks only when it may (anywhere); Y / N are not picks off the column (decoy: typed into the cell)', () => {
    expect(resolveGridKey(key(' '), state({ pick: { onColumn: false, anywhere: true } }))).toEqual({ type: 'pick', value: 'toggle' });
    expect(resolveGridKey(key(' '), state({ mode: 'entry', pick: { onColumn: false, anywhere: false } }))).toEqual({ type: 'startEdit', seed: ' ' });
    expect(resolveGridKey(key('y'), state({ mode: 'entry', pick: { onColumn: false, anywhere: true } }))).toEqual({ type: 'startEdit', seed: 'y' });
  });

  it('a search being typed keeps its Space ("hari bhai"); before any search, Space on any column picks (owner 2026-12-15)', () => {
    const anywhere = { onColumn: false, anywhere: true };
    expect(resolveGridKey(key(' '), state({ mode: 'list', pick: anywhere, typingFilter: true }))).toEqual({ type: 'filterKey', seed: ' ' });
    expect(resolveGridKey(key(' '), state({ mode: 'list', pick: anywhere }))).toEqual({ type: 'pick', value: 'toggle' });
    expect(resolveGridKey(key(' '), state({ mode: 'list', pick: anywhere, typingFilter: false }))).toEqual({ type: 'pick', value: 'toggle' });
  });

  it('Ctrl+A picks, Ctrl+Shift+A unpicks the rows shown; Shift+Down picks while moving; none of it while typing', () => {
    expect(resolveGridKey(key('a', { ctrl: true }), state({ pick }))).toEqual({ type: 'pickRows', value: true });
    expect(resolveGridKey(key('A', { ctrl: true, shift: true }), state({ pick }))).toEqual({ type: 'pickRows', value: false });
    expect(resolveGridKey(key('ArrowDown', { shift: true }), state({ pick }))).toEqual({ type: 'pickMove', row: 2, col: 0 });
    expect(resolveGridKey(key('y'), state({ pick, editing: true, mode: 'entry' })).type).not.toBe('pick');
    expect(resolveGridKey(key('y'), state()).type).not.toBe('pick');
  });
});

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const parties = (): DeskGridRow[] => [
  { id: 11, name: 'Shah', posted: false },
  { id: 12, name: 'Mehta', posted: true },
  { id: 13, name: 'Patel', posted: false },
];
const pickColumns: DeskColumn[] = [{ id: 'pick', header: 'Pick', pick: true }, { id: 'name', header: 'Party' }];

function grid(props: Record<string, unknown>) {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  return mount(DeskGrid, { props: { mode: 'report', rows: parties(), columns: pickColumns, ...props }, attachTo: document.body });
}

async function press(wrapper: ReturnType<typeof grid>, k: string, extra: KeyboardEventInit = {}): Promise<void> {
  await wrapper.get('.table-content').trigger('keydown', { key: k, ...extra });
  await flushPromises();
}

const lastPicked = (wrapper: ReturnType<typeof grid>) => wrapper.emitted('update:picked')?.at(-1)?.[0];

describe('a report grid that picks (v-model:picked)', () => {
  it('Y, Space, Ctrl+A and Ctrl+Shift+A change the ids; the header counts; nothing else is edited', async () => {
    const wrapper = grid({ picked: [] });
    await press(wrapper, 'y');
    expect(lastPicked(wrapper)).toEqual([11]);
    await wrapper.setProps({ picked: [11] });
    expect(wrapper.text()).toContain('Pick · 1');
    await press(wrapper, 'ArrowRight');
    await press(wrapper, ' ');
    expect(lastPicked(wrapper)).toEqual([]);
    await press(wrapper, 'a', { ctrlKey: true });
    expect(lastPicked(wrapper)).toEqual([11, 12, 13]);
    await wrapper.setProps({ picked: [11, 12, 13] });
    await press(wrapper, 'a', { ctrlKey: true, shiftKey: true });
    expect(lastPicked(wrapper)).toEqual([]);
    expect(wrapper.emitted('change')).toBeUndefined();
  });

  it('a refused row stays out and says why (pickable, pickMax)', async () => {
    const wrapper = grid({ picked: [], pickable: (row: DeskGridRow) => (row.posted ? 'Already posted' : true), pickMax: 1 });
    await press(wrapper, 'a', { ctrlKey: true });
    expect(lastPicked(wrapper)).toEqual([11]);
    expect(wrapper.text()).toContain('Already posted');
  });

  it('a double-click picks; a single click only moves there', async () => {
    const wrapper = grid({ picked: [] });
    const cell = wrapper.findAll('td').find((td) => td.attributes('data-col') === 'pick') ?? wrapper.findAll('tbody td')[0]!;
    await cell.trigger('mousedown');
    await flushPromises();
    expect(wrapper.emitted('update:picked')).toBeUndefined();
    await cell.trigger('dblclick');
    await flushPromises();
    expect(lastPicked(wrapper)).toEqual([11]);
  });
});

describe('a list that picks and searches as you type', () => {
  it('"ha b" typed on the name column stays one search, nothing picked; Esc drops it; then Space picks the row', async () => {
    const wrapper = grid({ mode: 'list', picked: [] });
    await press(wrapper, 'ArrowRight');
    for (const k of ['h', 'a', ' ', 'b']) await press(wrapper, k);
    expect(wrapper.emitted('update:picked'), 'the space went into the search').toBeUndefined();
    expect(wrapper.get('.desk-filter-draft').text()).toContain('“ha b”');
    await press(wrapper, 'Escape');
    await press(wrapper, ' ');
    expect(lastPicked(wrapper)).toEqual([11]);
  });

  it('an entry grid of read-only cells that searches as you type: Space first picks; once typing, Space is text', async () => {
    const wrapper = grid({ mode: 'entry', showFilter: true, picked: [], columns: [pickColumns[0]!, { ...pickColumns[1]!, readonly: true }] });
    await press(wrapper, 'ArrowRight');
    await press(wrapper, ' ');
    expect(lastPicked(wrapper)).toEqual([11]);
    await wrapper.setProps({ picked: [11] });
    const before = wrapper.emitted('update:picked')?.length;
    for (const k of ['h', ' ', 'b']) await press(wrapper, k);
    expect(wrapper.emitted('update:picked')?.length, 'no pick while typing').toBe(before);
    expect(wrapper.get('.desk-filter-draft').text()).toContain('“h b”');
  });
});

describe('how a pick shows', () => {
  it('the pick cell has its box (empty until picked, then full) and the picked row its own class for the theme colour', async () => {
    const wrapper = grid({ picked: [12] });
    const pickCells = wrapper.findAll('td.is-pick');
    expect(pickCells).toHaveLength(3);
    expect(pickCells.map((td) => td.find('.desk-cell-check').classes().find((c) => c.startsWith('is-')))).toEqual(['is-empty', 'is-full', 'is-empty']);
    const rows = wrapper.findAll('tbody tr').filter((tr) => tr.find('td.is-pick').exists());
    expect(rows.map((tr) => tr.classes().includes('is-picked'))).toEqual([false, true, false]);
  });
});

describe('an entry grid that picks on the row field', () => {
  it('Y sets the row field and reports the change; Space in an editable cell is typed, not a pick', async () => {
    const rows = parties();
    const wrapper = grid({ mode: 'entry', rows, columns: [pickColumns[0]!, { id: 'name', header: 'Party' }] });
    await press(wrapper, 'y');
    expect(rows[0]!.pick).toBe(true);
    expect(wrapper.emitted('change')?.[0]?.[0]).toMatchObject({ columnId: 'pick', value: true });
    await press(wrapper, 'ArrowRight');
    await press(wrapper, ' ');
    expect(rows[0]!.pick).toBe(true);
  });
});

describe('pick looks', () => {
  it('every look, the project default, a grid of its own and a project-made look: same mark and same Space, only the class differs', async () => {
    const css = readFileSync('src/theme/desk-grid.css', 'utf8');
    const before = deskHost();
    const draw = async (project: string | undefined, own: string | undefined) => {
      configureDesk({ ...before, ...(project ? { pickLook: () => project } : {}) });
      const columns = [{ ...pickColumns[0]!, ...(own ? { pickLook: own } : {}) }, pickColumns[1]!];
      const wrapper = grid({ columns, picked: [12] });
      const cells = wrapper.findAll('td.is-pick');
      const seen = {
        looks: cells[0]!.classes().filter((name) => name.startsWith('is-pick-')),
        marks: cells.map((cell) => cell.get('.desk-cell-check').classes()[1]),
      };
      await press(wrapper, ' ');
      const picked = lastPicked(wrapper);
      wrapper.unmount();
      expect(seen.marks, `${project} ${own}`).toEqual(['is-empty', 'is-full', 'is-empty']);
      expect(picked, `${project} ${own}`).toEqual([12, 11]);
      return seen.looks;
    };
    try {
      for (const { value } of DESK_PICK_LOOKS) {
        const looks = value === 'box' ? [] : ['is-pick-icon', `is-pick-look-${value}`];
        expect(await draw(value, undefined), value).toEqual(looks);
        expect(await draw('tick', value), `${value} on the column`).toEqual(looks);
        if (value !== 'box') expect(css, value).toMatch(new RegExp(`td\\.is-pick-look-${value}[ ,]`));
      }
      expect(await draw(undefined, undefined)).toEqual([]);
      expect(await draw('star', undefined)).toEqual(['is-pick-icon', 'is-pick-look-star']);
    } finally {
      configureDesk(before);
    }
  });
});
