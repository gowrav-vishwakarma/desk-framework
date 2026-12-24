import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { useDeskGridLayouts, type DeskGridLayoutsApi } from '../src/grid/layout/useDeskGridLayouts';
import DeskCellBlocks from '../src/grid/DeskCellBlocks.vue';
import { barFieldKeys, barFraction, barScaleOf, sameBarScale } from '../src/grid/layout/bars';
import { blocksText, cellBlocks, layoutColumns, readPath } from '../src/grid/layout/compile';
import type { DeskFieldCatalog, DeskGridLayout } from '../src/grid/layout/types';

const stored = new Map<string, unknown>();
vi.mock('../src/storage/deskPrefs', () => ({
  readDeskPref: vi.fn((key: string) => Promise.resolve(stored.get(key) ?? null)),
  writeDeskPref: vi.fn((key: string, value: unknown) => {
    stored.set(key, value);
    return Promise.resolve();
  }),
}));

const sales: DeskFieldCatalog = {
  relations: [],
  fields: [
    { key: 'party', label: 'Party', type: 'text' },
    { key: 'amount', label: 'Amount', type: 'number' },
    { key: 'balance', label: 'Balance', type: 'number' },
  ],
  always: ['id'],
};
const layout: DeskGridLayout = {
  id: 'x',
  name: 'X',
  kind: 'menu',
  columns: [
    { id: 'party', header: 'Party', lines: [['party']] },
    { id: 'amount', header: 'Amount', lines: [[{ field: 'amount', style: { look: 'bar' } }]] },
    { id: 'balance', header: 'Balance', lines: [[{ field: 'balance', rules: [{ when: 'this > 0', look: 'bar' }] }]] },
  ],
};
const rows = [
  { id: 1, party: 'Ravi', amount: 400, balance: 100 },
  { id: 2, party: 'Asha', amount: '1,000', balance: -50 },
  { id: 3, party: 'Old', amount: null, balance: 0 },
  { id: 4, party: 'Back', amount: -250, balance: 20 },
];

describe('data bar look', () => {
  it('knows its fields, by look or by rule, and scales each to the page largest size', () => {
    expect(barFieldKeys(layout).sort()).toEqual(['amount', 'balance']);
    const scale = barScaleOf(barFieldKeys(layout), rows, readPath);
    expect([...scale]).toEqual([['amount', 1000], ['balance', 100]]);
    expect(barScaleOf(['amount'], [{ amount: null }, { amount: 'x' }], readPath).size).toBe(0);
    expect(sameBarScale(scale, barScaleOf(barFieldKeys(layout), [...rows], readPath))).toBe(true);
    expect(sameBarScale(scale, new Map([['amount', 1000]]))).toBe(false);
    expect([barFraction(400, 1000), barFraction(-250, 1000), barFraction('x', 1000), barFraction(5, undefined), barFraction(3, 9)]).toEqual([0.4, -0.25, undefined, undefined, 0.333]);
  });

  it('draws the share on the value; a rule can turn it on; without a scale it is plain text', () => {
    const scale = barScaleOf(barFieldKeys(layout), rows, readPath);
    const amount = layout.columns[1]!;
    const balance = layout.columns[2]!;
    expect(cellBlocks(amount, rows[1]!, sales, {}, scale)[0]).toEqual({ kind: 'line', spans: [{ text: '1,000', look: 'bar', bar: 1 }] });
    expect(cellBlocks(amount, rows[3]!, sales, {}, scale)[0]).toEqual({ kind: 'line', spans: [{ text: '-250', look: 'bar', bar: -0.25 }] });
    expect(cellBlocks(balance, rows[0]!, sales, {}, scale)[0]).toEqual({ kind: 'line', spans: [{ text: '100', look: 'bar', bar: 1 }] });
    expect(cellBlocks(balance, rows[1]!, sales, {}, scale)[0]).toEqual({ kind: 'text', text: '-50' });
    expect(cellBlocks(amount, rows[0]!, sales)[0]).toEqual({ kind: 'line', spans: [{ text: '400', look: 'bar' }] });
    expect(blocksText(cellBlocks(amount, rows[0]!, sales, {}, scale))).toBe('400');
  });

  it('a layout column reads the scale while it draws, so a new page rescales', () => {
    let scale: ReadonlyMap<string, number> = new Map([['amount', 800]]);
    const [, amount] = layoutColumns(layout, sales, {}, () => scale);
    expect(amount!.blocks!(rows[0]!)).toEqual([{ kind: 'line', spans: [{ text: '400', look: 'bar', bar: 0.5 }] }]);
    scale = new Map([['amount', 400]]);
    expect(amount!.blocks!(rows[0]!)).toEqual([{ kind: 'line', spans: [{ text: '400', look: 'bar', bar: 1 }] }]);
  });

  it('draws a track with a fill as long as the share; a negative one in its own colour', () => {
    const wrapper = mount(DeskCellBlocks, {
      props: { blocks: [{ kind: 'line', spans: [{ text: '400', look: 'bar', bar: 0.4 }] }, { kind: 'line', spans: [{ text: '-250', look: 'bar', bar: -0.25 }] }] },
    });
    const bars = wrapper.findAll('.desk-cell-bar');
    expect(bars[0]!.get('i').attributes('style')).toContain('width: 40%');
    expect(bars[1]!.classes()).toContain('is-negative');
    expect(bars[1]!.get('i').attributes('style')).toContain('width: 25%');
    expect(wrapper.findAll('.desk-cell-span')[0]!.text()).toBe('400');
  });

  it('the list rescales once per page: a page with the same largest values keeps the same scale', async () => {
    stored.set('grid-layouts:bars-test', { version: 1, active: 'x', layouts: [layout] });
    let api: DeskGridLayoutsApi | null = null;
    mount(defineComponent({ setup() {
      api = useDeskGridLayouts({ storageKey: 'bars-test', catalog: sales, columns: [{ id: 'party', header: 'Party' }] });
      return () => h('div');
    } }));
    await flushPromises();
    const layouts = api! as DeskGridLayoutsApi;
    expect(layouts.barKeys.value.sort()).toEqual(['amount', 'balance']);
    layouts.measureBars(rows);
    const amount = layouts.columns.value.find((column) => column.id === 'amount')!;
    expect(amount.blocks!(rows[0]!)).toEqual([{ kind: 'line', spans: [{ text: '400', look: 'bar', bar: 0.4 }] }]);
    const before = amount.blocks!;
    layouts.measureBars(rows.map((row) => ({ ...row })));
    expect(layouts.columns.value.find((column) => column.id === 'amount')!.blocks).toBe(before);
    layouts.measureBars([{ id: 9, party: 'Big', amount: 4000, balance: 1 }]);
    expect(amount.blocks!(rows[0]!)).toEqual([{ kind: 'line', spans: [{ text: '400', look: 'bar', bar: 0.1 }] }]);
  });
});
