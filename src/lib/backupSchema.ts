import { z } from 'zod';
import { MAX_SINGLE_AMOUNT_PAISE } from '@/lib/money';
import {
  accountNameSchema,
  monthKeySchema,
  nonNegativePaiseSchema,
  optionalNoteSchema,
  positivePaiseSchema,
  reasonSchema,
  utcIsoTimestampSchema,
  uuidSchema,
} from '@/lib/validators';

export const BACKUP_FORMAT = 'spendly-backup' as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;
export const EXPORTABLE_SETTING_KEYS = ['theme', 'active_account_id'] as const;

const safeNonNegativeTotalPaiseSchema = z
  .number()
  .int()
  .nonnegative()
  .refine((v) => Number.isSafeInteger(v), {
    message: 'Balance must be a safe integer paise amount.',
  });

export const backupAccountSchema = z.object({
  id: uuidSchema,
  name: accountNameSchema,
  openingBalancePaise: nonNegativePaiseSchema,
  balancePaise: safeNonNegativeTotalPaiseSchema,
  savingsPaise: safeNonNegativeTotalPaiseSchema,
  currency: z.literal('INR'),
  createdAt: utcIsoTimestampSchema,
  updatedAt: utcIsoTimestampSchema,
  archivedAt: utcIsoTimestampSchema.nullable(),
});

export const backupTransactionSchema = z.object({
  id: uuidSchema,
  accountId: uuidSchema,
  kind: z.enum(['ADD', 'WITHDRAW']),
  source: z.enum(['MANUAL', 'SAVINGS_TRANSFER', 'SAVINGS_RELEASE']),
  amountPaise: positivePaiseSchema.max(MAX_SINGLE_AMOUNT_PAISE),
  reason: reasonSchema,
  occurredAt: utcIsoTimestampSchema,
  monthKey: monthKeySchema,
  createdAt: utcIsoTimestampSchema,
  updatedAt: utcIsoTimestampSchema,
  deletedAt: utcIsoTimestampSchema.nullable(),
});

export const backupSavingsEntrySchema = z.object({
  id: uuidSchema,
  accountId: uuidSchema,
  kind: z.enum(['DEPOSIT', 'RELEASE']),
  amountPaise: positivePaiseSchema.max(MAX_SINGLE_AMOUNT_PAISE),
  note: optionalNoteSchema.nullable(),
  transactionId: uuidSchema,
  occurredAt: utcIsoTimestampSchema,
  monthKey: monthKeySchema,
  createdAt: utcIsoTimestampSchema,
  updatedAt: utcIsoTimestampSchema,
  deletedAt: utcIsoTimestampSchema.nullable(),
});

export const backupSettingSchema = z.object({
  key: z.enum(EXPORTABLE_SETTING_KEYS),
  value: z.string().max(256),
});

export const spendlyBackupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  exportedAt: utcIsoTimestampSchema,
  metadata: z.object({
    appName: z.literal('SPENDLY'),
    appVersion: z.string().trim().min(1).max(32),
    currency: z.literal('INR'),
    counts: z.object({
      accounts: z.number().int().nonnegative(),
      transactions: z.number().int().nonnegative(),
      savingsEntries: z.number().int().nonnegative(),
      settings: z.number().int().nonnegative(),
    }),
  }),
  data: z.object({
    accounts: z.array(backupAccountSchema),
    transactions: z.array(backupTransactionSchema),
    savingsEntries: z.array(backupSavingsEntrySchema),
    settings: z.array(backupSettingSchema),
  }),
});

export type BackupAccount = z.infer<typeof backupAccountSchema>;
export type BackupTransaction = z.infer<typeof backupTransactionSchema>;
export type BackupSavingsEntry = z.infer<typeof backupSavingsEntrySchema>;
export type BackupSetting = z.infer<typeof backupSettingSchema>;
export type SpendlyBackup = z.infer<typeof spendlyBackupSchema>;
