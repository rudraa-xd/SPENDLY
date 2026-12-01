import { z } from 'zod';
import { toUtcIso } from '@/lib/date';
import { MAX_SINGLE_AMOUNT_PAISE } from '@/lib/money';

export const uuidSchema = z.string().uuid('Invalid identifier format.');

export const accountNameSchema = z
  .string()
  .trim()
  .min(1, 'Account name is required.')
  .max(60, 'Account name must be 60 characters or fewer.');

export const nonNegativePaiseSchema = z
  .number()
  .int('Amount must be an integer in paise.')
  .min(0, 'Amount cannot be negative.')
  .max(MAX_SINGLE_AMOUNT_PAISE, 'Amount exceeds maximum supported limit.');

export const positivePaiseSchema = z
  .number()
  .int('Amount must be an integer in paise.')
  .min(1, 'Amount must be greater than zero.')
  .max(MAX_SINGLE_AMOUNT_PAISE, 'Amount exceeds maximum supported limit.');

export const reasonSchema = z
  .string()
  .trim()
  .min(1, 'Reason is required.')
  .max(120, 'Reason must be 120 characters or fewer.');

export const optionalNoteSchema = z
  .string()
  .trim()
  .max(120, 'Note must be 120 characters or fewer.')
  .transform((val) => (val.length === 0 ? null : val));

export const monthKeySchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month key must match YYYY-MM.');

export const utcIsoTimestampSchema = z.string().transform((val, ctx) => {
  const res = toUtcIso(val);
  if (!res.ok) {
    ctx.addIssue({
      code: 'custom',
      message: res.error.message,
    });
    return z.NEVER;
  }
  return res.data;
});

export const createAccountInputSchema = z.object({
  name: accountNameSchema,
  openingBalancePaise: nonNegativePaiseSchema,
});

export const listAccountsInputSchema = z
  .object({
    includeArchived: z.boolean().optional().default(false),
  })
  .optional()
  .default({ includeArchived: false });

export const getAccountInputSchema = z.object({
  accountId: uuidSchema,
  includeArchived: z.boolean().optional().default(false),
});

export const accountIdInputSchema = z.object({
  accountId: uuidSchema,
});

export const updateAccountInputSchema = z
  .object({
    accountId: uuidSchema,
    name: accountNameSchema.optional(),
    openingBalancePaise: nonNegativePaiseSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.openingBalancePaise !== undefined, {
    message: 'At least one field (name or openingBalancePaise) must be provided.',
  });

export const accountScopeSchema = z.union([z.literal('ALL'), uuidSchema]);

export const createTransactionInputSchema = z.object({
  accountId: uuidSchema,
  amountPaise: positivePaiseSchema,
  reason: reasonSchema,
  occurredAt: utcIsoTimestampSchema.optional(),
});

export const updateTransactionInputSchema = z
  .object({
    id: uuidSchema,
    accountId: uuidSchema.optional(),
    amountPaise: positivePaiseSchema.optional(),
    reason: reasonSchema.optional(),
    occurredAt: utcIsoTimestampSchema.optional(),
  })
  .refine(
    (data) =>
      data.accountId !== undefined ||
      data.amountPaise !== undefined ||
      data.reason !== undefined ||
      data.occurredAt !== undefined,
    {
      message:
        'At least one field (accountId, amountPaise, reason, or occurredAt) must be provided.',
    },
  );

export const deleteTransactionInputSchema = z.object({
  id: uuidSchema,
});

export const nullableOptionalNoteSchema = z.union([optionalNoteSchema, z.null()]);

export const saveFromMainInputSchema = z.object({
  accountId: uuidSchema,
  amountPaise: positivePaiseSchema,
  note: nullableOptionalNoteSchema.optional(),
  occurredAt: utcIsoTimestampSchema.optional(),
});

export const releaseToMainInputSchema = z.object({
  accountId: uuidSchema,
  amountPaise: positivePaiseSchema,
  note: nullableOptionalNoteSchema.optional(),
  occurredAt: utcIsoTimestampSchema.optional(),
});

export const getSavingsSummaryInputSchema = z
  .object({
    accountId: accountScopeSchema.optional().default('ALL'),
  })
  .optional()
  .default({ accountId: 'ALL' });

export const listSavingsEntriesInputSchema = z
  .object({
    accountId: accountScopeSchema.optional().default('ALL'),
    monthKey: monthKeySchema.optional(),
  })
  .optional()
  .default({ accountId: 'ALL' });

export const updateSavingsEntryInputSchema = z
  .object({
    id: uuidSchema,
    amountPaise: positivePaiseSchema.optional(),
    note: nullableOptionalNoteSchema.optional(),
    occurredAt: utcIsoTimestampSchema.optional(),
  })
  .refine(
    (data) =>
      data.amountPaise !== undefined || data.note !== undefined || data.occurredAt !== undefined,
    {
      message: 'At least one field (amountPaise, note, or occurredAt) must be provided.',
    },
  );

export const deleteSavingsEntryInputSchema = z.object({
  id: uuidSchema,
});

export const yearSchema = z
  .string()
  .regex(/^\d{4}$/, { message: 'Year must be formatted as YYYY.' })
  .refine((val) => Number(val) >= 1970 && Number(val) <= 2999, {
    message: 'Year must be between 1970 and 2999.',
  });

export const getDashboardSummaryInputSchema = z.object({
  monthKey: monthKeySchema,
});

export const getMonthSummaryInputSchema = z.object({
  accountId: accountScopeSchema.optional().default('ALL'),
  monthKey: monthKeySchema,
  includeArchived: z.boolean().optional().default(false),
});

export const getYearReportInputSchema = z.object({
  accountId: accountScopeSchema.optional().default('ALL'),
  year: yearSchema,
  includeArchived: z.boolean().optional().default(false),
});

export const getMonthlyTotalsInputSchema = z
  .object({
    accountId: accountScopeSchema.optional().default('ALL'),
    fromMonthKey: monthKeySchema,
    toMonthKey: monthKeySchema,
    includeArchived: z.boolean().optional().default(false),
  })
  .refine((data) => data.fromMonthKey <= data.toMonthKey, {
    message: 'fromMonthKey must not be after toMonthKey.',
  });

export const getAllTimeSummaryInputSchema = z
  .object({
    accountId: accountScopeSchema.optional().default('ALL'),
    includeArchived: z.boolean().optional().default(true),
  })
  .optional()
  .default({ accountId: 'ALL', includeArchived: true });

export const listByMonthInputSchema = z.object({
  accountId: accountScopeSchema.optional().default('ALL'),
  monthKey: monthKeySchema,
});

export const listRecentInputSchema = z.object({
  accountId: accountScopeSchema.optional().default('ALL'),
  limit: z.number().int().min(1).max(100).optional().default(10),
});
