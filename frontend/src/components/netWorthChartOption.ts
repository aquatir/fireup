import type { ComposeOption } from 'echarts/core';
import type { LineSeriesOption } from 'echarts/charts';
import type {
  GridComponentOption,
  LegendComponentOption,
  MarkAreaComponentOption,
  MarkLineComponentOption,
  TooltipComponentOption,
} from 'echarts/components';
import { customAccountLabel, type ProjectionResult } from '../domain/projection';
import { formatCompactMoney, formatMoney } from '../utils/format';

/** Option type composed from only the echarts modules registered in `EChart.tsx`. */
export type NetWorthChartOption = ComposeOption<
  | LineSeriesOption
  | GridComponentOption
  | LegendComponentOption
  | MarkAreaComponentOption
  | MarkLineComponentOption
  | TooltipComponentOption
>;

const TOTAL_COLOR = '#12b886';
const BROKERAGE_COLOR = '#228be6';
const FIXED_DEPOSIT_COLOR = '#fd7e14';
const CASH_COLOR = '#868e96';
const CUSTOM_COLORS = ['#7950f2', '#9c36b5', '#ae3ec9', '#be4bdb', '#4c6ef5'];
const SEPARATOR_COLOR = '#adb5bd';
const FI_TARGET_COLOR = '#f59f00';

export const NET_WORTH_SERIES_NAMES = {
  total: 'Total Net Worth',
  brokerage: 'Brokerage',
  fixedDeposit: 'Fixed Deposit',
  cash: 'Cash',
} as const;

/** Minimal shape of a single echarts axis-tooltip callback parameter we rely on. */
interface TooltipParam {
  seriesName?: string;
  marker?: string;
  value?: [string | number, number];
}

