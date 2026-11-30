import { create } from 'zustand';
import { getLocalMonthKey, isValidMonthKey, shiftMonthKey } from '@/lib/date';

export function getDefaultMonthKey(): string {
  const res = getLocalMonthKey(new Date());
  return res.ok ? res.data : '2026-01';
}

export interface UiState {
  selectedAccountScope: string;
  selectedMonthKey: string;
  showArchivedAccounts: boolean;
  setSelectedAccountScope: (scope: string) => void;
  setSelectedMonthKey: (monthKey: string) => void;
  shiftSelectedMonth: (deltaMonths: number) => void;
  setShowArchivedAccounts: (show: boolean) => void;
  resetUiState: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  selectedAccountScope: 'ALL',
  selectedMonthKey: getDefaultMonthKey(),
  showArchivedAccounts: false,
  setSelectedAccountScope: (scope) => set({ selectedAccountScope: scope }),
  setSelectedMonthKey: (monthKey) => {
    if (isValidMonthKey(monthKey)) {
      set({ selectedMonthKey: monthKey });
    }
  },
  shiftSelectedMonth: (deltaMonths) =>
    set((state) => {
      const shifted = shiftMonthKey(state.selectedMonthKey, deltaMonths);
      return shifted.ok ? { selectedMonthKey: shifted.data } : state;
    }),
  setShowArchivedAccounts: (show) => set({ showArchivedAccounts: show }),
  resetUiState: () =>
    set({
      selectedAccountScope: 'ALL',
      selectedMonthKey: getDefaultMonthKey(),
      showArchivedAccounts: false,
    }),
}));
