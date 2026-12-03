import { describe, expect, it } from 'vitest';
import { cellText } from '../src/grid/display';
import { datePrefs } from '../src/date/datePrefs';

describe("a column's empty text", () => {
  it('a blank cell shows it; a date still shows in the desk date format (an open end date: "open", else 31/03/2027)', () => {
    datePrefs.value = { ...datePrefs.value, show: 'dd/mm/yyyy' };
    const to = { id: 'to', header: 'To', type: 'date' as const, emptyText: 'open' };
    expect([cellText(to, { to: null }), cellText(to, { to: '' }), cellText(to, {})]).toEqual(['open', 'open', 'open']);
    expect(cellText(to, { to: '2027-03-31' })).toBe(cellText({ id: 'to', header: 'To', type: 'date' }, { to: '2027-03-31' }));
    expect(cellText(to, { to: '2027-03-31' })).not.toBe('2027-03-31');
  });
});
