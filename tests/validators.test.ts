import {
  createAccountInputSchema,
  createTransactionInputSchema,
  deleteSavingsEntryInputSchema,
  getAllTimeSummaryInputSchema,
  getDashboardSummaryInputSchema,
  getMonthlyTotalsInputSchema,
  getMonthSummaryInputSchema,
  getSavingsSummaryInputSchema,
  getYearReportInputSchema,
  listByMonthInputSchema,
  listSavingsEntriesInputSchema,
  monthKeySchema,
  optionalNoteSchema,
  releaseToMainInputSchema,
  saveFromMainInputSchema,
  updateAccountInputSchema,
  updateSavingsEntryInputSchema,
  updateTransactionInputSchema,
} from '@/lib/validators';

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';

describe('Zod input validators', () => {
  it('validates account creation and trims names', () => {
    const parsed = createAccountInputSchema.safeParse({
      name: '  SBI Savings  ',
      openingBalancePaise: 0,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.name).toBe('SBI Savings');
      expect(parsed.data.openingBalancePaise).toBe(0);
    }

    expect(
      createAccountInputSchema.safeParse({ name: '   ', openingBalancePaise: 100 }).success,
    ).toBe(false);
    expect(
      createAccountInputSchema.safeParse({ name: 'Cash', openingBalancePaise: -1 }).success,
    ).toBe(false);
    expect(
      createAccountInputSchema.safeParse({ name: 'Cash', openingBalancePaise: 12.5 }).success,
    ).toBe(false);
  });

  it('requires at least one mutable field on update schemas', () => {
    expect(updateAccountInputSchema.safeParse({ accountId: VALID_UUID }).success).toBe(false);
    expect(
      updateAccountInputSchema.safeParse({ accountId: VALID_UUID, name: 'Cash' }).success,
    ).toBe(true);

    expect(updateTransactionInputSchema.safeParse({ id: VALID_UUID }).success).toBe(false);
    expect(
      updateTransactionInputSchema.safeParse({ id: VALID_UUID, reason: 'Dinner' }).success,
    ).toBe(true);
  });

  it('validates transactions and normalizes occurredAt to UTC ISO', () => {
    const parsed = createTransactionInputSchema.safeParse({
      accountId: VALID_UUID,
      amountPaise: 25000,
      reason: '  Lunch  ',
      occurredAt: '2026-11-29T21:55:00+05:30',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.reason).toBe('Lunch');
      expect(parsed.data.occurredAt).toBe('2026-11-29T16:25:00.000Z');
    }

    expect(
      createTransactionInputSchema.safeParse({
        accountId: VALID_UUID,
        amountPaise: 0,
        reason: 'Lunch',
      }).success,
    ).toBe(false);

    expect(
      createTransactionInputSchema.safeParse({
        accountId: 'not-a-uuid',
        amountPaise: 100,
        reason: 'Lunch',
      }).success,
    ).toBe(false);
  });

  it('validates monthKey, listByMonth scope, and optional notes', () => {
    expect(monthKeySchema.safeParse('2026-11').success).toBe(true);
    expect(monthKeySchema.safeParse('2026-13').success).toBe(false);

    const allScope = listByMonthInputSchema.safeParse({ monthKey: '2026-11' });
    expect(allScope.success).toBe(true);
    if (allScope.success) {
      expect(allScope.data.accountId).toBe('ALL');
    }

    expect(optionalNoteSchema.parse('   ')).toBeNull();
    expect(optionalNoteSchema.parse('  Emergency fund  ')).toBe('Emergency fund');
  });

  it('validates savings deposit, release, query, update, and delete schemas', () => {
    const dep = saveFromMainInputSchema.safeParse({
      accountId: VALID_UUID,
      amountPaise: 5000,
      note: '   Goal   ',
      occurredAt: '2026-11-29T21:55:00+05:30',
    });
    expect(dep.success).toBe(true);
    if (dep.success) {
      expect(dep.data.note).toBe('Goal');
      expect(dep.data.occurredAt).toBe('2026-11-29T16:25:00.000Z');
    }

    expect(
      releaseToMainInputSchema.safeParse({ accountId: VALID_UUID, amountPaise: 0 }).success,
    ).toBe(false);

    const summaryScope = getSavingsSummaryInputSchema.safeParse({});
    expect(summaryScope.success).toBe(true);
    if (summaryScope.success) {
      expect(summaryScope.data.accountId).toBe('ALL');
    }

    const entriesFilter = listSavingsEntriesInputSchema.safeParse({ monthKey: '2026-11' });
    expect(entriesFilter.success).toBe(true);
    if (entriesFilter.success) {
      expect(entriesFilter.data.accountId).toBe('ALL');
    }

    expect(updateSavingsEntryInputSchema.safeParse({ id: VALID_UUID }).success).toBe(false);
    expect(updateSavingsEntryInputSchema.safeParse({ id: VALID_UUID, note: '   ' }).success).toBe(
      true,
    );
    expect(deleteSavingsEntryInputSchema.safeParse({ id: VALID_UUID }).success).toBe(true);
  });

  it('validates report query schemas and rejects reversed month ranges', () => {
    expect(getDashboardSummaryInputSchema.safeParse({ monthKey: '2026-11' }).success).toBe(true);
    expect(getDashboardSummaryInputSchema.safeParse({ monthKey: 'bad' }).success).toBe(false);

    const monthRes = getMonthSummaryInputSchema.safeParse({ monthKey: '2026-11' });
    expect(monthRes.success).toBe(true);
    if (monthRes.success) {
      expect(monthRes.data.accountId).toBe('ALL');
      expect(monthRes.data.includeArchived).toBe(false);
    }

    expect(getYearReportInputSchema.safeParse({ year: '2026' }).success).toBe(true);
    expect(getYearReportInputSchema.safeParse({ year: '1900' }).success).toBe(false);

    expect(
      getMonthlyTotalsInputSchema.safeParse({ fromMonthKey: '2026-11', toMonthKey: '2026-05' })
        .success,
    ).toBe(false);

    const allTimeDefaults = getAllTimeSummaryInputSchema.safeParse(undefined);
    expect(allTimeDefaults.success).toBe(true);
    if (allTimeDefaults.success) {
      expect(allTimeDefaults.data.includeArchived).toBe(true);
    }
  });
});
