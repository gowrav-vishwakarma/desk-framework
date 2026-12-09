import { describe, expect, it } from 'vitest';
import { cellText } from '../src/grid/display';
import { datePrefs } from '../src/date/datePrefs';
import { catalogFromColumns } from '../src/grid/layout/catalogFromColumns';
import { formatFieldValue } from '../src/grid/layout/compile';

describe("a column's empty text", () => {
  it('a blank cell shows it; a date still shows in the desk date format (an open end date: "open", else 31/03/2027)', () => {
    datePrefs.value = { ...datePrefs.value, show: 'dd/mm/yyyy' };
    const to = { id: 'to', header: 'To', type: 'date' as const, emptyText: 'open' };
    expect([cellText(to, { to: null }), cellText(to, { to: '' }), cellText(to, {})]).toEqual(['open', 'open', 'open']);
    expect(cellText(to, { to: '2027-03-31' })).toBe(cellText({ id: 'to', header: 'To', type: 'date' }, { to: '2027-03-31' }));
    expect(cellText(to, { to: '2027-03-31' })).not.toBe('2027-03-31');
  });

  it('a layout grid (DeskLayoutGrid, built from the columns) shows it too', () => {
    datePrefs.value = { ...datePrefs.value, show: 'dd/mm/yyyy' };
    const { catalog } = catalogFromColumns([{ id: 'to', header: 'To', type: 'date', emptyText: 'open' }]);
    const field = catalog.fields.find((f) => f.key === 'to');
    expect([formatFieldValue(field, null, {}), formatFieldValue(field, '', {}), formatFieldValue(field, '2027-03-31', {})]).toEqual(['open', 'open', '31/03/2027']);
  });
});

describe('a derived column (no model fields)', () => {
  it('takes no filter unless it says so; then its type comes along (a number filter on a count)', () => {
    const { catalog } = catalogFromColumns([
      { id: 'printStatus', header: 'Print status', fields: [], filterable: true },
      { id: 'printCount', header: 'Print count', fields: [], filterable: true, type: 'number' },
      { id: 'itemCount', header: 'Items', fields: [], type: 'number' },
    ]);
    const field = (key: string) => catalog.fields.find((f) => f.key === key);
    expect([field('printStatus')?.filterable, field('printCount')?.filterable, field('itemCount')?.filterable]).toEqual([true, true, false]);
    expect([field('printStatus')?.type, field('printCount')?.type, field('itemCount')?.type]).toEqual(['text', 'number', 'text']);
  });
});
