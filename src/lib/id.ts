import { randomUUID as expoRandomUUID } from 'expo-crypto';

/**
 * Generates a UUID v4 string using `expo-crypto` on native targets,
 * falling back to Web/Node `crypto.randomUUID()` in non-native test runners.
 */
export function generateUuid(): string {
  const nativeId: unknown = expoRandomUUID();
  if (typeof nativeId === 'string' && nativeId.length > 0) {
    return nativeId;
  }
  return globalThis.crypto.randomUUID();
}
