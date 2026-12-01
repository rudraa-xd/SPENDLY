import * as LocalAuthentication from 'expo-local-authentication';

export interface DeviceAuthCapability {
  hasHardware: boolean;
  biometricsEnrolled: boolean;
  securityLevel: LocalAuthentication.SecurityLevel;
  supportedTypes: LocalAuthentication.AuthenticationType[];
  canAuthenticate: boolean;
  reason: string | null;
}

export interface DeviceAuthResult {
  success: boolean;
  cancelled: boolean;
  unavailable: boolean;
  error: string | null;
}

const UNAVAILABLE_REASON =
  'No device PIN, pattern, password, or biometrics are configured. Set up a screen lock in Android Settings to enable App Lock.';

function mapAuthError(errorCode: string): {
  cancelled: boolean;
  unavailable: boolean;
  message: string;
} {
  if (errorCode === 'user_cancel' || errorCode === 'system_cancel' || errorCode === 'app_cancel') {
    return {
      cancelled: true,
      unavailable: false,
      message: 'Authentication was cancelled. Tap Unlock to try again.',
    };
  }

  if (
    errorCode === 'not_enrolled' ||
    errorCode === 'passcode_not_set' ||
    errorCode === 'not_available'
  ) {
    return {
      cancelled: false,
      unavailable: true,
      message: UNAVAILABLE_REASON,
    };
  }

  if (errorCode === 'lockout') {
    return {
      cancelled: false,
      unavailable: false,
      message: 'Too many failed attempts. Wait briefly or use your device screen lock.',
    };
  }

  return {
    cancelled: false,
    unavailable: false,
    message: 'Authentication failed. Please try again.',
  };
}

/**
 * Checks whether the current device supports and has enrolled biometrics or device credentials.
 */
export async function getDeviceAuthCapability(): Promise<DeviceAuthCapability> {
  try {
    const [hasHardware, biometricsEnrolled, securityLevel, supportedTypes] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.getEnrolledLevelAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);

    const hasDeviceCredential = securityLevel !== LocalAuthentication.SecurityLevel.NONE;
    const canAuthenticate = hasDeviceCredential || (hasHardware && biometricsEnrolled);

    return {
      hasHardware,
      biometricsEnrolled,
      securityLevel,
      supportedTypes,
      canAuthenticate,
      reason: canAuthenticate ? null : UNAVAILABLE_REASON,
    };
  } catch {
    return {
      hasHardware: false,
      biometricsEnrolled: false,
      securityLevel: LocalAuthentication.SecurityLevel.NONE,
      supportedTypes: [],
      canAuthenticate: false,
      reason: 'Device authentication is not supported in this environment.',
    };
  }
}

/**
 * Prompts native biometric or device-credential unlock without storing credentials in SPENDLY.
 */
export async function authenticateDevice(
  promptMessage = 'Unlock SPENDLY',
): Promise<DeviceAuthResult> {
  const capability = await getDeviceAuthCapability();
  if (!capability.canAuthenticate) {
    return {
      success: false,
      cancelled: false,
      unavailable: true,
      error: capability.reason ?? UNAVAILABLE_REASON,
    };
  }

  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });

    if (result.success) {
      return {
        success: true,
        cancelled: false,
        unavailable: false,
        error: null,
      };
    }

    const mapped = mapAuthError(result.error);
    return {
      success: false,
      cancelled: mapped.cancelled,
      unavailable: mapped.unavailable,
      error: mapped.message,
    };
  } catch {
    return {
      success: false,
      cancelled: false,
      unavailable: true,
      error: 'Unable to invoke device authentication.',
    };
  }
}
