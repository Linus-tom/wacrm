import { describe, expect, it } from 'vitest';
import {
  addDays,
  civilDate,
  civilKey,
  dateInZone,
  dayBoundary,
  monday,
  parsePolicy,
} from './policy';

const baseline = {
  timeZone: 'America/Sao_Paulo',
  durationMinutes: 45,
  stepMinutes: 15,
  shifts: [
    { day: 2, opens: '08:00', closes: '12:00' },
    { day: 2, opens: '14:00', closes: '18:00' },
  ],
};
describe('professional policy', () => {
  it('supports split shifts and a deliberately closed week', () => {
    expect(Boolean(parsePolicy(baseline))).toBe(true);
    expect(Boolean(parsePolicy({ ...baseline, shifts: [] }))).toBe(true);
  });
  it('rejects overlap, overnight ambiguity and invalid zone', () => {
    expect(
      Boolean(
        parsePolicy({
          ...baseline,
          shifts: [
            ...baseline.shifts,
            { day: 2, opens: '11:45', closes: '14:00' },
          ],
        })
      )
    ).toBe(false);
    expect(
      Boolean(
        parsePolicy({
          ...baseline,
          shifts: [{ day: 2, opens: '18:00', closes: '02:00' }],
        })
      )
    ).toBe(false);
    expect(Boolean(parsePolicy({ ...baseline, timeZone: 'Mars/Albion' }))).toBe(
      false
    );
  });
  it('groups the calendar by professional zone, not browser or UTC', () => {
    expect(
      dateInZone(Date.parse('2026-12-09T01:00:00Z'), baseline.timeZone)
    ).toBe('2026-12-08');
    expect(
      new Date(
        dayBoundary(civilDate('2026-12-08')!, baseline.timeZone)
      ).toISOString()
    ).toBe('2026-12-08T03:00:00.000Z');
    expect(civilKey(monday(civilDate('2026-12-13')!))).toBe('2026-12-07');
    expect(civilDate('2026-02-30')).toBeNull();
  });
  it('uses real civil-day lengths on daylight saving transitions', () => {
    const zone = 'America/New_York';
    for (const [date, hours] of [
      ['2026-03-08', 23],
      ['2026-11-01', 25],
    ] as const) {
      const day = civilDate(date)!;
      expect(dayBoundary(addDays(day, 1), zone) - dayBoundary(day, zone)).toBe(
        hours * 3_600_000
      );
    }
  });
});
