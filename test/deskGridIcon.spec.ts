import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import DeskCellBlocks from '../src/grid/DeskCellBlocks.vue';
import { blocksText, cellBlocks, cleanLayout } from '../src/grid/layout/compile';
import type { DeskFieldCatalog } from '../src/grid/layout/types';

const accounts: DeskFieldCatalog = {
  relations: [],
  fields: [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'kind', label: 'Kind', type: 'text' },
    { key: 'gstError', label: 'GST error', type: 'text' },
  ],
  always: ['id'],
};

describe('field icon', () => {
  const column = {
    id: 'name',
    header: 'Name',
    lines: [[{
      field: 'name',
      style: { icon: 'star' as const },
      rules: [
        { when: 'kind = "system"', icon: 'lock' as const, tone: 'muted' as const },
        { when: 'gstError is not empty', icon: 'warning' as const, tone: 'danger' as const },
        { when: 'kind = "plain"', icon: 'none' as const },
      ],
    }]],
  };

  it('a field shows its icon; the first matching rule swaps it or takes it away', () => {
    const look = (row: Record<string, unknown>) => cellBlocks(column, { id: 1, name: 'Cash', ...row }, accounts)[0];
    expect(look({})).toEqual({ kind: 'line', spans: [{ text: 'Cash', icon: 'star' }] });
    expect(look({ kind: 'system' })).toEqual({ kind: 'line', spans: [{ text: 'Cash', icon: 'lock', tone: 'muted' }] });
    expect(look({ gstError: 'bad GSTIN' })).toEqual({ kind: 'line', spans: [{ text: 'Cash', icon: 'warning', tone: 'danger' }] });
    expect(look({ kind: 'plain' })).toEqual({ kind: 'text', text: 'Cash' });
    expect(blocksText([look({ kind: 'system' })!])).toBe('Cash');
  });

  it('cleaning keeps known icons only', () => {
    const cleaned = cleanLayout(
      { id: 'x', name: 'X', kind: 'menu', columns: [{ ...column, lines: [[{ field: 'name', style: { icon: 'skull' as never }, rules: [{ when: 'kind = "x"', icon: 'rocket' as never }, { when: 'kind = "y"', icon: 'flag' as const }] }]] }] },
      accounts,
    );
    expect(cleaned.columns[0]?.lines[0]?.[0]).toEqual({ field: 'name', rules: [{ when: 'kind = "y"', icon: 'flag' }] });
  });

  it('draws one quiet element before the value', () => {
    const wrapper = mount(DeskCellBlocks, { props: { blocks: [{ kind: 'line', spans: [{ text: 'Cash', icon: 'lock' }] }] } });
    expect(wrapper.get('.desk-cell-icon').classes()).toContain('is-lock');
    expect(wrapper.get('.desk-cell-icon').attributes('aria-hidden')).toBe('true');
    expect(wrapper.get('.desk-cell-span').text()).toBe('Cash');
  });
});
