import React, { act } from 'react';
// @ts-expect-error react-dom/client types are not installed as a direct devDependency
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { AppLockGate } from '../app/_layout';
import { useAppLock, type AppLockController } from '@/hooks/useAppLock';

const mockReact = React;
const mockGetAppLockEnabled = jest.fn();
const mockSetAppLockEnabled = jest.fn();
const mockGetDeviceAuthCapability = jest.fn();
const mockAuthenticateDevice = jest.fn();
const mockStackEvents: string[] = [];
const mockAppStateListeners = new Set<(state: string) => void>();

jest.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Pressable: 'Pressable',
  StyleSheet: {
    create: <T,>(styles: T) => styles,
  },
  Text: 'Text',
  View: 'View',
  AppState: {
    currentState: 'active',
    addEventListener: jest.fn((_event: string, cb: (state: string) => void) => {
      mockAppStateListeners.add(cb);
      return {
        remove: () => {
          mockAppStateListeners.delete(cb);
        },
      };
    }),
  },
}));

jest.mock('expo-router', () => {
  function StackMock({ children }: { children?: React.ReactNode }) {
    mockReact.useEffect(() => {
      mockStackEvents.push('mount');
      return () => {
        mockStackEvents.push('unmount');
      };
    }, []);
    return mockReact.createElement('div', { 'data-testid': 'protected-stack' }, children);
  }
  StackMock.Screen = function MockStackScreen() {
    return null;
  };
  return { Stack: StackMock };
});

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children?: React.ReactNode }) => children,
}));

jest.mock('@/db/migrate', () => ({
  ensureDatabaseReady: jest.fn(async () => undefined),
}));

jest.mock('@/lib/backupIo', () => ({
  cleanupStaleBackupExports: jest.fn(async () => undefined),
}));

jest.mock('@/components/BrandMark', () => ({
  BrandMark: () => null,
}));

jest.mock('@/components/LockScreen', () => {
  function MockLockScreen({
    onUnlock,
    authError,
  }: {
    onUnlock: () => void;
    authError: string | null;
  }) {
    return mockReact.createElement(
      'div',
      { 'data-testid': 'lock-screen', onClick: onUnlock },
      authError ?? 'locked',
    );
  }
  return { LockScreen: MockLockScreen };
});

jest.mock('@/services/settingsService', () => ({
  getAppLockEnabled: () => mockGetAppLockEnabled(),
  setAppLockEnabled: (input: { enabled: boolean }) => mockSetAppLockEnabled(input),
}));

