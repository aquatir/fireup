import { describe, expect, it } from 'vitest';
import type { LineSeriesOption } from 'echarts/charts';
import type { ProjectionResult } from '../domain/projection';
import {
  NET_WORTH_SERIES_NAMES,
  buildNetWorthChartOption,
  type NetWorthChartOption,
} from './netWorthChartOption';

const projection: ProjectionResult = {
  currency: 'USD',
  projectionStartDate: '2026-12-15',
  years: 2,
  fiTarget: 130000,
  fiTargetHitDate: '2027-12-15',
  points: [
    {
      date: '2024-06-01',
      isProjected: false,
      brokerage: 58000,
      fixedDeposit: 20000,
      cash: 8500,
      custom: 0,
      customByName: {},
      totalNetWorth: 86500,
    },
    {
      date: '2026-12-15',
      isProjected: false,
      brokerage: 84500,
      fixedDeposit: 30000,
      cash: 10500,
      custom: 0,
      customByName: {},
      totalNetWorth: 125000,
    },
    {
      date: '2027-12-15',
      isProjected: true,
      brokerage: 90415,
      fixedDeposit: 31425,
      cash: 10605,
      custom: 0,
      customByName: {},
      totalNetWorth: 132445,
    },
  ],
};

const seriesOf = (option: NetWorthChartOption): LineSeriesOption[] =>
  option.series as LineSeriesOption[];

const tooltipFormatterOf = (option: NetWorthChartOption): ((params: unknown) => string) =>
  (option.tooltip as unknown as { formatter: (params: unknown) => string }).formatter;

describe('buildNetWorthChartOption', () => {
  const option = buildNetWorthChartOption(projection);

  it('draws a separate line per bucket plus the total', () => {
    const names = seriesOf(option).map((s) => s.name);
    expect(names).toEqual([
      NET_WORTH_SERIES_NAMES.total,
      NET_WORTH_SERIES_NAMES.brokerage,
      NET_WORTH_SERIES_NAMES.fixedDeposit,
      NET_WORTH_SERIES_NAMES.cash,
    ]);
    for (const series of seriesOf(option)) {
      expect(series.data).toHaveLength(projection.points.length);
    }
  });

  it('uses a time axis and an axis-triggered hover tooltip', () => {
    expect(option.xAxis).toMatchObject({ type: 'time' });
    expect(option.tooltip).toMatchObject({ trigger: 'axis' });
  });

  it('plots the document data as-is on the actual region', () => {
    const totalSeries = seriesOf(option)[0];
    expect(totalSeries.data?.[0]).toEqual(['2024-06-01', 86500]);
    expect(totalSeries.data?.[1]).toEqual(['2026-12-15', 125000]);
  });

  it('marks the projection boundary and the FI target date', () => {
    const totalSeries = seriesOf(option)[0];
    const markLines = (totalSeries.markLine as { data: { name?: string; xAxis: string }[] }).data;

    expect(markLines).toHaveLength(2);
    expect(markLines[0]).toMatchObject({ name: 'Projection starts', xAxis: '2026-12-15' });
    expect(markLines[1]).toMatchObject({ name: 'FI Target Reached', xAxis: '2027-12-15' });
    expect(totalSeries.markArea?.data).toEqual([
      [{ xAxis: '2026-12-15' }, { xAxis: '2027-12-15' }],
    ]);
  });

  it('omits bucket series that stay at zero across the projection', () => {
    const onlyFixedDeposit = buildNetWorthChartOption({
      ...projection,
      points: projection.points.map((point) => ({
        ...point,
        brokerage: 0,
        cash: 0,
        custom: 0,
        totalNetWorth: point.fixedDeposit,
      })),
    });

    const names = seriesOf(onlyFixedDeposit).map((s) => s.name);
    expect(names).toEqual([
      NET_WORTH_SERIES_NAMES.total,
      NET_WORTH_SERIES_NAMES.fixedDeposit,
    ]);
  });

  it('draws one Custom - <name> series per named custom account', () => {
    const withCustom = buildNetWorthChartOption({
      ...projection,
      points: projection.points.map((point, index) => ({
        ...point,
        custom: 1000,
        customByName: {
          'Private Equity': 600 + index * 100,
          'Real Estate': 400,
        },
      })),
    });

    const names = seriesOf(withCustom).map((s) => s.name);
    expect(names).toContain('Custom - Private Equity');
    expect(names).toContain('Custom - Real Estate');
    expect(names).not.toContain('Custom');

    const privateEquity = seriesOf(withCustom).find(
      (s) => s.name === 'Custom - Private Equity',
    );
    expect(privateEquity?.data?.[1]).toEqual(['2026-12-15', 700]);
    const realEstate = seriesOf(withCustom).find((s) => s.name === 'Custom - Real Estate');
    expect(realEstate?.data?.[1]).toEqual(['2026-12-15', 400]);
  });

  it('omits named custom accounts that stay at zero across the projection', () => {
    const withZeroCustom = buildNetWorthChartOption({
      ...projection,
      points: projection.points.map((point) => ({
        ...point,
        customByName: { 'Empty Custom': 0 },
      })),
    });

    const names = seriesOf(withZeroCustom).map((s) => s.name);
    expect(names).toEqual([
      NET_WORTH_SERIES_NAMES.total,
      NET_WORTH_SERIES_NAMES.brokerage,
      NET_WORTH_SERIES_NAMES.fixedDeposit,
      NET_WORTH_SERIES_NAMES.cash,
    ]);
  });

  it('omits the FI target marker when the target is not reached', () => {
    const optionWithoutTarget = buildNetWorthChartOption({
      ...projection,
      fiTargetHitDate: null,
    });
    const totalSeries = seriesOf(optionWithoutTarget)[0];
    const markLines = (totalSeries.markLine as { data: { name?: string; xAxis: string }[] }).data;

    expect(markLines).toHaveLength(1);
    expect(markLines[0]).toMatchObject({ name: 'Projection starts', xAxis: '2026-12-15' });
  });
});

describe('net worth tooltip formatter', () => {
  it('labels actual points and formats every bucket as USD', () => {
    const option = buildNetWorthChartOption(projection);
    const formatter = tooltipFormatterOf(option);

    const html = formatter([
      { seriesName: 'Total Net Worth', marker: '<span/>', value: ['2024-06-01', 86500] },
      { seriesName: 'Brokerage', marker: '<span/>', value: ['2024-06-01', 58000] },
    ]);

    expect(html).toContain('2024-06-01');
    expect(html).toContain('Actual');
    expect(html).toContain('$86,500.00');
    expect(html).toContain('$58,000.00');
  });

  it('labels projected points even when the time axis hands back a timestamp', () => {
    const option = buildNetWorthChartOption(projection);
    const formatter = tooltipFormatterOf(option);

    const html = formatter([
      {
        seriesName: 'Total Net Worth',
        marker: '<span/>',
        value: [Date.parse('2027-12-15'), 132445],
      },
    ]);

    expect(html).toContain('2027-12-15');
    expect(html).toContain('Projected');
    expect(html).toContain('$132,445.00');
  });

  it('escapes custom account names in series labels', () => {
    const maliciousName = '<img src=x onerror=alert(1)>';
    const option = buildNetWorthChartOption({
      ...projection,
      points: projection.points.map((point) => ({
        ...point,
        custom: 100,
        customByName: { [maliciousName]: 100 },
      })),
    });
    const formatter = tooltipFormatterOf(option);

    const html = formatter([
      {
        seriesName: `Custom - ${maliciousName}`,
        marker: '<span/>',
        value: ['2024-06-01', 100],
      },
    ]);

    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});
