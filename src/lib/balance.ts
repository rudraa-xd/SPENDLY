import { addPaise, assertSafePaise } from '@/lib/money';

export interface ChronologicalDelta {
  id: string;
  occurredAt: string;
  createdAt: string;
  /** Signed integer paise delta (+ for credit, - for debit). */
  deltaPaise: number;
}

export type ChronologicalValidationResult =
  | { ok: true; finalBalancePaise: number }
  | { ok: false; firstNegativeEntryId: string; negativeBalancePaise: number };

/**
 * Sorts entries deterministically by (occurredAt ASC, createdAt ASC, id ASC).
 */
export function compareChronologicalEntries(
  a: Pick<ChronologicalDelta, 'occurredAt' | 'createdAt' | 'id'>,
  b: Pick<ChronologicalDelta, 'occurredAt' | 'createdAt' | 'id'>,
): number {
  if (a.occurredAt !== b.occurredAt) {
    return a.occurredAt < b.occurredAt ? -1 : 1;
  }
  if (a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? -1 : 1;
  }
  if (a.id !== b.id) {
    return a.id < b.id ? -1 : 1;
  }
  return 0;
}

/**
 * Simulates the running balance from initialBalancePaise across entries ordered
 * chronologically by (occurredAt, createdAt, id) and rejects any intermediate
 * or final balance below 0.
 */
export function validateChronologicalBalances(
  initialBalancePaise: number,
  entries: readonly ChronologicalDelta[],
): ChronologicalValidationResult {
  assertSafePaise(initialBalancePaise, 'initialBalancePaise');
  if (initialBalancePaise < 0) {
    throw new RangeError('initialBalancePaise must be >= 0');
  }

  const ordered = [...entries].sort(compareChronologicalEntries);
  let running = initialBalancePaise;

  for (const entry of ordered) {
    running = addPaise(running, entry.deltaPaise);
    if (running < 0) {
      return {
        ok: false,
        firstNegativeEntryId: entry.id,
        negativeBalancePaise: running,
      };
    }
  }

  return { ok: true, finalBalancePaise: running };
}
