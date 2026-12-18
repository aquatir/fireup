import type { ComposeOption } from 'echarts/core';
import type { LineSeriesOption } from 'echarts/charts';
import type {
  GridComponentOption,
  LegendComponentOption,
  TooltipComponentOption,
} from 'echarts/components';
import type { Currency, PortfolioSnapshot } from '../api/userDocumentSchema';
import { aggregateCustomByName, aggregateSnapshot, customAccountLabel, round2 } from '../domain/projection';
import { escapeHtml, formatMoney } from '../utils/format';
import {
  BROKERAGE_COLOR,
  CASH_COLOR,
  CUSTOM_COLORS,
  FIXED_DEPOSIT_COLOR,
  TOTAL_COLOR,
} from './chartPalette';

export type NetWorthHistoryChartOption = ComposeOption<
  | LineSeriesOption
  | GridComponentOption
  | LegendComponentOption
  | TooltipComponentOption
>;

export const HISTORY_SERIES_NAMES = {
  total: 'Total Net Worth',
  brokerage: 'Brokerage',
  fixedDeposit: 'Fixed Deposit',
  cash: 'Cash',
} as const;

interface HistoryPoint {
  date: string;
  brokerage: number;
  fixedDeposit: number;
  cash: number;
  customByName: Record<string, number>;
  totalNetWorth: number;
}

function historyPointOfSnapshot(snapshot: PortfolioSnapshot): HistoryPoint {
  const buckets = aggregateSnapshot(snapshot);
  return {
    date: snapshot.date,
    brokerage: buckets.brokerage,
    fixedDeposit: buckets.fixedDeposit,
    cash: buckets.cash,
    customByName: aggregateCustomByName(snapshot),
    totalNetWorth: round2(
      buckets.brokerage + buckets.fixedDeposit + buckets.cash + buckets.custom,
    ),
  };
}

interface HistoryTooltipParam {
  seriesName?: string;
  marker?: string;
  value?: number | [string | number, number];
  axisValue?: string | number;
}

/**
 * Builds a simple historical net worth graph across all user-entered snapshots.
 * Uses a category axis so even a single snapshot renders as a visible point.
 */
export function buildNetWorthHistoryChartOption(
  snapshots: PortfolioSnapshot[],
  currency: Currency,
): NetWorthHistoryChartOption {
  const sorted = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const points: HistoryPoint[] = sorted.map(historyPointOfSnapshot);
  const dates = points.map((point) => point.date);

  const series: LineSeriesOption[] = [
    {
      name: HISTORY_SERIES_NAMES.total,
      type: 'line',
      smooth: true,
      showSymbol: true,
      symbol: 'circle',
      symbolSize: 8,
      itemStyle: { color: TOTAL_COLOR },
      lineStyle: { width: 3, color: TOTAL_COLOR },
      emphasis: { focus: 'series' },
      data: points.map((point) => point.totalNetWorth),
    },
  ];

  if (points.some((point) => point.brokerage > 0)) {
    series.push({
      name: HISTORY_SERIES_NAMES.brokerage,
      type: 'line',
      smooth: true,
      showSymbol: true,
      symbol: 'circle',
      symbolSize: 6,
      itemStyle: { color: BROKERAGE_COLOR },
      lineStyle: { width: 2, color: BROKERAGE_COLOR },
      emphasis: { focus: 'series' },
      data: points.map((point) => point.brokerage),
    });
  }
  if (points.some((point) => point.fixedDeposit > 0)) {
    series.push({
      name: HISTORY_SERIES_NAMES.fixedDeposit,
      type: 'line',
      smooth: true,
      showSymbol: true,
      symbol: 'circle',
      symbolSize: 6,
      itemStyle: { color: FIXED_DEPOSIT_COLOR },
      lineStyle: { width: 2, color: FIXED_DEPOSIT_COLOR },
      emphasis: { focus: 'series' },
      data: points.map((point) => point.fixedDeposit),
    });
  }
  if (points.some((point) => point.cash > 0)) {
    series.push({
      name: HISTORY_SERIES_NAMES.cash,
      type: 'line',
      smooth: true,
      showSymbol: true,
      symbol: 'circle',
      symbolSize: 6,
      itemStyle: { color: CASH_COLOR },
      lineStyle: { width: 2, type: 'dashed', color: CASH_COLOR },
      emphasis: { focus: 'series' },
      data: points.map((point) => point.cash),
    });
  }
  const customNames: string[] = [];
  const seenCustomNames = new Set<string>();
  for (const point of points) {
    for (const name of Object.keys(point.customByName)) {
      if (!seenCustomNames.has(name)) {
        seenCustomNames.add(name);
        customNames.push(name);
      }
    }
  }
  customNames.forEach((name, index) => {
    if (!points.some((point) => (point.customByName[name] ?? 0) > 0)) {
      return;
    }
    const color = CUSTOM_COLORS[index % CUSTOM_COLORS.length]!;
    series.push({
      name: customAccountLabel(name),
      type: 'line',
      smooth: true,
      showSymbol: true,
      symbol: 'circle',
      symbolSize: 6,
      itemStyle: { color },
      lineStyle: { width: 2, color },
      emphasis: { focus: 'series' },
      data: points.map((point) => point.customByName[name] ?? 0),
    });
  });

  return {
    tooltip: {
      trigger: 'axis',
      formatter: (params) => {
        const list = (Array.isArray(params) ? params : [params]) as unknown as HistoryTooltipParam[];
        const head = list[0];
        if (!head) {
          return '';
        }
        const dateLabel = String(head.axisValue ?? '');
        const rows = list
          .filter((item) => item.seriesName)
          .map((item) => {
            const value = Array.isArray(item.value)
              ? item.value[1]
              : typeof item.value === 'number'
                ? item.value
                : 0;
            return `${item.marker ?? ''} ${escapeHtml(item.seriesName ?? '')}: <b>${formatMoney(value, currency)}</b>`;
          })
          .join('<br/>');
        return `${dateLabel}<br/>${rows}`;
      },
    },
    legend: { top: 0 },
    grid: { left: 16, right: 16, top: 40, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: dates,
      boundaryGap: true,
    },
    yAxis: {
      type: 'value',
      axisLabel: { formatter: (value: number) => formatMoney(value, currency) },
      splitLine: { lineStyle: { type: 'dashed' } },
    },
    series,
  };
}
