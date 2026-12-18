import { describe, expect, it } from 'vitest';
import type { LineSeriesOption } from 'echarts/charts';
import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import {
  HISTORY_SERIES_NAMES,
  buildNetWorthHistoryChartOption,
  type NetWorthHistoryChartOption,
} from './netWorthHistoryChartOption';

const seriesOf = (option: NetWorthHistoryChartOption): LineSeriesOption[] =>
  option.series as LineSeriesOption[];

const singleSnapshot: PortfolioSnapshot = {
  date: '2026-12-15',
  accounts: [
    { type: 'Cash', name: 'Cash', balance: '5000.00' },
  ],
};

describe('buildNetWorthHistoryChartOption', () => {
  it('draws a visible point for a single snapshot on a category axis', () => {
    const option = buildNetWorthHistoryChartOption([singleSnapshot], 'USD');
    const total = seriesOf(option)[0];

    expect(option.xAxis).toMatchObject({ type: 'category', data: ['2026-12-15'] });
    expect(total?.showSymbol).toBe(true);
    expect(total?.data).toEqual([5000]);
  });

  it('sorts snapshots by date and omits buckets with no value', () => {
    const snapshots: PortfolioSnapshot[] = [
      {
        date: '2026-12-18',
        accounts: [
          { type: 'Cash', name: 'Cash', balance: '6000.00' },
          { type: 'FixedDeposit', name: 'CD', principal: '1000.00', annualRate: '0.04' },
        ],
      },
      { date: '2026-12-15', accounts: [{ type: 'Cash', name: 'Cash', balance: '5000.00' }] },
    ];

    const option = buildNetWorthHistoryChartOption(snapshots, 'USD');
    expect(option.xAxis).toMatchObject({ type: 'category', data: ['2026-12-15', '2026-12-18'] });

    const names = seriesOf(option).map((series) => series.name);
    expect(names).toEqual([
      HISTORY_SERIES_NAMES.total,
      HISTORY_SERIES_NAMES.fixedDeposit,
      HISTORY_SERIES_NAMES.cash,
    ]);

    const total = seriesOf(option)[0];
    expect(total?.data).toEqual([5000, 7000]);
  });

  it('formats y-axis ticks compactly', () => {
    const option = buildNetWorthHistoryChartOption([singleSnapshot], 'USD');
    const yAxis = option.yAxis as { axisLabel: { formatter: (value: number) => string } };

    expect(yAxis.axisLabel.formatter(1_500_000)).toBe('$1.5M');
  });

  it('draws named custom accounts as separate series', () => {
    const snapshots: PortfolioSnapshot[] = [
      {
        date: '2026-12-15',
        accounts: [
          { type: 'Custom', name: 'Private Equity', balance: '2000.00', annualRate: '0.09' },
          { type: 'Custom', name: 'Crypto', balance: '500.00', annualRate: '0.05' },
        ],
      },
    ];

    const option = buildNetWorthHistoryChartOption(snapshots, 'USD');
    const names = seriesOf(option).map((series) => series.name);

    expect(names).toEqual([
      HISTORY_SERIES_NAMES.total,
      'Custom - Private Equity',
      'Custom - Crypto',
    ]);
    expect(seriesOf(option).slice(1).map((series) => series.data)).toEqual([[2000], [500]]);
  });
});
