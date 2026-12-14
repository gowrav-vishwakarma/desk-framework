// The user's day in India (the vouchers' own clock): set before any date is made.
process.env.TZ = 'Asia/Kolkata';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportsPeriod, type ReportsPlace } from '../src/reports/host';

const place = { yearStart: () => '2026-04-01' } as unknown as ReportsPlace;

describe('reports: today is the user\'s day', () => {
  afterEach(() => vi.useRealTimers());

  it('at 00:30 in India (19:00 UTC the day before) a report "till today" ends on the new day, as a voucher dated today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T19:00:00Z'));
    expect(reportsPeriod(place)).toEqual({ yearStart: '2026-04-01', today: '2026-12-15' });
  });

  it('(decoy) at noon in India the UTC and local days agree', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T06:30:00Z'));
    expect(reportsPeriod(place).today).toBe('2026-12-15');
  });
});
