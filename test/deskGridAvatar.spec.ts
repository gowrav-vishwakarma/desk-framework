import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import DeskCellBlocks from '../src/grid/DeskCellBlocks.vue';
import { avatarHue, avatarInitials } from '../src/grid/layout/avatar';
import { blocksText, cellBlocks, cleanLayout } from '../src/grid/layout/compile';
import type { DeskFieldCatalog } from '../src/grid/layout/types';

const people: DeskFieldCatalog = {
  relations: [],
  fields: [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'code', label: 'Code', type: 'text' },
  ],
  always: ['id'],
};

describe('initials avatar look', () => {
  it('takes up to two initials and a hue fixed per name', () => {
    expect(['Ravi Kumar', 'ravi', 'Asha  K. Patel', 'M/s. Shree Traders', '  ', '42 Brothers', 'Ünal Öz'].map(avatarInitials)).toEqual([
      'RK', 'RA', 'AK', 'MS', '', '4B', 'ÜÖ',
    ]);
    expect(avatarHue('Ravi Kumar')).toBe(avatarHue(' ravi kumar '));
    expect(avatarHue('Ravi Kumar')).not.toBe(avatarHue('Asha Patel'));
    expect(avatarHue('Ravi Kumar')).toBeGreaterThanOrEqual(0);
    expect(avatarHue('Ravi Kumar')).toBeLessThan(360);
  });

  it('draws the circle before the value; a rule can switch it on; the text for copy and search stays the name', () => {
    const column = {
      id: 'name',
      header: 'Name',
      lines: [[{ field: 'name', style: { look: 'avatar' as const } }], [{ field: 'code', rules: [{ when: 'code is empty', look: 'avatar' as const }] }]],
    };
    const blocks = cellBlocks(column, { id: 1, name: 'Ravi Kumar', code: 'C-1' }, people);
    expect(blocks[0]).toEqual({ kind: 'line', spans: [{ text: 'Ravi Kumar', look: 'avatar', avatar: { initials: 'RK', hue: avatarHue('Ravi Kumar') } }] });
    expect(blocks[1]).toEqual({ kind: 'text', text: 'C-1' });
    expect(blocksText(blocks)).toBe('Ravi Kumar / C-1');
    expect(cellBlocks(column, { id: 2, name: '', code: 'C-2' }, people)).toEqual([{ kind: 'text', text: 'C-2' }]);
    const cleaned = cleanLayout({ id: 'x', name: 'X', kind: 'menu', columns: [column] }, people);
    expect(cleaned.columns[0]?.lines[0]?.[0]).toEqual({ field: 'name', style: { look: 'avatar' } });

    const wrapper = mount(DeskCellBlocks, { props: { blocks } });
    const circle = wrapper.get('.desk-cell-avatar');
    expect(circle.attributes('data-initials')).toBe('RK');
    expect(circle.attributes('style')).toContain(`--desk-avatar-hue: ${avatarHue('Ravi Kumar')}`);
    // The initials are drawn by the style: the cell's own text is the name alone.
    expect(wrapper.get('.desk-cell-span.is-avatar').text()).toBe('Ravi Kumar');
    // The value has a box of its own (CSS can cut it with "…"); a value without initials needs none.
    expect(wrapper.findAll('.desk-cell-avatar-text').map((box) => box.text())).toEqual(['Ravi Kumar']);
  });
});
