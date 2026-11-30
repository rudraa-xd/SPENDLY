import { ERROR_MESSAGES } from '@/constants/errors';
import type { ErrorCode, Result } from '@/types';

/**
 * Wraps a successful service payload in a Result.
 */
export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

/**
 * Wraps a typed ErrorCode and optional custom message in a failed Result.
 */
export function err<T = never>(code: ErrorCode, message?: string): Result<T> {
  return {
    ok: false,
    error: {
      code,
      message: message ?? ERROR_MESSAGES[code],
    },
  };
}
