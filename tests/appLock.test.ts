import * as LocalAuthentication from 'expo-local-authentication';
import { APP_LOCK_GRACE_MS, shouldLockOnForeground } from '@/hooks/useAppLock';
import { authenticateDevice, getDeviceAuthCapability } from '@/lib/appLock';
import { getAppLockEnabled, setAppLockEnabled } from '@/services/settingsService';
import { createMigratedTestDb, type TestDatabaseHandle } from './helpers/testDb';

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(),
  isEnrolledAsync: jest.fn(),
  getEnrolledLevelAsync: jest.fn(),
  supportedAuthenticationTypesAsync: jest.fn(),
  authenticateAsync: jest.fn(),
  SecurityLevel: {
    NONE: 0,
    SECRET: 1,
    BIOMETRIC_WEAK: 2,
    BIOMETRIC_STRONG: 3,
  },
  AuthenticationType: {
    FINGERPRINT: 1,
    FACIAL_RECOGNITION: 2,
    IRIS: 3,
  },
}));

describe('App Lock & Settings (SQLite + mocked native auth)', () => {
  let handle: TestDatabaseHandle;

  beforeEach(async () => {
    handle = await createMigratedTestDb();
    jest.resetAllMocks();
  });

  afterEach(() => {
    handle.close();
  });

  it('persists enable and disable preference cleanly in app_settings', () => {
    expect(getAppLockEnabled(handle.db)).toEqual({ ok: true, data: false });

    expect(setAppLockEnabled({ enabled: true }, handle.db)).toEqual({ ok: true, data: true });
    expect(getAppLockEnabled(handle.db)).toEqual({ ok: true, data: true });

    expect(setAppLockEnabled({ enabled: false }, handle.db)).toEqual({ ok: true, data: false });
    expect(getAppLockEnabled(handle.db)).toEqual({ ok: true, data: false });
  });

  it('detects biometric, device credential, and unsupported capability safely', async () => {
    // 1. Enrolled fingerprint
    (LocalAuthentication.hasHardwareAsync as jest.Mock).mockResolvedValue(true);
    (LocalAuthentication.isEnrolledAsync as jest.Mock).mockResolvedValue(true);
    (LocalAuthentication.getEnrolledLevelAsync as jest.Mock).mockResolvedValue(
      LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG,
    );
    (LocalAuthentication.supportedAuthenticationTypesAsync as jest.Mock).mockResolvedValue([
      LocalAuthentication.AuthenticationType.FINGERPRINT,
    ]);

    const bioCap = await getDeviceAuthCapability();
    expect(bioCap.canAuthenticate).toBe(true);
    expect(bioCap.biometricsEnrolled).toBe(true);
    expect(bioCap.reason).toBeNull();

    // 2. PIN/Pattern only (SecurityLevel.SECRET without biometrics)
    (LocalAuthentication.hasHardwareAsync as jest.Mock).mockResolvedValue(false);
    (LocalAuthentication.isEnrolledAsync as jest.Mock).mockResolvedValue(false);
    (LocalAuthentication.getEnrolledLevelAsync as jest.Mock).mockResolvedValue(
      LocalAuthentication.SecurityLevel.SECRET,
    );
    (LocalAuthentication.supportedAuthenticationTypesAsync as jest.Mock).mockResolvedValue([]);

    const pinCap = await getDeviceAuthCapability();
    expect(pinCap.canAuthenticate).toBe(true);
    expect(pinCap.biometricsEnrolled).toBe(false);

    // 3. No device authentication enrolled at all
    (LocalAuthentication.hasHardwareAsync as jest.Mock).mockResolvedValue(true);
    (LocalAuthentication.isEnrolledAsync as jest.Mock).mockResolvedValue(false);
    (LocalAuthentication.getEnrolledLevelAsync as jest.Mock).mockResolvedValue(
      LocalAuthentication.SecurityLevel.NONE,
    );

    const noneCap = await getDeviceAuthCapability();
    expect(noneCap.canAuthenticate).toBe(false);
    expect(noneCap.reason).toContain('screen lock');
  });

  it('handles authentication success, cancellation, failure, and unavailability without bypassing lock', async () => {
    // Unavailable device auth returns unavailable: true and never calls authenticateAsync
    (LocalAuthentication.hasHardwareAsync as jest.Mock).mockResolvedValue(false);
    (LocalAuthentication.isEnrolledAsync as jest.Mock).mockResolvedValue(false);
    (LocalAuthentication.getEnrolledLevelAsync as jest.Mock).mockResolvedValue(
      LocalAuthentication.SecurityLevel.NONE,
    );
    (LocalAuthentication.supportedAuthenticationTypesAsync as jest.Mock).mockResolvedValue([]);

    const unavailRes = await authenticateDevice();
    expect(unavailRes.success).toBe(false);
    expect(unavailRes.unavailable).toBe(true);
    expect(LocalAuthentication.authenticateAsync).not.toHaveBeenCalled();

    // Capable device: user cancels prompt -> stays locked (success: false, cancelled: true)
    (LocalAuthentication.getEnrolledLevelAsync as jest.Mock).mockResolvedValue(
      LocalAuthentication.SecurityLevel.SECRET,
    );
    (LocalAuthentication.authenticateAsync as jest.Mock).mockResolvedValue({
      success: false,
      error: 'user_cancel',
    });

    const cancelRes = await authenticateDevice();
    expect(cancelRes.success).toBe(false);
    expect(cancelRes.cancelled).toBe(true);

    // Lockout / failed authentication -> stays locked
    (LocalAuthentication.authenticateAsync as jest.Mock).mockResolvedValue({
      success: false,
      error: 'lockout',
    });
    const lockoutRes = await authenticateDevice();
    expect(lockoutRes.success).toBe(false);
    expect(lockoutRes.cancelled).toBe(false);
    expect(lockoutRes.error).toContain('Too many failed attempts');

    // Success -> unlocks cleanly
    (LocalAuthentication.authenticateAsync as jest.Mock).mockResolvedValue({ success: true });
    const okRes = await authenticateDevice();
    expect(okRes).toEqual({
      success: true,
      cancelled: false,
      unavailable: false,
      error: null,
    });
  });

  it('enforces 30-second background grace period and prevents auth loops when prompt is in flight', () => {
    const t0 = 1_700_000_000_000;

    // Quick switch away & back under 30s does not relock.
    expect(
      shouldLockOnForeground({
        lockEnabled: true,
        backgroundedAtMs: t0,
        nowMs: t0 + APP_LOCK_GRACE_MS - 1,
        isAuthInFlight: false,
      }),
    ).toBe(false);

    // Background >= 30s triggers relock.
    expect(
      shouldLockOnForeground({
        lockEnabled: true,
        backgroundedAtMs: t0,
        nowMs: t0 + APP_LOCK_GRACE_MS,
        isAuthInFlight: false,
      }),
    ).toBe(true);

    // Returning from OS biometric/PIN prompt while auth is in flight must NOT loop.
    expect(
      shouldLockOnForeground({
        lockEnabled: true,
        backgroundedAtMs: t0,
        nowMs: t0 + APP_LOCK_GRACE_MS + 10_000,
        isAuthInFlight: true,
      }),
    ).toBe(false);

    // Disabled App Lock never locks.
    expect(
      shouldLockOnForeground({
        lockEnabled: false,
        backgroundedAtMs: t0,
        nowMs: t0 + APP_LOCK_GRACE_MS + 10_000,
        isAuthInFlight: false,
      }),
    ).toBe(false);
  });
});
