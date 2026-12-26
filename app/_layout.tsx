import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BrandMark } from '@/components/BrandMark';
import { LockScreen } from '@/components/LockScreen';
import { COLORS } from '@/constants/colors';
import { ensureDatabaseReady } from '@/db/migrate';
import { AppLockContext, useAppLock } from '@/hooks/useAppLock';
import { cleanupStaleBackupExports } from '@/lib/backupIo';

type InitState = { status: 'loading' } | { status: 'ready' } | { status: 'error'; message: string };

export function AppLockGate() {
  const appLock = useAppLock();

  return (
    <AppLockContext.Provider value={appLock}>
      {appLock.isLocked ? (
        <LockScreen
          isAuthenticating={appLock.isAuthenticating}
          authError={appLock.authError}
          onUnlock={() => {
            void appLock.unlock();
          }}
        />
      ) : (
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: COLORS.surface },
            headerTintColor: COLORS.textPrimary,
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: COLORS.background },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="account/new"
            options={{ presentation: 'modal', title: 'New Account' }}
          />
          <Stack.Screen name="account/[id]" options={{ title: 'Account Details' }} />
          <Stack.Screen name="entry/[kind]" options={{ presentation: 'modal', title: 'Entry' }} />
          <Stack.Screen
            name="savings-transfer"
            options={{ presentation: 'modal', title: 'Savings Transfer' }}
          />
          <Stack.Screen name="settings" options={{ title: 'Settings & Backup' }} />
        </Stack>
      )}
    </AppLockContext.Provider>
  );
}

export default function RootLayout() {
  const [initState, setInitState] = useState<InitState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;

    ensureDatabaseReady()
      .then(() => {
        void cleanupStaleBackupExports();
        if (!cancelled) {
          setInitState({ status: 'ready' });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message =
            error instanceof Error ? error.message : 'Failed to initialize local database.';
          setInitState({ status: 'error', message });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (initState.status === 'loading') {
    return (
      <SafeAreaProvider>
        <View style={styles.loadingScreen}>
          <StatusBar style="light" />
          <BrandMark size={84} withBorder />
          <Text style={styles.loadingTitle}>Spendly</Text>
          <ActivityIndicator size="small" color={COLORS.brandCyan} style={styles.spinner} />
          <Text style={styles.loadingText}>Initializing Spendly...</Text>
        </View>
      </SafeAreaProvider>
    );
  }

  if (initState.status === 'error') {
    return (
      <SafeAreaProvider>
        <View style={styles.center}>
          <StatusBar style="dark" />
          <Text style={styles.errorTitle}>Database Initialization Error</Text>
          <Text style={styles.errorText}>{initState.message}</Text>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppLockGate />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: COLORS.background,
  },
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: COLORS.brandBg,
  },
  loadingTitle: {
    marginTop: 14,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: COLORS.brandCore,
  },
  spinner: {
    marginTop: 20,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: '600',
    color: '#CBD5E1',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.withdrawRed,
  },
  errorText: {
    marginTop: 8,
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
});
