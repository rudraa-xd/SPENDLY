import { getDefaultMonthKey, useUiStore } from '@/store/uiStore';

describe('useUiStore', () => {
  beforeEach(() => {
    useUiStore.getState().resetUiState();
  });

  it('initializes with ALL scope, current local monthKey, and archived hidden', () => {
    const state = useUiStore.getState();
    expect(state.selectedAccountScope).toBe('ALL');
    expect(state.selectedMonthKey).toBe(getDefaultMonthKey());
    expect(state.showArchivedAccounts).toBe(false);
  });

  it('updates selected account scope, month key, and archived toggle cleanly', () => {
    const store = useUiStore.getState();

    store.setSelectedAccountScope('acc-123');
    expect(useUiStore.getState().selectedAccountScope).toBe('acc-123');

    store.setSelectedMonthKey('2026-01');
    expect(useUiStore.getState().selectedMonthKey).toBe('2026-01');

    // Ignores invalid monthKey without corrupting state.
    store.setSelectedMonthKey('2026-13');
    expect(useUiStore.getState().selectedMonthKey).toBe('2026-01');

    store.shiftSelectedMonth(-1);
    expect(useUiStore.getState().selectedMonthKey).toBe('2025-12');

    store.shiftSelectedMonth(2);
    expect(useUiStore.getState().selectedMonthKey).toBe('2026-02');

    store.setShowArchivedAccounts(true);
    expect(useUiStore.getState().showArchivedAccounts).toBe(true);

    store.resetUiState();
    expect(useUiStore.getState().selectedAccountScope).toBe('ALL');
    expect(useUiStore.getState().showArchivedAccounts).toBe(false);
  });
});
