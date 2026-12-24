import { afterEach, describe, expect, it, vi } from 'vitest';
import { fieldScalar, ruleFieldKeys } from '../src/grid/layout/compile';
import { evalRule, parseRule, ruleDayNumber } from '../src/grid/layout/ruleExpr';
import { rowLookFor } from '../src/grid/layout/rowRules';
import type { DeskFieldCatalog } from '../src/grid/layout/types';

afterEach(() => vi.useRealTimers());

const bills: DeskFieldCatalog = {
  relations: [],
  fields: [
    { key: 'billNo', label: 'Bill no', type: 'text' },
    { key: 'billDate', label: 'Bill date', type: 'date' },
    { key: 'dueDate', label: 'Due date', type: 'date' },
    { key: 'balance', label: 'Balance', type: 'number' },
  ],
  always: ['id'],
};
const allowed = ruleFieldKeys(bills);

describe('today in conditions', () => {
  it('reads a business date as whole days, without a time zone shift', () => {
    expect(ruleDayNumber('2026-12-24')! - ruleDayNumber('2026-11-24')!).toBe(30);
    expect(ruleDayNumber('2026-12-24T23:30:00+05:30')).toBe(ruleDayNumber('2026-12-24'));
    expect([ruleDayNumber('24/12/2026'), ruleDayNumber(20261224), ruleDayNumber(null)]).toEqual([undefined, undefined, undefined]);
    expect(parseRule('dueDate < today and balance > 0', allowed).ok).toBe(true);
    expect(parseRule('today', allowed).ok).toBe(false);
  });

  it('greys nothing and tints overdue and long-open bills by the device date, a date literal too', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 10, 9, 0, 0));
    const look = rowLookFor(
      [
        { when: 'dueDate < today and balance > 0', tint: 'red' },
        { when: 'today - billDate > 45', tint: 'amber' },
        { when: 'billDate >= "2027-01-01"', tint: 'blue' },
      ],
      allowed,
      (row, key) => fieldScalar(row, key, bills),
    )!;
    const rows = [
      { id: 1, billNo: 'A', billDate: '2026-12-20', dueDate: '2027-01-09', balance: 500 },
      { id: 2, billNo: 'B', billDate: '2026-12-20', dueDate: '2027-01-09', balance: 0 },
      { id: 3, billNo: 'C', billDate: '2026-11-20', dueDate: '2027-02-01', balance: 10 },
      { id: 4, billNo: 'D', billDate: '2027-01-05', dueDate: '2027-01-10', balance: 10 },
      { id: 5, billNo: 'E', billDate: '2026-12-30', dueDate: '2027-01-10', balance: 10 },
      { id: 6, billNo: 'F', billDate: null, dueDate: null, balance: 10 },
    ];
    expect(rows.map((row) => look.rowClass(row))).toEqual(['desk-row-tint-red', '', 'desk-row-tint-amber', 'desk-row-tint-blue', '', '']);
  });

  it('a field condition sees today too, and the date moves with the clock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 5, 1, 9, 0, 0));
    const ast = parseRule('this < today', allowed).ast!;
    const row = { id: 1, dueDate: '2027-05-31' };
    const env = { self: fieldScalar(row, 'dueDate', bills), field: (key: string) => fieldScalar(row, key, bills) };
    expect(evalRule(ast, env)).toBe(true);
    vi.setSystemTime(new Date(2027, 4, 20, 9, 0, 0));
    expect(evalRule(ast, env)).toBe(false);
  });
});