function isoDateFromTimestamp(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

/**
 * Builds the net worth chart: user-entered actual snapshots followed by the
 * projection region, clearly separated by a "Projection starts" mark line and
 * a subtle shaded mark area. When the FI target is reached within the horizon,
 * an "FI Target Reached" mark line is drawn the same way. Hovering shows the
 * net worth at that point in time.
 */
export function buildNetWorthChartOption(projection: ProjectionResult): NetWorthChartOption {
  const lastDate =
    projection.points[projection.points.length - 1]?.date ?? projection.projectionStartDate;

  const markLineData: NonNullable<LineSeriesOption['markLine']>['data'] = [
    {
      name: 'Projection starts',
      xAxis: projection.projectionStartDate,
      lineStyle: { type: 'dashed', color: SEPARATOR_COLOR, width: 2 },
      label: { formatter: 'Projection starts', color: SEPARATOR_COLOR },
    },
  ];
  if (projection.fiTargetHitDate) {
    markLineData.push({
      name: 'FI Target Reached',
      xAxis: projection.fiTargetHitDate,
      lineStyle: { type: 'dashed', color: FI_TARGET_COLOR, width: 2 },
      label: { formatter: 'FI Target Reached', color: FI_TARGET_COLOR },
    });
  }

  // The time axis hands back parsed timestamps in tooltip params, while we keep
  // ISO strings in the data, so index the points both ways.
  const pointByIsoDate = new Map(projection.points.map((p) => [p.date, p]));
  const pointByTimestamp = new Map(projection.points.map((p) => [Date.parse(p.date), p]));

  const series: LineSeriesOption[] = [
    {
      name: NET_WORTH_SERIES_NAMES.total,
      type: 'line',
      smooth: true,
      symbol: 'circle',
      symbolSize: 6,
      itemStyle: { color: TOTAL_COLOR },
      lineStyle: { width: 3, color: TOTAL_COLOR },
      emphasis: { focus: 'series' },
      data: projection.points.map((p) => [p.date, p.totalNetWorth]),
      markLine: {
        silent: true,
        symbol: 'none',
        label: { position: 'insideEndTop' },
        data: markLineData,
      },
      markArea: {
        silent: true,
        itemStyle: { color: 'rgba(18, 184, 134, 0.07)' },
        data: [[{ xAxis: projection.projectionStartDate }, { xAxis: lastDate }]],
      },
    },
  ];

  if (projection.points.some((p) => p.brokerage > 0)) {
    series.push({
      name: NET_WORTH_SERIES_NAMES.brokerage,
      type: 'line',
      smooth: true,
      symbol: 'circle',
      symbolSize: 4,
      itemStyle: { color: BROKERAGE_COLOR },
      lineStyle: { width: 2, color: BROKERAGE_COLOR },
      emphasis: { focus: 'series' },
      data: projection.points.map((p) => [p.date, p.brokerage]),
    });
  }
  if (projection.points.some((p) => p.fixedDeposit > 0)) {
    series.push({
      name: NET_WORTH_SERIES_NAMES.fixedDeposit,
      type: 'line',
      smooth: true,
      symbol: 'circle',
      symbolSize: 4,
      itemStyle: { color: FIXED_DEPOSIT_COLOR },
      lineStyle: { width: 2, color: FIXED_DEPOSIT_COLOR },
      emphasis: { focus: 'series' },
      data: projection.points.map((p) => [p.date, p.fixedDeposit]),
    });
  }
  if (projection.points.some((p) => p.cash > 0)) {
    series.push({
      name: NET_WORTH_SERIES_NAMES.cash,
      type: 'line',
      smooth: true,
      symbol: 'circle',
      symbolSize: 4,
      itemStyle: { color: CASH_COLOR },
      lineStyle: { width: 2, type: 'dashed', color: CASH_COLOR },
      emphasis: { focus: 'series' },
      data: projection.points.map((p) => [p.date, p.cash]),
    });
  }
  const customNames: string[] = [];
  const seenCustomNames = new Set<string>();
  for (const point of projection.points) {
    for (const name of Object.keys(point.customByName)) {
      if (!seenCustomNames.has(name)) {
        seenCustomNames.add(name);
        customNames.push(name);
      }
    }
  }
  customNames.forEach((name, index) => {
    if (!projection.points.some((point) => (point.customByName[name] ?? 0) > 0)) {
      return;
    }
    const color = CUSTOM_COLORS[index % CUSTOM_COLORS.length]!;
    series.push({
      name: customAccountLabel(name),
      type: 'line',
      smooth: true,
      symbol: 'circle',
      symbolSize: 4,
      itemStyle: { color },
      lineStyle: { width: 2, color },
      emphasis: { focus: 'series' },
      data: projection.points.map((point) => [point.date, point.customByName[name] ?? 0]),
    });
  });

  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line' },
      formatter: (params) => {
        const list = (Array.isArray(params) ? params : [params]) as unknown as TooltipParam[];
        const head = list[0];
        if (!head?.value) {
          return '';
        }
        const rawDate = head.value[0];
        const point =
          typeof rawDate === 'number' ? pointByTimestamp.get(rawDate) : pointByIsoDate.get(rawDate);
        const dateLabel =
          point?.date ??
          (typeof rawDate === 'string' ? rawDate : isoDateFromTimestamp(rawDate));
        const territory = point?.isProjected
          ? 'Projected (assumed rates)'
          : 'Actual (user-entered)';
        const rows = list
          .filter((p) => p.seriesName && p.value)
          .map((p) => `${p.marker ?? ''} ${p.seriesName}: <b>${formatMoney(p.value?.[1] ?? 0, projection.currency)}</b>`)
          .join('<br/>');
        return `${dateLabel} &middot; <i>${territory}</i><br/>${rows}`;
      },
    },
    legend: { top: 0 },
    grid: { left: 16, right: 16, top: 40, bottom: 8, containLabel: true },
    xAxis: {
      type: 'time',
      name: 'Year',
    },
    yAxis: {
      type: 'value',
      axisLabel: { formatter: (value: number) => formatCompactMoney(value, projection.currency) },
      splitLine: { lineStyle: { type: 'dashed' } },
    },
    series,
  };
}
