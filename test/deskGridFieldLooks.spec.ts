import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import DeskCellBlocks from '../src/grid/DeskCellBlocks.vue';
import { blocksText, cellBlocks, cleanLayout, cloneLayout, shippedLayout } from '../src/grid/layout/compile';
import type { DeskFieldCatalog } from '../src/grid/layout/types';

const accounts: DeskFieldCatalog = {
  relations: [],
  fields: [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'status', label: 'Status', type: 'text' },
  ],
  always: ['id'],
};
const columns = [
  { id: 'name', header: 'Name' },
  { id: 'status', header: 'Status' },
];
const statusLook = {
  status: {
    style: { case: 'capitalize' as const },
    rules: [
      { when: 'this = "active"', tone: 'success' as const },
      { when: 'this = "inactive"', tone: 'danger' as const },
      { when: 'alert(1)', tone: 'danger' as const },
    ],
  },
};

describe('letter case and shipped field looks', () => {
  it('Default carries the page field look on that field only, cleaned; a copy keeps it', () => {
    const shipped = shippedLayout(columns, accounts, [], statusLook);
    expect(shipped.columns.map((column) => column.lines)).toEqual([
      [['name']],
      [[{ field: 'status', style: { case: 'capitalize' }, rules: [{ when: 'this = "active"', tone: 'success' }, { when: 'this = "inactive"', tone: 'danger' }] }]],
    ]);
    expect(shippedLayout(columns, accounts).columns[1]?.lines).toEqual([['status']]);
    const copy = cleanLayout({ ...cloneLayout(shipped), id: 'copy', name: 'Copy' }, accounts);
    expect(copy.columns[1]?.lines).toEqual(shipped.columns[1]?.lines);
  });

  it('status reads green when active, red when inactive, plain otherwise; rules and copy see the stored text', () => {
    const status = shippedLayout(columns, accounts, [], statusLook).columns[1]!;
    const draw = (value: unknown) => cellBlocks(status, { id: 1, status: value }, accounts)[0];
    expect(draw('active')).toEqual({ kind: 'line', spans: [{ text: 'active', tone: 'success', case: 'capitalize' }] });
    expect(draw('inactive')).toEqual({ kind: 'line', spans: [{ text: 'inactive', tone: 'danger', case: 'capitalize' }] });
    expect(draw('blocked')).toEqual({ kind: 'line', spans: [{ text: 'blocked', case: 'capitalize' }] });
    expect(blocksText([draw('active')!])).toBe('active');
  });

  it('cleaning keeps known cases only; the cell carries the class', () => {
    const cleaned = cleanLayout({ id: 'x', name: 'X', kind: 'menu', columns: [{ id: 'status', header: 'S', lines: [[{ field: 'status', style: { case: 'shout' as never } }]] }] }, accounts);
    expect(cleaned.columns[0]?.lines[0]?.[0]).toBe('status');
    const wrapper = mount(DeskCellBlocks, { props: { blocks: [{ kind: 'line', spans: [{ text: 'active', case: 'capitalize' }] }] } });
    expect(wrapper.get('.desk-cell-span').classes()).toContain('is-case-capitalize');
  });
});
