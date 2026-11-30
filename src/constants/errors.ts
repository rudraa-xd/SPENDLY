import type { ErrorCode } from '@/types';

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Please check the entered values.',
  ACCOUNT_NOT_FOUND: 'Account could not be found.',
  ACCOUNT_ARCHIVED: 'This account is archived. Unarchive it before making changes.',
  TXN_NOT_FOUND: 'Transaction could not be found.',
  SAVINGS_ENTRY_NOT_FOUND: 'Savings entry could not be found.',
  INSUFFICIENT_BALANCE: 'Insufficient account balance for this operation.',
  INSUFFICIENT_SAVINGS: 'Insufficient savings balance for this operation.',
  SAVINGS_LINKED: 'Savings-linked entries must be edited or deleted from the Savings section.',
  BACKUP_INVALID: 'The selected backup file is invalid or corrupted.',
  DB_ERROR: 'A local database error occurred. Please try again.',
};
