import { err, ok } from '@/lib/result';
import type { Result } from '@/types';

const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const YEAR_REGEX = /^\d{4}$/;

const ISO_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/**
 * Returns the current UTC timestamp as a canonical ISO-8601 string.
 */
export function nowUtcIso(now: Date = new Date()): string {
  return now.toISOString();
}

/**
 * Validates and normalizes an ISO-8601 timestamp (or Date) into a canonical UTC ISO string.
 * Rejects invalid dates and calendar rollovers such as 2026-02-30.
 */
export function toUtcIso(input: Date | string): Result<string> {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      return err('VALIDATION_ERROR', 'Invalid date provided.');
    }
    return ok(input.toISOString());
  }

  const trimmed = input.trim();
  const match = ISO_DATETIME_REGEX.exec(trimmed);
  if (!match) {
    return err('VALIDATION_ERROR', 'Timestamp must be a valid ISO-8601 datetime with timezone.');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return err('VALIDATION_ERROR', 'Timestamp contains out-of-range calendar components.');
  }

  // Verify exact calendar date did not roll over (e.g., Feb 30 -> Mar 2).
  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return err('VALIDATION_ERROR', 'Timestamp contains an invalid calendar date.');
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return err('VALIDATION_ERROR', 'Timestamp could not be parsed.');
  }

  return ok(parsed.toISOString());
}

/**
 * Checks whether a string matches local month key format 'YYYY-MM'.
 */
export function isValidMonthKey(monthKey: string): boolean {
  return MONTH_KEY_REGEX.test(monthKey);
}

/**
 * Computes the 'YYYY-MM' month key in the device's local timezone for a Date or ISO timestamp.
 */
export function getLocalMonthKey(input: Date | string = new Date()): Result<string> {
  const normalized = toUtcIso(input);
  if (!normalized.ok) {
    return normalized;
  }

  const date = new Date(normalized.data);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return ok(`${year}-${month}`);
}

/**
 * Shifts a 'YYYY-MM' month key by deltaMonths (positive or negative).
 */
export function shiftMonthKey(monthKey: string, deltaMonths: number): Result<string> {
  if (!isValidMonthKey(monthKey) || !Number.isInteger(deltaMonths)) {
    return err('VALIDATION_ERROR', 'Invalid month key or month offset.');
  }

  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const shifted = new Date(year, monthIndex + deltaMonths, 1);
  const nextYear = shifted.getFullYear();
  const nextMonth = String(shifted.getMonth() + 1).padStart(2, '0');
  return ok(`${nextYear}-${nextMonth}`);
}

/**
 * Formats a 'YYYY-MM' month key for display (e.g., "2026-11" -> "November 2026").
 */
export function formatMonthLabel(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) {
    return monthKey;
  }

  const [yearStr, monthStr] = monthKey.split('-');
  const monthName = MONTH_NAMES[Number(monthStr) - 1];
  return monthName ? `${monthName} ${yearStr}` : monthKey;
}

/**
 * Formats a 'YYYY-MM' month key into a compact label (e.g., "2026-11" -> "Nov '26").
 */
export function formatShortMonthLabel(monthKey: string, includeYear = false): string {
  if (!isValidMonthKey(monthKey)) {
    return monthKey;
  }

  const [yearStr, monthStr] = monthKey.split('-');
  const shortName = MONTH_NAMES[Number(monthStr) - 1]?.slice(0, 3);
  if (!shortName) {
    return monthKey;
  }
  return includeYear && yearStr ? `${shortName} '${yearStr.slice(-2)}` : shortName;
}

/**
 * Checks whether a string matches 4-digit year format 'YYYY'.
 */
export function isValidYear(year: string): boolean {
  return YEAR_REGEX.test(year);
}

/**
 * Shifts a 'YYYY' year string by deltaYears (must stay within 1970-2999).
 */
export function shiftYear(year: string, deltaYears: number): Result<string> {
  if (!isValidYear(year) || !Number.isInteger(deltaYears)) {
    return err('VALIDATION_ERROR', 'Invalid year or year offset.');
  }

  const nextYear = Number(year) + deltaYears;
  if (!Number.isInteger(nextYear) || nextYear < 1970 || nextYear > 2999) {
    return err('VALIDATION_ERROR', 'Year is out of supported range (1970-2999).');
  }

  return ok(String(nextYear));
}

/**
 * Enumerates inclusive 'YYYY-MM' month keys from fromMonthKey to toMonthKey.
 */
export function enumerateMonthKeys(
  fromMonthKey: string,
  toMonthKey: string,
  maxMonths = 120,
): Result<string[]> {
  if (!isValidMonthKey(fromMonthKey) || !isValidMonthKey(toMonthKey)) {
    return err('VALIDATION_ERROR', 'Month keys must be formatted as YYYY-MM.');
  }
  if (fromMonthKey > toMonthKey) {
    return err('VALIDATION_ERROR', 'Start month must not be after end month.');
  }

  const [startYStr, startMStr] = fromMonthKey.split('-');
  const [endYStr, endMStr] = toMonthKey.split('-');
  const startTotal = Number(startYStr) * 12 + (Number(startMStr) - 1);
  const endTotal = Number(endYStr) * 12 + (Number(endMStr) - 1);
  const count = endTotal - startTotal + 1;

  if (count > maxMonths) {
    return err('VALIDATION_ERROR', `Date range cannot exceed ${maxMonths} months.`);
  }

  const keys: string[] = [];
  for (let i = 0; i < count; i++) {
    const idx = startTotal + i;
    const year = Math.floor(idx / 12);
    const month = String((idx % 12) + 1).padStart(2, '0');
    keys.push(`${year}-${month}`);
  }
  return ok(keys);
}

/**
 * Formats a Date or ISO timestamp into local 'YYYY-MM-DD' for date inputs.
 */
export function formatLocalDateInput(input: Date | string = new Date()): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a Date or ISO timestamp into local 'HH:mm' (24-hour) for time inputs.
 */
export function formatLocalTimeInput(input: Date | string = new Date()): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Formats an ISO timestamp into a concise local display string (e.g., "29 Nov, 09:30 PM").
 */
export function formatLocalDateTimeDisplay(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const day = date.getDate();
  const shortMonth = MONTH_NAMES[date.getMonth()]?.slice(0, 3) ?? '';
  const rawHours = date.getHours();
  const period = rawHours >= 12 ? 'PM' : 'AM';
  const hour12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${shortMonth}, ${hour12}:${minutes} ${period}`;
}

/**
 * Parses local 'YYYY-MM-DD' and 'HH:mm' strings into a canonical UTC ISO timestamp.
 */
export function parseLocalDateTimeToUtcIso(dateStr: string, timeStr: string): Result<string> {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());

  if (!dateMatch || !timeMatch) {
    return err('VALIDATION_ERROR', 'Use YYYY-MM-DD for date and HH:mm for time.');
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return err('VALIDATION_ERROR', 'Date or time contains invalid calendar values.');
  }

  const localDate = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    localDate.getFullYear() !== year ||
    localDate.getMonth() !== month - 1 ||
    localDate.getDate() !== day
  ) {
    return err('VALIDATION_ERROR', 'Invalid calendar date.');
  }

  return ok(localDate.toISOString());
}
