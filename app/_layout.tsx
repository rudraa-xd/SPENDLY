import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LockScreen } from '@/components/LockScreen';
import { COLORS } from '@/constants/colors';
import { ensureDatabaseReady } from '@/db/migrate';
import { AppLockContext, useAppLock } from '@/hooks/useAppLock';

type InitState = { status: 'loading' } | { status: 'ready' } | { status: 'error'; message: string };

function AppLockGate() {
  const appLock = useAppLock();

  return (
    <AppLockContext.Provider value={appLock}>
      <View style={appLock.isLocked ? styles.hidden : styles.flex}>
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
      </View>

      {appLock.isLocked ? (
        <LockScreen
          isAuthenticating={appLock.isAuthenticating}
          authError={appLock.authError}
          onUnlock={() => {
            void appLock.unlock();
          }}
        />
      ) : null}
    </AppLockContext.Provider>
  );
}

export default function RootLayout() {
  const [initState, setInitState] = useState<InitState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;

    ensureDatabaseReady()
      .then(() => {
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
        <View style={styles.center}>
          <StatusBar style="dark" />
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Initializing SPENDLY...</Text>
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
  flex: {
    flex: 1,
  },
  hidden: {
    display: 'none',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: COLORS.background,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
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
