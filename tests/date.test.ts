import {
  enumerateMonthKeys,
  formatLocalDateInput,
  formatLocalDateTimeDisplay,
  formatLocalTimeInput,
  formatMonthLabel,
  formatShortMonthLabel,
  getLocalMonthKey,
  isValidMonthKey,
  isValidYear,
  nowUtcIso,
  parseLocalDateTimeToUtcIso,
  shiftMonthKey,
  shiftYear,
  toUtcIso,
} from '@/lib/date';

describe('date utilities', () => {
  it('validates and normalizes ISO timestamps to canonical UTC', () => {
    expect(toUtcIso('2026-11-29T16:25:00Z')).toEqual({
      ok: true,
      data: '2026-11-29T16:25:00.000Z',
    });
    expect(toUtcIso('2026-11-29T21:55:00+05:30')).toEqual({
      ok: true,
      data: '2026-11-29T16:25:00.000Z',
    });
    expect(toUtcIso(new Date('2026-11-29T00:00:00.000Z'))).toEqual({
      ok: true,
      data: '2026-11-29T00:00:00.000Z',
    });
    expect(nowUtcIso(new Date('2026-11-29T01:02:03.000Z'))).toBe('2026-11-29T01:02:03.000Z');
  });

  it('rejects malformed timestamps and calendar rollovers like Feb 30', () => {
    expect(toUtcIso('2026-11-29').ok).toBe(false);
    expect(toUtcIso('2026-02-30T10:00:00Z').ok).toBe(false);
    expect(toUtcIso('2026-13-01T10:00:00Z').ok).toBe(false);
    expect(toUtcIso('not-a-date').ok).toBe(false);
    expect(toUtcIso(new Date('invalid')).ok).toBe(false);
  });

  it('computes monthKey in device local timezone', () => {
    const sample = new Date(2026, 10, 15, 12, 0, 0); // Nov 15, 2026 local
    expect(getLocalMonthKey(sample)).toEqual({ ok: true, data: '2026-11' });

    const utcIso = sample.toISOString();
    expect(getLocalMonthKey(utcIso)).toEqual({ ok: true, data: '2026-11' });
  });

  it('validates, shifts, and formats month keys accurately across year boundaries', () => {
    expect(isValidMonthKey('2026-11')).toBe(true);
    expect(isValidMonthKey('2026-00')).toBe(false);
    expect(isValidMonthKey('2026-13')).toBe(false);
    expect(isValidMonthKey('26-11')).toBe(false);

    expect(shiftMonthKey('2026-01', -1)).toEqual({ ok: true, data: '2025-12' });
    expect(shiftMonthKey('2026-12', 1)).toEqual({ ok: true, data: '2027-01' });
    expect(shiftMonthKey('2026-11', 0)).toEqual({ ok: true, data: '2026-11' });
    expect(shiftMonthKey('bad', 1).ok).toBe(false);

    expect(formatMonthLabel('2026-01')).toBe('January 2026');
    expect(formatMonthLabel('2026-11')).toBe('November 2026');
    expect(formatShortMonthLabel('2026-11')).toBe('Nov');
    expect(formatShortMonthLabel('2026-11', true)).toBe("Nov '26");

    expect(isValidYear('2026')).toBe(true);
    expect(isValidYear('26')).toBe(false);
    expect(shiftYear('2026', -1)).toEqual({ ok: true, data: '2025' });
    expect(enumerateMonthKeys('2026-10', '2026-12')).toEqual({
      ok: true,
      data: ['2026-10', '2026-11', '2026-12'],
    });
    expect(enumerateMonthKeys('2026-12', '2026-10').ok).toBe(false);
  });

  it('formats and parses local date/time form inputs safely', () => {
    const sample = new Date(2026, 10, 29, 14, 5, 0, 0);
    expect(formatLocalDateInput(sample)).toBe('2026-11-29');
    expect(formatLocalTimeInput(sample)).toBe('14:05');

    const parsed = parseLocalDateTimeToUtcIso('2026-11-29', '14:05');
    expect(parsed).toEqual({ ok: true, data: sample.toISOString() });
    if (parsed.ok) {
      expect(formatLocalDateTimeDisplay(parsed.data)).toContain('29 Nov');
    }

    expect(parseLocalDateTimeToUtcIso('2026-02-30', '10:00').ok).toBe(false);
    expect(parseLocalDateTimeToUtcIso('2026-11-29', '25:00').ok).toBe(false);
    expect(parseLocalDateTimeToUtcIso('bad', '10:00').ok).toBe(false);
  });
});
