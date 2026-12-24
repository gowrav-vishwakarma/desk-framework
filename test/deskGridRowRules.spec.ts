import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DeskGrid from '../src/grid/DeskGrid.vue';
import { cleanLayout, cloneLayout, fieldScalar, ruleFieldKeys, shippedLayout } from '../src/grid/layout/compile';
import { cleanRowRules, rowClassFor, rowRuleKeys } from '../src/grid/layout/rowRules';
import type { DeskFieldCatalog, DeskRowRule } from '../src/grid/layout/types';
import type { DeskGridRow } from '../src/grid/types';

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

afterEach(() => vi.unstubAllGlobals());

const books: DeskFieldCatalog = {
  relations: [{ path: 'tags', label: 'Tags', many: true }],
  fields: [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'kind', label: 'Kind', type: 'text' },
    { key: 'isSystem', label: 'System', type: 'boolean' },
    { key: 'overdueDays', label: 'Overdue days', type: 'number' },
    { key: 'tags.name', label: 'Tag', type: 'text' },
  ],
  always: ['id'],
};
const allowed = ruleFieldKeys(books);
const classOf = (rules: DeskRowRule[]) => rowClassFor<DeskGridRow>(rules, allowed, (row, key) => fieldScalar(row, key, books));

describe('row rules', () => {
  it('keeps only rules that parse against the catalog and change something, at most five', () => {
    const rules = cleanRowRules(
      [
        { when: 'isSystem = "Yes"', tint: 'grey' },
        { when: 'alert(1)', tint: 'red' },
        { when: 'tags.name = "x"', tint: 'red' },
        { when: 'overdueDays > 60' },
        { when: 'overdueDays > 30', tint: 'pink', muted: true },
        { when: '  kind = "cancelled"  ', strike: true, bold: true },
        ...Array.from({ length: 6 }, (_, i) => ({ when: `overdueDays > ${i}`, tint: 'blue' })),
      ],
      allowed,
    );
    expect(rules.slice(0, 3)).toEqual([
      { when: 'isSystem = "Yes"', tint: 'grey' },
      { when: 'overdueDays > 30', muted: true },
      { when: 'kind = "cancelled"', strike: true, bold: true },
    ]);
    expect(rules).toHaveLength(5);
    expect(cleanRowRules('nope', allowed)).toEqual([]);
  });

  it('gives a row the first matching rule only; other rows get nothing', () => {
    const rowClass = classOf([
      { when: 'kind = "cancelled"', tint: 'red', strike: true },
      { when: 'isSystem = "Yes"', tint: 'grey', muted: true },
      { when: 'overdueDays > 60', tint: 'amber', bold: true },
    ])!;
    const rows = [
      { id: 1, name: 'Cash', isSystem: true, overdueDays: 0 },
      { id: 2, name: 'Void', kind: 'cancelled', isSystem: true, overdueDays: 90 },
      { id: 3, name: 'Late', isSystem: false, overdueDays: 75 },
      { id: 4, name: 'Ravi', isSystem: false, overdueDays: 10 },
      { id: 5, name: 'Bare' },
    ];
    expect(rows.map((row) => rowClass(row))).toEqual([
      'desk-row-tint-grey desk-row-muted',
      'desk-row-tint-red desk-row-strike',
      'desk-row-tint-amber desk-row-bold',
      '',
      '',
    ]);
    expect(classOf([])).toBeUndefined();
    expect(rowRuleKeys([{ when: 'isSystem = "Yes" or overdueDays > 60', tint: 'grey' }], allowed).sort()).toEqual(['isSystem', 'overdueDays']);
  });

  it('ships with Default, survives cleaning and Duplicate', () => {
    const shipped = shippedLayout([{ id: 'name', header: 'Name' }], books, [{ when: 'isSystem = "Yes"', tint: 'grey' }, { when: 'bad(', tint: 'red' }]);
    expect(shipped.rowRules).toEqual([{ when: 'isSystem = "Yes"', tint: 'grey' }]);
    expect(shippedLayout([{ id: 'name', header: 'Name' }], books).rowRules).toBeUndefined();
    const copy = { ...cloneLayout(shipped), id: 'copy', name: 'Copy of Default' };
    expect(cleanLayout(copy, books).rowRules).toEqual([{ when: 'isSystem = "Yes"', tint: 'grey' }]);
    expect(cleanLayout({ ...copy, rowRules: [{ when: 'missing = 1', tint: 'red' }] }, books).rowRules).toBeUndefined();
  });

  it('the grid puts the class on the row', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    const rowClass = classOf([{ when: 'isSystem = "Yes"', tint: 'grey' }])!;
    const wrapper = mount(DeskGrid, {
      props: {
        mode: 'list',
        rows: [
          { id: 1, name: 'Cash', isSystem: true },
          { id: 2, name: 'Ravi', isSystem: false },
        ],
        columns: [{ id: 'name', header: 'Name' }],
        rowClass,
      },
      attachTo: document.body,
    });
    await flushPromises();
    const rows = wrapper.findAll('tbody tr').filter((tr) => tr.find('td').exists());
    expect(rows[0]?.classes()).toContain('desk-row-tint-grey');
    expect(rows[1]?.classes()).not.toContain('desk-row-tint-grey');
    wrapper.unmount();
  });
});
