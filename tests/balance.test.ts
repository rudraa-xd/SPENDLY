import { validateChronologicalBalances } from '@/lib/balance';

describe('chronological running balance validation', () => {
  it('accepts valid chronological sequences and returns exact final balance', () => {
    const res = validateChronologicalBalances(10000, [
      {
        id: 'txn-2',
        occurredAt: '2026-11-10T10:00:00.000Z',
        createdAt: '2026-11-10T10:00:00.000Z',
        deltaPaise: -7000,
      },
      {
        id: 'txn-1',
        occurredAt: '2026-11-05T10:00:00.000Z',
        createdAt: '2026-11-05T10:00:00.000Z',
        deltaPaise: 5000,
      },
    ]);

    expect(res).toEqual({ ok: true, finalBalancePaise: 8000 });
  });

  it('rejects an intermediate negative balance even when final net balance is positive', () => {
    // Opening: 100.00; Nov 05: -150.00 (goes to -50.00!); Nov 10: +200.00 (ends at +150.00).
    const res = validateChronologicalBalances(10000, [
      {
        id: 'txn-add',
        occurredAt: '2026-11-10T10:00:00.000Z',
        createdAt: '2026-11-10T10:00:00.000Z',
        deltaPaise: 20000,
      },
      {
        id: 'txn-backdated-withdraw',
        occurredAt: '2026-11-05T10:00:00.000Z',
        createdAt: '2026-11-11T10:00:00.000Z',
        deltaPaise: -15000,
      },
    ]);

    expect(res).toEqual({
      ok: false,
      firstNegativeEntryId: 'txn-backdated-withdraw',
      negativeBalancePaise: -5000,
    });
  });

  it('breaks ties deterministically by createdAt then id', () => {
    const res = validateChronologicalBalances(0, [
      {
        id: 'b',
        occurredAt: '2026-11-05T10:00:00.000Z',
        createdAt: '2026-11-05T10:00:02.000Z',
        deltaPaise: -500,
      },
      {
        id: 'a',
        occurredAt: '2026-11-05T10:00:00.000Z',
        createdAt: '2026-11-05T10:00:01.000Z',
        deltaPaise: 500,
      },
    ]);

    expect(res).toEqual({ ok: true, finalBalancePaise: 0 });
  });

  it('rejects cumulative balance overflow past Number.MAX_SAFE_INTEGER', () => {
    expect(() =>
      validateChronologicalBalances(Number.MAX_SAFE_INTEGER - 100, [
        {
          id: 'overflow',
          occurredAt: '2026-11-05T10:00:00.000Z',
          createdAt: '2026-11-05T10:00:00.000Z',
          deltaPaise: 101,
        },
      ]),
    ).toThrow(RangeError);
  });
});
