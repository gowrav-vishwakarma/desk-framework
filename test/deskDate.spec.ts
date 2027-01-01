import { describe, expect, it } from 'vitest';
import { formatDeskDate, formatDeskMonth, maskDateDigits, parseDeskDate, parseDeskMonth } from '../src/date/deskDate';
import { parseEditorValue } from '../src/grid/display';

const today = '2026-10-12';
const dmy = { order: 'dmy' as const, today };
const ymd = { order: 'ymd' as const, today };

describe('parseDeskDate', () => {
  it('reads a day, a day and month, and a full date in day-month order', () => {
    expect(parseDeskDate('12', dmy)).toBe('2026-10-12');
    expect(parseDeskDate('12/9', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('12/09/26', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('12/09/2026', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('12-09-2026', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('12.09.2026', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('12 09 2026', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('03/04', dmy)).toBe('2026-04-03');
  });

  it('reads compact digits and a stored ISO date', () => {
    expect(parseDeskDate('120926', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('12092026', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('20260912', ymd)).toBe('2026-09-12');
    expect(parseDeskDate('2026-09-12', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('2026-09-12T10:00:00.000Z', dmy)).toBe('2026-09-12');
  });

  it('reads month names in either order', () => {
    expect(parseDeskDate('12 sep 2026', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('12 SEP 2026', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('12 sept 26', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('12sep', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('12sep2026', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('sep 12 2026', dmy)).toBe('2026-09-12');
    expect(parseDeskDate('sep12', dmy)).toBe('2026-09-12');
  });

  it('reads today, yesterday, and a day offset', () => {
    expect(parseDeskDate('t', dmy)).toBe(today);
    expect(parseDeskDate('today', dmy)).toBe(today);
    expect(parseDeskDate('y', dmy)).toBe('2026-10-11');
    expect(parseDeskDate('yesterday', dmy)).toBe('2026-10-11');
    expect(parseDeskDate('+3', dmy)).toBe('2026-10-15');
    expect(parseDeskDate('-1', dmy)).toBe('2026-10-11');
  });

  it('reads a two-digit year as 20yy and follows year-month order', () => {
    expect(parseDeskDate('12/09/99', dmy)).toBe('2099-09-12');
    expect(parseDeskDate('03/04', ymd)).toBe('2003-04-12');
    expect(parseDeskDate('2026-09-12', ymd)).toBe('2026-09-12');
  });

  it('fills a missing year from the calendar or the financial year', () => {
    const fy = { order: 'dmy' as const, today, year: 'fy' as const, fyStart: 2026 };
    expect(parseDeskDate('2 feb', dmy)).toBe('2026-02-02');
    expect(parseDeskDate('2 feb', fy)).toBe('2027-02-02');
    expect(parseDeskDate('2 oct', fy)).toBe('2026-10-02');
    expect(parseDeskDate('2 feb 2026', fy)).toBe('2026-02-02');
    expect(parseDeskDate('2/2', fy)).toBe('2027-02-02');
    expect(parseDeskDate('2feb', fy)).toBe('2027-02-02');
    expect(parseDeskDate('2 feb', { order: 'dmy', today, year: 'fy' })).toBe('2027-02-02');
  });

  it('rejects an empty value and an impossible day', () => {
    expect(parseDeskDate('', dmy)).toBeNull();
    expect(parseDeskDate('   ', dmy)).toBeNull();
    expect(parseDeskDate('31/02/2026', dmy)).toBeNull();
    expect(parseDeskDate('29/02/2023', dmy)).toBeNull();
    expect(parseDeskDate('29/02/2024', dmy)).toBe('2024-02-29');
    expect(parseDeskDate('nope', dmy)).toBeNull();
  });
});

describe('formatDeskDate', () => {
  it('shows a stored date in the chosen face', () => {
    expect(formatDeskDate('2026-09-12', 'dd/mm/yyyy')).toBe('12/09/2026');
    expect(formatDeskDate('2026-09-12', 'dd-mm-yyyy')).toBe('12-09-2026');
    expect(formatDeskDate('2026-09-12', 'dd MMM yyyy')).toBe('12 Sep 2026');
    expect(formatDeskDate('2026-09-12', 'yyyy-mm-dd')).toBe('2026-09-12');
    expect(formatDeskDate('2026-09-12T00:00:00.000Z', 'dd/mm/yyyy')).toBe('12/09/2026');
    expect(formatDeskDate('not a date', 'dd/mm/yyyy')).toBe('not a date');
  });
});

describe('maskDateDigits', () => {
  it('groups digits with the show separator', () => {
    expect(maskDateDigits('12092026', 'dd/mm/yyyy')).toBe('12/09/2026');
    expect(maskDateDigits('1209', 'dd/mm/yyyy')).toBe('12/09');
    expect(maskDateDigits('20260912', 'yyyy-mm-dd')).toBe('2026-09-12');
    expect(maskDateDigits('12092026', 'dd MMM yyyy')).toBe('12 09 2026');
  });
});

describe('parseDeskMonth', () => {
  it('reads a month and year typed any usual way, stored as the 1st of the month', () => {
    const typed = ['03/2027', '3/27', '3 27', '3-2027', 'mar 27', 'Mar 2027', 'MARCH 2027', '27 mar', '2027 mar', 'mar27', 'march2027', '2027-03', '2027/3', '0327', '032027'];
    for (const text of typed) expect(parseDeskMonth(text), text).toBe('2027-03-01');
  });

  it('a stored date or datetime keeps its month', () => {
    expect(parseDeskMonth('2027-03-15')).toBe('2027-03-01');
    expect(parseDeskMonth('2027-12-31T00:00:00.000Z')).toBe('2027-12-01');
  });

  it('empty is null; a month alone, a month over 12, a 3-digit year or a stray word is not a month', () => {
    for (const text of ['', '   ', 'mar', '13/2027', '0/2027', '3/202', 'foo 27', '3/27/1', '1327', '2027-13', 'today']) expect(parseDeskMonth(text), text).toBeNull();
  });
});

describe('formatDeskMonth', () => {
  it('shows a stored month as `Mar 2027`; other text unchanged', () => {
    expect(formatDeskMonth('2027-03-01')).toBe('Mar 2027');
    expect(formatDeskMonth('2026-12-01T00:00:00.000Z')).toBe('Dec 2026');
    expect(formatDeskMonth('3/27x')).toBe('3/27x');
  });
});

describe('a month column (grid)', () => {
  it('shows `Mar 2027` at rest and in its editor; a typed month is kept as the 1st; the header filter is a date filter', async () => {
    const { cellText, editorText, parseEditorValue } = await import('../src/grid/display');
    const { headerFilterKind } = await import('../src/grid/headerFilter');
    const column = { id: 'expiry', header: 'Expiry', editor: 'month' } as const;
    expect(cellText(column, { expiry: '2027-03-01' })).toBe('Mar 2027');
    expect(editorText(column, { expiry: '2027-03-01' })).toBe('Mar 2027');
    expect(parseEditorValue('month', 'mar 28')).toBe('2028-03-01');
    expect(parseEditorValue('month', '  ')).toBeNull();
    expect(parseEditorValue('month', '13/2027')).toBe('13/2027');
    expect(headerFilterKind('month')).toBe('date');
  });
});

describe('a typed month as a day (`monthDay`: an expiry month its last day, a manufacturing month its first)', () => {
  it('a date cell takes a month and its year, and still a day; without `monthDay` only a day', () => {
    for (const text of ['12/2026', '12-2026', '12 2026', 'dec 2026', 'Dec2026']) {
      expect(parseEditorValue('date', text, 'last'), text).toBe('2026-12-31');
      expect(parseEditorValue('date', text, 'first'), text).toBe('2026-12-01');
    }
    expect(parseEditorValue('date', '2/2028', 'last')).toBe('2028-02-29');
    expect(parseEditorValue('date', '15/12/2026', 'last')).toBe('2026-12-15');
    expect(parseEditorValue('date', '2026-12-15', 'last')).toBe('2026-12-15');
    expect(parseEditorValue('date', '13/2026', 'last')).toBe('13/2026');
    expect(parseEditorValue('date', '12/2026')).toBe('12/2026');
  });

  it('a month cell keeps the last day with `last`; left on the same month, the stored day stays', () => {
    expect(parseEditorValue('month', '12/26', 'last')).toBe('2026-12-31');
    expect(parseEditorValue('month', '12/26')).toBe('2026-12-01');
    expect(parseEditorValue('month', 'Dec 2026', 'last', '2026-12-01')).toBe('2026-12-01');
    expect(parseEditorValue('month', 'Jan 2027', 'last', '2026-12-01')).toBe('2027-01-31');
    expect(parseEditorValue('month', '', 'last', '2026-12-01')).toBeNull();
  });
});
