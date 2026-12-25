import { describe, expect, it } from 'vitest';
import { reportColumnWhere } from '../src/reports/columnWhere';

const fields = { account: { field: 'accountName', kind: 'text' }, debit: { field: 'dr', kind: 'number' }, date: { field: 'date', kind: 'date' } } as const;
const where = (id: keyof typeof fields, text: string) => (reportColumnWhere({ [id]: text }, fields)?.$and as unknown[] | undefined) ?? null;

describe('a report’s filter row as conditions', () => {
  it('text: every form of the filter box, denials too', () => {
    expect(where('account', 'cash')).toEqual([{ accountName: { $iLike: '%cash%' } }]);
    expect(where('account', '= cash')).toEqual([{ accountName: { $iLike: 'cash' } }]);
    expect(where('account', '^= ca')).toEqual([{ accountName: { $iLike: 'ca%' } }]);
    expect(where('account', '$= sh')).toEqual([{ accountName: { $iLike: '%sh' } }]);
    expect(where('account', 'in: Cash, Bank')).toEqual([{ accountName: { $in: ['Cash', 'Bank'] } }]);
    expect(where('account', '!= cash')).toEqual([{ accountName: { $notILike: 'cash' } }]);
    expect(where('account', '<> cash')).toEqual([{ accountName: { $notILike: 'cash' } }]);
    expect(where('account', '!~ 5%')).toEqual([{ accountName: { $notILike: '%5\\%%' } }]);
    expect(where('account', '!in: Cash, Bank')).toEqual([{ accountName: { $notILike: 'Cash' } }, { accountName: { $notILike: 'Bank' } }]);
    // Not finished yet: nothing is asked.
    for (const text of ['!=', '!~ ', '!in:', '=', 'in:', '  ']) expect(where('account', text), text).toBeNull();
  });

  it('a number or a date that must not be', () => {
    expect(where('debit', '!= 500')).toEqual([{ dr: { $ne: 500 } }]);
    expect(where('debit', '> 5 < 9')).toEqual([{ dr: { $gt: 5 } }, { dr: { $lt: 9 } }]);
    expect(where('date', '!= 2026-12-25')).toEqual([{ date: { $notBetween: ['2026-12-25 00:00:00', '2026-12-25 23:59:59'] } }]);
    expect(where('date', '2026-12-25')).toEqual([{ date: { $gte: '2026-12-25 00:00:00' } }, { date: { $lte: '2026-12-25 23:59:59' } }]);
  });
});
