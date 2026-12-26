import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  authenticateDevice,
  getDeviceAuthCapability,
  type DeviceAuthCapability,
} from '@/lib/appLock';
import { err, ok } from '@/lib/result';
import { getAppLockEnabled, setAppLockEnabled } from '@/services/settingsService';
import type { Result } from '@/types';

/** Grace period before backgrounding triggers a fresh authentication prompt (D10 / SECURITY.md). */
export const APP_LOCK_GRACE_MS = 30_000;

export function shouldLockOnForeground(params: {
  lockEnabled: boolean;
  backgroundedAtMs: number | null;
  nowMs: number;
  graceMs?: number;
  isAuthInFlight: boolean;
}): boolean {
  const graceMs = params.graceMs ?? APP_LOCK_GRACE_MS;
  if (!params.lockEnabled || params.isAuthInFlight || params.backgroundedAtMs === null) {
    return false;
  }
  return params.nowMs - params.backgroundedAtMs >= graceMs;
}

export interface AppLockController {
  lockEnabled: boolean;
  isLocked: boolean;
  isAuthenticating: boolean;
  capability: DeviceAuthCapability | null;
  authError: string | null;
  unlock: () => Promise<boolean>;
  refreshCapability: () => Promise<DeviceAuthCapability>;
  toggleAppLock: (nextEnabled: boolean) => Promise<Result<boolean>>;
}

/**
 * Manages cold-start lock state, 30s background-return relock, and Settings App Lock toggle
 * with loop prevention during system authentication dialogs.
 */
export function useAppLock(options?: {
  nowFn?: () => number;
  graceMs?: number;
}): AppLockController {
  const nowFn = options?.nowFn ?? Date.now;
  const graceMs = options?.graceMs ?? APP_LOCK_GRACE_MS;

  const [lockEnabled, setLockEnabled] = useState<boolean>(() => {
    const res = getAppLockEnabled();
    return res.ok ? res.data : false;
  });
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const res = getAppLockEnabled();
    return res.ok ? res.data : false;
  });
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [capability, setCapability] = useState<DeviceAuthCapability | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const authInFlightRef = useRef(false);
  const backgroundedAtRef = useRef<number | null>(null);
  const lockEnabledRef = useRef(lockEnabled);
  const coldPromptedRef = useRef(false);
  const lastStateRef = useRef<string>(AppState.currentState ?? 'active');

  useEffect(() => {
    lockEnabledRef.current = lockEnabled;
  }, [lockEnabled]);

  const refreshCapability = useCallback(async () => {
    const cap = await getDeviceAuthCapability();
    setCapability(cap);
    return cap;
  }, []);

  const unlock = useCallback(async (): Promise<boolean> => {
    if (authInFlightRef.current) {
      return false;
    }

    authInFlightRef.current = true;
    setIsAuthenticating(true);
    setAuthError(null);

    try {
      const cap = await getDeviceAuthCapability();
      setCapability(cap);

      const res = await authenticateDevice('Unlock Spendly');
      if (res.success) {
        backgroundedAtRef.current = null;
        setIsLocked(false);
        setAuthError(null);
        return true;
      }

      setIsLocked(true);
      setAuthError(res.error ?? 'Authentication required to unlock Spendly.');
      return false;
    } finally {
      authInFlightRef.current = false;
      setIsAuthenticating(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getDeviceAuthCapability().then((cap) => {
      if (active) {
        setCapability(cap);
      }
    });

    if (lockEnabledRef.current && !coldPromptedRef.current) {
      coldPromptedRef.current = true;
      void unlock();
    }

    return () => {
      active = false;
    };
  }, [unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prevState = lastStateRef.current;
      lastStateRef.current = nextState;

      // Ignore system biometric/credential prompt transitions while authentication is active.
      if (authInFlightRef.current) {
        return;
      }

      if (prevState === 'active' && (nextState === 'background' || nextState === 'inactive')) {
        if (lockEnabledRef.current && backgroundedAtRef.current === null) {
          backgroundedAtRef.current = nowFn();
        }
        return;
      }

      if (nextState === 'active') {
        const shouldLock = shouldLockOnForeground({
          lockEnabled: lockEnabledRef.current,
          backgroundedAtMs: backgroundedAtRef.current,
          nowMs: nowFn(),
          graceMs,
          isAuthInFlight: authInFlightRef.current,
        });
        backgroundedAtRef.current = null;

        if (shouldLock) {
          setIsLocked(true);
          void unlock();
        }
      }
    });

    return () => {
      sub.remove();
    };
  }, [graceMs, nowFn, unlock]);

  const toggleAppLock = useCallback(async (nextEnabled: boolean): Promise<Result<boolean>> => {
    const cap = await getDeviceAuthCapability();
    setCapability(cap);
    if (!cap.canAuthenticate) {
      return err(
        'VALIDATION_ERROR',
        cap.reason ?? 'Set up a device screen lock in Android Settings to enable App Lock.',
      );
    }

    if (authInFlightRef.current) {
      return err('VALIDATION_ERROR', 'Device verification is already in progress.');
    }

    authInFlightRef.current = true;
    setIsAuthenticating(true);
    try {
      const promptMessage = nextEnabled
        ? 'Verify device lock to enable Spendly App Lock'
        : 'Verify device lock to disable Spendly App Lock';
      const fallbackError = nextEnabled
        ? 'Device verification failed. App Lock was not enabled.'
        : 'Device verification failed. App Lock remains enabled.';
      const authRes = await authenticateDevice(promptMessage);
      if (!authRes.success) {
        return err('VALIDATION_ERROR', authRes.error ?? fallbackError);
      }
    } finally {
      authInFlightRef.current = false;
      setIsAuthenticating(false);
    }

    const persisted = setAppLockEnabled({ enabled: nextEnabled });
    if (!persisted.ok) {
      return persisted;
    }

    lockEnabledRef.current = nextEnabled;
    backgroundedAtRef.current = null;
    setLockEnabled(nextEnabled);
    setIsLocked(false);
    setAuthError(null);
    return ok(nextEnabled);
  }, []);

  return {
    lockEnabled,
    isLocked,
    isAuthenticating,
    capability,
    authError,
    unlock,
    refreshCapability,
    toggleAppLock,
  };
}

export const AppLockContext = createContext<AppLockController | null>(null);

/**
 * Consumes the shared root AppLockController inside mounted screens (e.g. Settings).
 */
export function useAppLockContext(): AppLockController {
  const ctx = useContext(AppLockContext);
  if (!ctx) {
    throw new Error('useAppLockContext must be used inside AppLockContext.Provider.');
  }
  return ctx;
}
