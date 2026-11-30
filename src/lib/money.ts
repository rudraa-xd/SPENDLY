import { err, ok } from '@/lib/result';
import type { Result } from '@/types';

/**
 * Maximum single monetary input allowed in MVP:
 * ₹9,99,99,999.99 (just under ₹10 crore), well within JS MAX_SAFE_INTEGER.
 */
export const MAX_SINGLE_AMOUNT_PAISE = 9_999_999_999;

const AMOUNT_PATTERN = /^(?:\d+|\d*\.\d{1,2})$/;

/**
 * Asserts that a monetary value is a safe integer paise amount.
 */
export function assertSafePaise(paise: number, label = 'amount'): void {
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError(`Expected safe integer paise for ${label}, received: ${String(paise)}`);
  }
}

/**
 * Parses a user-entered INR string (e.g. "1,00,000", "250.50", "₹500")
 * into exact integer paise using string splitting and integer arithmetic only.
 */
export function toPaise(rawInput: string): Result<number> {
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    return err('VALIDATION_ERROR', 'Amount is required.');
  }

  if (/(^,|,$|,,)/.test(trimmed.replace(/[₹\s]/g, ''))) {
    return err('VALIDATION_ERROR', 'Enter a valid non-negative amount with up to 2 decimals.');
  }

  // Strip optional ₹ symbol, internal spaces, and grouping commas.
  const cleaned = trimmed.replace(/[₹,\s]/g, '');
  if (cleaned.length === 0 || !AMOUNT_PATTERN.test(cleaned)) {
    return err('VALIDATION_ERROR', 'Enter a valid non-negative amount with up to 2 decimals.');
  }

  const parts = cleaned.split('.');
  const wholeStr = parts[0] ?? '';
  const fracRaw = parts[1] ?? '';

  if (wholeStr.length > 13) {
    return err('VALIDATION_ERROR', 'Amount exceeds maximum supported limit.');
  }

  const wholeRupees = wholeStr.length === 0 ? 0 : Number.parseInt(wholeStr, 10);
  const fracPaise = Number.parseInt(fracRaw.padEnd(2, '0'), 10);

  if (!Number.isSafeInteger(wholeRupees) || !Number.isSafeInteger(fracPaise)) {
    return err('VALIDATION_ERROR', 'Amount could not be parsed safely.');
  }

  const paise = wholeRupees * 100 + fracPaise;
  if (!Number.isSafeInteger(paise) || paise > MAX_SINGLE_AMOUNT_PAISE) {
    return err('VALIDATION_ERROR', 'Amount exceeds maximum supported limit.');
  }

  return ok(paise);
}

/**
 * Formats integer rupees using Indian numbering grouping (e.g. 100000 -> "1,00,000").
 */
function formatIndianInteger(absRupees: number): string {
  const digits = String(absRupees);
  if (digits.length <= 3) {
    return digits;
  }
  const lastThree = digits.slice(-3);
  const prefix = digits.slice(0, -3);
  const groupedPrefix = prefix.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedPrefix},${lastThree}`;
}

export interface FormatINROptions {
  showDecimals?: 'auto' | 'always' | 'never';
}

/**
 * Formats integer paise as Indian Rupee currency with Indian grouping (e.g. ₹1,00,000).
 */
export function formatINR(paise: number, options?: FormatINROptions): string {
  assertSafePaise(paise, 'formatINR');

  const showDecimals = options?.showDecimals ?? 'auto';
  const sign = paise < 0 ? '-' : '';
  const absPaise = Math.abs(paise);
  const rupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;

  const groupedRupees = formatIndianInteger(rupees);

  if (showDecimals === 'never') {
    return `${sign}₹${groupedRupees}`;
  }

  if (showDecimals === 'always' || remPaise > 0) {
    const paddedPaise = String(remPaise).padStart(2, '0');
    return `${sign}₹${groupedRupees}.${paddedPaise}`;
  }

  return `${sign}₹${groupedRupees}`;
}

/**
 * Converts integer paise to a plain editable rupee string without symbols or commas.
 */
export function paiseToInputString(paise: number): string {
  assertSafePaise(paise, 'paiseToInputString');
  if (paise < 0) {
    throw new RangeError('paiseToInputString expects non-negative paise.');
  }

  const rupees = Math.floor(paise / 100);
  const remPaise = paise % 100;

  if (remPaise === 0) {
    return String(rupees);
  }
  return `${rupees}.${String(remPaise).padStart(2, '0')}`;
}

/**
 * Adds two safe-integer paise values and verifies safe-integer result.
 */
export function addPaise(a: number, b: number): number {
  assertSafePaise(a, 'addPaise(a)');
  assertSafePaise(b, 'addPaise(b)');
  if ((b > 0 && a > Number.MAX_SAFE_INTEGER - b) || (b < 0 && a < Number.MIN_SAFE_INTEGER - b)) {
    throw new RangeError('Cumulative paise addition exceeds Number.MAX_SAFE_INTEGER safety.');
  }
  const sum = a + b;
  assertSafePaise(sum, 'addPaise(sum)');
  return sum;
}

/**
 * Subtracts b from a in safe-integer paise and verifies safe-integer result.
 */
export function subtractPaise(a: number, b: number): number {
  assertSafePaise(a, 'subtractPaise(a)');
  assertSafePaise(b, 'subtractPaise(b)');
  if ((b < 0 && a > Number.MAX_SAFE_INTEGER + b) || (b > 0 && a < Number.MIN_SAFE_INTEGER + b)) {
    throw new RangeError('Cumulative paise subtraction exceeds Number.MAX_SAFE_INTEGER safety.');
  }
  const diff = a - b;
  assertSafePaise(diff, 'subtractPaise(diff)');
  return diff;
}
