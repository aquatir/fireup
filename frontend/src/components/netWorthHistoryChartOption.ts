import type { ComposeOption } from 'echarts/core';
import type { LineSeriesOption } from 'echarts/charts';
import type {
  GridComponentOption,
  LegendComponentOption,
  TooltipComponentOption,
} from 'echarts/components';
import type { Currency, PortfolioSnapshot } from '../api/userDocumentSchema';
import { formatMoney } from '../utils/format';

export type NetWorthHistoryChartOption = ComposeOption<
  | LineSeriesOption
  | GridComponentOption
  | LegendComponentOption
  | TooltipComponentOption
>;

const TOTAL_COLOR = '#12b886';
const BROKERAGE_COLOR = '#228be6';
const FIXED_DEPOSIT_COLOR = '#fd7e14';
const CASH_COLOR = '#868e96';
const CUSTOM_COLOR = '#7950f2';

export const HISTORY_SERIES_NAMES = {
  total: 'Total Net Worth',
  brokerage: 'Brokerage',
  fixedDeposit: 'Fixed Deposit',
  cash: 'Cash',
  custom: 'Custom',
} as const;

interface HistoryPoint {
  date: string;
  brokerage: number;
  fixedDeposit: number;
  cash: number;
  custom: number;
  totalNetWorth: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

function aggregateSnapshot(snapshot: PortfolioSnapshot): Omit<HistoryPoint, 'date'> {
  let brokerage = 0;
  let fixedDeposit = 0;
  let cash = 0;
  let custom = 0;
  for (const account of snapshot.accounts) {
    switch (account.type) {
      case 'Brokerage':
        brokerage += Number(account.balance);
        break;
      case 'FixedDeposit':
        fixedDeposit += Number(account.principal);
        break;
      case 'Cash':
        cash += Number(account.balance);
        break;
      case 'Custom':
        custom += Number(account.balance);
        break;
    }
  }
  return {
    brokerage: round2(brokerage),
    fixedDeposit: round2(fixedDeposit),
    cash: round2(cash),
    custom: round2(custom),
    totalNetWorth: round2(brokerage + fixedDeposit + cash + custom),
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
  const points: HistoryPoint[] = sorted.map((snapshot) => ({
    date: snapshot.date,
    ...aggregateSnapshot(snapshot),
  }));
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
  if (points.some((point) => point.custom > 0)) {
    series.push({
      name: HISTORY_SERIES_NAMES.custom,
      type: 'line',
      smooth: true,
      showSymbol: true,
      symbol: 'circle',
      symbolSize: 6,
      itemStyle: { color: CUSTOM_COLOR },
      lineStyle: { width: 2, color: CUSTOM_COLOR },
      emphasis: { focus: 'series' },
      data: points.map((point) => point.custom),
    });
  }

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
            return `${item.marker ?? ''} ${item.seriesName}: <b>${formatMoney(value, currency)}</b>`;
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
