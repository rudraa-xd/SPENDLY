import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyStateCard, ErrorBanner } from '@/components/StateFeedback';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { useAccounts } from '@/hooks/useAccounts';
import { formatINR } from '@/lib/money';
import { useUiStore } from '@/store/uiStore';

export default function AccountsScreen() {
  const router = useRouter();
  const showArchivedAccounts = useUiStore((s) => s.showArchivedAccounts);
  const setShowArchivedAccounts = useUiStore((s) => s.setShowArchivedAccounts);

  const { data, loading, error } = useAccounts(showArchivedAccounts);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Accounts</Text>
            <Text style={styles.subtitle}>
              Active Available: {formatINR(data.totalAvailablePaise)}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={() => router.push('/settings')}
              style={({ pressed }) => [styles.settingsBtn, pressed && styles.pressed]}
              testID="accounts-settings-btn"
            >
              <Text style={styles.settingsBtnText}>⚙ Settings</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/account/new')}
              style={({ pressed }) => [styles.createBtn, pressed && styles.pressed]}
              testID="accounts-create-btn"
            >
              <Text style={styles.createBtnText}>+ New Account</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.filterRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowArchivedAccounts(!showArchivedAccounts)}
            style={[styles.toggleChip, showArchivedAccounts && styles.toggleChipActive]}
            testID="toggle-show-archived"
          >
            <Text style={[styles.toggleText, showArchivedAccounts && styles.toggleTextActive]}>
              {showArchivedAccounts ? 'Showing Active + Archived' : 'Show Archived Accounts'}
            </Text>
          </Pressable>
        </View>

        {error ? <ErrorBanner message={error} /> : null}

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={COLORS.primary} />
          </View>
        ) : data.accounts.length === 0 ? (
          <EmptyStateCard
            title="No accounts found"
            description="Add a virtual account with its initial INR balance to start tracking."
            actionLabel="Create Account"
            onAction={() => router.push('/account/new')}
          />
        ) : (
          <View style={styles.list}>
            {data.accounts.map((account) => {
              const isArchived = account.archivedAt !== null;
              return (
                <Pressable
                  key={account.id}
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({ pathname: '/account/[id]', params: { id: account.id } })
                  }
                  style={({ pressed }) => [
                    styles.card,
                    isArchived && styles.cardArchived,
                    pressed && styles.pressed,
                  ]}
                  testID={`accounts-item-${account.name}`}
                >
                  <View style={styles.cardTop}>
                    <View style={styles.nameRow}>
                      <Text style={styles.name}>{account.name}</Text>
                      {isArchived ? (
                        <View style={styles.archivedBadge}>
                          <Text style={styles.archivedBadgeText}>Archived</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.balance}>{formatINR(account.balancePaise)}</Text>
                  </View>
                  <View style={styles.cardMeta}>
                    <Text style={styles.metaText}>
                      Opening: {formatINR(account.openingBalancePaise)}
                    </Text>
                    <Text style={styles.metaText}>Savings: {formatINR(account.savingsPaise)}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  settingsBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
  },
  settingsBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  createBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  createBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  filterRow: {
    flexDirection: 'row',
  },
  toggleChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  toggleChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  toggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  toggleTextActive: {
    color: COLORS.primaryText,
  },
  loadingBox: {
    paddingVertical: SPACING.xxl,
    alignItems: 'center',
  },
  list: {
    gap: SPACING.sm,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  cardArchived: {
    backgroundColor: COLORS.surfaceMuted,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  archivedBadge: {
    backgroundColor: COLORS.warningBg,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  archivedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.warningText,
  },
  balance: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  cardMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metaText: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  pressed: {
    opacity: 0.8,
  },
});
