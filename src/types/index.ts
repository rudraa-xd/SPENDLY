export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'ACCOUNT_NOT_FOUND'
  | 'ACCOUNT_ARCHIVED'
  | 'TXN_NOT_FOUND'
  | 'SAVINGS_ENTRY_NOT_FOUND'
  | 'INSUFFICIENT_BALANCE'
  | 'INSUFFICIENT_SAVINGS'
  | 'SAVINGS_LINKED'
  | 'BACKUP_INVALID'
  | 'DB_ERROR';

export interface ServiceError {
  code: ErrorCode;
  message: string;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: ServiceError };

export type TransactionKind = 'ADD' | 'WITHDRAW';

export type TransactionSource = 'MANUAL' | 'SAVINGS_TRANSFER' | 'SAVINGS_RELEASE';

export type SavingsEntryKind = 'DEPOSIT' | 'RELEASE';

export interface Account {
  id: string;
  name: string;
  openingBalancePaise: number;
  balancePaise: number;
  savingsPaise: number;
  currency: 'INR';
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface Transaction {
  id: string;
  accountId: string;
  kind: TransactionKind;
  source: TransactionSource;
  amountPaise: number;
  reason: string;
  occurredAt: string;
  monthKey: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface SavingsEntry {
  id: string;
  accountId: string;
  kind: SavingsEntryKind;
  amountPaise: number;
  note: string | null;
  transactionId: string;
  occurredAt: string;
  monthKey: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}
