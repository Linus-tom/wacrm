import { describe, expect, it } from 'vitest';
import { civilDate } from '@/aglabs/agenda/policy';
import { openingWindows } from './agenda-tools';

const policy = {
  timeZone: 'America/Sao_Paulo',
  durationMinutes: 50,
  stepMinutes: 60,
  shifts: [
    { day: 1, opens: '09:00', closes: '12:00' },
    { day: 1, opens: '14:00', closes: '18:00' },
    { day: 6, opens: '08:00', closes: '24:00' },
  ],
};

describe('openingWindows', () => {
  it('turns the weekly shifts into instants in the company time zone', () => {
    const monday = civilDate('2027-01-18') as number;
    const w = openingWindows(policy, monday, 1);
    expect(w.map((i) => [new Date(i.start).toISOString(), new Date(i.end).toISOString()])).toEqual([
      ['2027-01-18T12:00:00.000Z', '2027-01-18T15:00:00.000Z'],
      ['2027-01-18T17:00:00.000Z', '2027-01-18T21:00:00.000Z'],
    ]);
  });
  it('closes a 24:00 shift at the next midnight and skips days without shifts', () => {
    const friday = civilDate('2027-01-22') as number;
    const w = openingWindows(policy, friday, 2);
    expect(w).toHaveLength(1);
    expect(new Date(w[0].end).toISOString()).toBe('2027-01-24T03:00:00.000Z');
  });
});
