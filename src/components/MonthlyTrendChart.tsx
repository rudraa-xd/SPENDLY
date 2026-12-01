import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { formatMonthLabel, formatShortMonthLabel } from '@/lib/date';
import { formatINR } from '@/lib/money';
import type { MonthlyTotalPoint } from '@/services/reportService';

export interface MonthlyTrendChartProps {
  mode: 'cashflow' | 'savings';
  title: string;
  series: MonthlyTotalPoint[];
  emptyMessage: string;
}

const MAX_BAR_HEIGHT = 110;

function computeBarHeight(valuePaise: number, maxPaise: number): number {
  if (maxPaise <= 0 || valuePaise <= 0) {
    return 0;
  }
  return Math.max(4, Math.round((valuePaise * MAX_BAR_HEIGHT) / maxPaise));
}

/**
 * Interactive monthly bar chart for Income/Expenditure or Savings Balance/Flow trends.
 */
export function MonthlyTrendChart({ mode, title, series, emptyMessage }: MonthlyTrendChartProps) {
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  const defaultPoint =
    [...series]
      .reverse()
      .find((item) =>
        mode === 'cashflow'
          ? item.incomePaise > 0 || item.expensePaise > 0
          : item.savedPaise > 0 || item.releasedPaise > 0 || item.endSavingsPaise > 0,
      ) ??
    series[series.length - 1] ??
    null;

  const activePoint = series.find((item) => item.monthKey === selectedMonthKey) ?? defaultPoint;

  const hasNonZeroData = series.some((item) =>
    mode === 'cashflow'
      ? item.incomePaise > 0 || item.expensePaise > 0
      : item.savedPaise > 0 || item.releasedPaise > 0 || item.endSavingsPaise > 0,
  );

  let maxMetricPaise = 0;
  for (const item of series) {
    if (mode === 'cashflow') {
      maxMetricPaise = Math.max(maxMetricPaise, item.incomePaise, item.expensePaise);
    } else {
      maxMetricPaise = Math.max(
        maxMetricPaise,
        Math.max(0, item.endSavingsPaise),
        item.savedPaise,
        item.releasedPaise,
      );
    }
  }

  const showYearInAxis =
    series.length > 12 || new Set(series.map((p) => p.monthKey.slice(0, 4))).size > 1;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.legendRow}>
          {mode === 'cashflow' ? (
            <>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: COLORS.addGreen }]} />
                <Text style={styles.legendText}>Income</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: COLORS.withdrawRed }]} />
                <Text style={styles.legendText}>Expense</Text>
              </View>
            </>
          ) : (
            <>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: COLORS.savingsBlue }]} />
                <Text style={styles.legendText}>Savings Bal</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: COLORS.savingsGold }]} />
                <Text style={styles.legendText}>Released</Text>
              </View>
            </>
          )}
        </View>
      </View>

      {series.length === 0 || !hasNonZeroData ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>{emptyMessage}</Text>
        </View>
      ) : (
        <>
          {activePoint ? (
            <View style={styles.detailBanner}>
              <Text style={styles.detailMonth}>{formatMonthLabel(activePoint.monthKey)}</Text>
              {mode === 'cashflow' ? (
                <View style={styles.detailMetrics}>
                  <Text style={[styles.detailMetric, { color: COLORS.addGreen }]}>
                    In +{formatINR(activePoint.incomePaise)}
                  </Text>
                  <Text style={[styles.detailMetric, { color: COLORS.withdrawRed }]}>
                    Out −{formatINR(activePoint.expensePaise)}
                  </Text>
                  <Text
                    style={[
                      styles.detailMetric,
                      {
                        color:
                          activePoint.netCashFlowPaise >= 0 ? COLORS.addGreen : COLORS.withdrawRed,
                      },
                    ]}
                  >
                    Net {activePoint.netCashFlowPaise >= 0 ? '+' : ''}
                    {formatINR(activePoint.netCashFlowPaise)}
                  </Text>
                </View>
              ) : (
                <View style={styles.detailMetrics}>
                  <Text style={[styles.detailMetric, { color: COLORS.savingsBlue }]}>
                    Bal {formatINR(activePoint.endSavingsPaise)}
                  </Text>
                  <Text style={[styles.detailMetric, { color: COLORS.textSecondary }]}>
                    Saved {formatINR(activePoint.savedPaise)}
                  </Text>
                  <Text style={[styles.detailMetric, { color: COLORS.savingsGold }]}>
                    Rel {formatINR(activePoint.releasedPaise)}
                  </Text>
                </View>
              )}
            </View>
          ) : null}

          <View style={styles.ceilingRow}>
            <Text style={styles.ceilingLabel}>Peak: {formatINR(maxMetricPaise)}</Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[
              styles.barsContainer,
              series.length <= 6 && styles.barsCentered,
            ]}
          >
            {series.map((point) => {
              const isSelected = activePoint?.monthKey === point.monthKey;
              return (
                <Pressable
                  key={point.monthKey}
                  accessibilityRole="button"
                  onPress={() => setSelectedMonthKey(point.monthKey)}
                  style={[styles.barCol, isSelected && styles.barColSelected]}
                  testID={`chart-${mode}-${point.monthKey}`}
                >
                  <View style={styles.barPlotArea}>
                    {mode === 'cashflow' ? (
                      <View style={styles.pairedBars}>
                        <View
                          style={[
                            styles.bar,
                            {
                              height: computeBarHeight(point.incomePaise, maxMetricPaise),
                              backgroundColor: COLORS.addGreen,
                            },
                          ]}
                        />
                        <View
                          style={[
                            styles.bar,
                            {
                              height: computeBarHeight(point.expensePaise, maxMetricPaise),
                              backgroundColor: COLORS.withdrawRed,
                            },
                          ]}
                        />
                      </View>
                    ) : (
                      <View style={styles.pairedBars}>
                        <View
                          style={[
                            styles.bar,
                            {
                              height: computeBarHeight(
                                Math.max(0, point.endSavingsPaise),
                                maxMetricPaise,
                              ),
                              backgroundColor: COLORS.savingsBlue,
                            },
                          ]}
                        />
                        <View
                          style={[
                            styles.bar,
                            {
                              height: computeBarHeight(point.releasedPaise, maxMetricPaise),
                              backgroundColor: COLORS.savingsGold,
                            },
                          ]}
                        />
                      </View>
                    )}
                  </View>
                  <Text style={[styles.xLabel, isSelected && styles.xLabelSelected]}>
                    {formatShortMonthLabel(point.monthKey, showYearInAxis)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  legendRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  emptyBox: {
    paddingVertical: SPACING.xl,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  detailBanner: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: 4,
  },
  detailMonth: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  detailMetrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  detailMetric: {
    fontSize: 12,
    fontWeight: '700',
  },
  ceilingRow: {
    alignItems: 'flex-end',
  },
  ceilingLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
    paddingTop: SPACING.xs,
    minWidth: '100%',
  },
  barsCentered: {
    justifyContent: 'space-around',
  },
  barCol: {
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: RADII.sm,
    minWidth: 42,
  },
  barColSelected: {
    backgroundColor: COLORS.surfaceMuted,
  },
  barPlotArea: {
    height: MAX_BAR_HEIGHT,
    justifyContent: 'flex-end',
  },
  pairedBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  bar: {
    width: 10,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  xLabel: {
    marginTop: 6,
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  xLabelSelected: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
});