jest.mock('@/lib/appLock', () => ({
  getDeviceAuthCapability: () => mockGetDeviceAuthCapability(),
  authenticateDevice: (prompt?: string) => mockAuthenticateDevice(prompt),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('P1 App Lock authentication and locked screen unmounting', () => {
  let dom: JSDOM;
  let container: HTMLDivElement;
  let root: { render: (node: React.ReactNode) => void; unmount: () => void };
  let prevDocument: unknown;
  let prevNavigator: unknown;
  let prevMouseEvent: unknown;

  beforeAll(() => {
    dom = new JSDOM('<!doctype html><html><body></body></html>');
    const g = globalThis as Record<string, unknown>;
    prevDocument = g.document;
    prevNavigator = g.navigator;
    prevMouseEvent = g.MouseEvent;
    g.document = dom.window.document;
    g.navigator = dom.window.navigator;
    g.MouseEvent = dom.window.MouseEvent;
  });

  afterAll(() => {
    const g = globalThis as Record<string, unknown>;
    g.document = prevDocument;
    g.navigator = prevNavigator;
    g.MouseEvent = prevMouseEvent;
    dom.window.close();
  });

  beforeEach(() => {
    container = dom.window.document.createElement('div');
    dom.window.document.body.appendChild(container);
    root = createRoot(container);
    mockStackEvents.length = 0;
    mockAppStateListeners.clear();
    jest.clearAllMocks();

    mockGetDeviceAuthCapability.mockResolvedValue({
      hasHardware: true,
      biometricsEnrolled: true,
      securityLevel: 3,
      supportedTypes: [1],
      canAuthenticate: true,
      reason: null,
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('requires device authentication before disabling App Lock and preserves state on failure', async () => {
    mockGetAppLockEnabled.mockReturnValue({ ok: true, data: true });
    mockSetAppLockEnabled.mockImplementation(({ enabled }: { enabled: boolean }) => ({
      ok: true,
      data: enabled,
    }));
    // Initial cold-start unlock succeeds.
    mockAuthenticateDevice.mockResolvedValueOnce({
      success: true,
      cancelled: false,
      unavailable: false,
      error: null,
    });

    const controllerRef: { current: AppLockController | null } = { current: null };
    function HookHarness() {
      controllerRef.current = useAppLock();
      return null;
    }

    await act(async () => {
      root.render(React.createElement(HookHarness));
    });

    expect(controllerRef.current?.lockEnabled).toBe(true);
    expect(controllerRef.current?.isLocked).toBe(false);

    // 1. Disabling cancelled by user -> refuses to disable App Lock.
    mockAuthenticateDevice.mockResolvedValueOnce({
      success: false,
      cancelled: true,
      unavailable: false,
      error: 'Authentication was cancelled. Tap Unlock to try again.',
    });

    let disableResult = await act(async () => controllerRef.current!.toggleAppLock(false));
    expect(mockAuthenticateDevice).toHaveBeenLastCalledWith(
      'Verify device lock to disable Spendly App Lock',
    );
    expect(disableResult).toEqual({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Authentication was cancelled. Tap Unlock to try again.',
      },
    });
    expect(mockSetAppLockEnabled).not.toHaveBeenCalled();
    expect(controllerRef.current?.lockEnabled).toBe(true);

    // 2. Disabling after valid device authentication -> succeeds and persists false.
    mockAuthenticateDevice.mockResolvedValueOnce({
      success: true,
      cancelled: false,
      unavailable: false,
      error: null,
    });

    disableResult = await act(async () => controllerRef.current!.toggleAppLock(false));
    expect(disableResult).toEqual({ ok: true, data: false });
    expect(mockSetAppLockEnabled).toHaveBeenCalledWith({ enabled: false });
    expect(controllerRef.current?.lockEnabled).toBe(false);
    expect(controllerRef.current?.isLocked).toBe(false);
  });

  it('does not mount financial Stack behind LockScreen while locked and unmounts it on background relock', async () => {
    let nowMs = 1_000_000;
    const origDateNow = Date.now;
    Date.now = () => nowMs;

    try {
      mockGetAppLockEnabled.mockReturnValue({ ok: true, data: true });
      // Cold-start unlock prompt is cancelled -> app stays locked.
      mockAuthenticateDevice.mockResolvedValueOnce({
        success: false,
        cancelled: true,
        unavailable: false,
        error: 'Authentication required.',
      });

      await act(async () => {
        root.render(React.createElement(AppLockGate));
      });

      // Sensitive Stack must NOT be mounted at all while locked.
      expect(container.querySelector('[data-testid="lock-screen"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="protected-stack"]')).toBeNull();
      expect(mockStackEvents).toEqual([]);

      // Retry unlock -> succeeds, LockScreen unmounts and Stack mounts.
      mockAuthenticateDevice.mockResolvedValueOnce({
        success: true,
        cancelled: false,
        unavailable: false,
        error: null,
      });

      await act(async () => {
        container
          .querySelector('[data-testid="lock-screen"]')!
          .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      expect(container.querySelector('[data-testid="lock-screen"]')).toBeNull();
      expect(container.querySelector('[data-testid="protected-stack"]')).not.toBeNull();
      expect(mockStackEvents).toEqual(['mount']);

      // Simulate background >= 30s and returning to foreground -> Stack must unmount immediately.
      mockAuthenticateDevice.mockResolvedValueOnce({
        success: false,
        cancelled: true,
        unavailable: false,
        error: 'Locked again.',
      });

      await act(async () => {
        for (const listener of mockAppStateListeners) {
          listener('background');
        }
        nowMs += 31_000;
        for (const listener of mockAppStateListeners) {
          listener('active');
        }
      });

      expect(container.querySelector('[data-testid="lock-screen"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="protected-stack"]')).toBeNull();
      expect(mockStackEvents).toEqual(['mount', 'unmount']);
    } finally {
      Date.now = origDateNow;
    }
  });
});
