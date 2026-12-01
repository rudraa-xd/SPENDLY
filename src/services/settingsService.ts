import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, type SpendlyDb } from '@/db/client';
import { appSettings } from '@/db/schema';
import { err, ok } from '@/lib/result';
import type { Result } from '@/types';

export const APP_LOCK_SETTING_KEY = 'lock_enabled' as const;

const setAppLockInputSchema = z.object({
  enabled: z.boolean(),
});

/**
 * Reads the persisted App Lock preference (`lock_enabled`), defaulting to `false`.
 */
export function getAppLockEnabled(db: SpendlyDb = getDb()): Result<boolean> {
  try {
    const row = db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, APP_LOCK_SETTING_KEY))
      .get();

    return ok(row?.value === 'true');
  } catch {
    return err('DB_ERROR', 'Unable to read App Lock setting.');
  }
}

/**
 * Persists only the boolean App Lock preference (`'true'` | `'false'`), never credentials or biometrics.
 */
export function setAppLockEnabled(
  input: { enabled: boolean },
  db: SpendlyDb = getDb(),
): Result<boolean> {
  const parsed = setAppLockInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', 'App Lock enabled flag must be a boolean.');
  }

  const storedValue = parsed.data.enabled ? 'true' : 'false';

  try {
    db.insert(appSettings)
      .values({ key: APP_LOCK_SETTING_KEY, value: storedValue })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: storedValue },
      })
      .run();

    return ok(parsed.data.enabled);
  } catch {
    return err('DB_ERROR', 'Unable to update App Lock setting.');
  }
}
