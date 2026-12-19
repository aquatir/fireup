import { describe, expect, it } from 'vitest';
import type { LatestStockReturnResponse } from '../api/returnsApi';
import {
  WARNING_NO_30Y_USING_10Y,
  WARNING_NO_HISTORY_USING_DEFAULT,
  WARNING_UNDER_10Y_USING_ALL_TIME,
  percentToRateString,
  resolveCustomEntryReturn,
  resolveTickerReturn,
} from './expectedReturns';

const latestReturn: LatestStockReturnResponse = {
  ticker: 'VOO',
  priceDate: '2026-12-11',
  returnFullTime: 0.1,
  return30y: 0.09,
  return10y: 0.08,
};

describe('resolveTickerReturn', () => {
  it('defaults to the 30-year return without a warning', () => {
    expect(resolveTickerReturn(latestReturn, undefined, 0.07)).toEqual({
      mode: '30y',
      rate: 0.09,
      resolvedFrom: '30y',
      warning: null,
    });
  });

  it('falls back to 10-year return with a warning when 30-year history is missing', () => {
    expect(resolveTickerReturn({ ...latestReturn, return30y: null }, undefined, 0.07)).toEqual({
      mode: '30y',
      rate: 0.08,
      resolvedFrom: '10y',
      warning: WARNING_NO_30Y_USING_10Y,
    });
  });

  it('falls back to all-time return with a warning when 10-year history is also missing', () => {
    expect(
      resolveTickerReturn({ ...latestReturn, return30y: null, return10y: null }, undefined, 0.07),
    ).toEqual({
      mode: '30y',
      rate: 0.1,
      resolvedFrom: 'allTime',
      warning: WARNING_UNDER_10Y_USING_ALL_TIME,
    });
  });

  it('falls back to the default assumption when no return data exists', () => {
    expect(resolveTickerReturn(null, undefined, 0.07)).toEqual({
      mode: '30y',
      rate: 0.07,
      resolvedFrom: 'fallback',
      warning: WARNING_NO_HISTORY_USING_DEFAULT,
    });
  });

  it('warns when the ticker has return rows but none of the windows are populated', () => {
    expect(
      resolveTickerReturn(
        { ...latestReturn, returnFullTime: null, return30y: null, return10y: null },
        undefined,
        0.07,
      ),
    ).toEqual({
      mode: '30y',
      rate: 0.07,
      resolvedFrom: 'fallback',
      warning: WARNING_NO_HISTORY_USING_DEFAULT,
    });
  });

  it('does not warn while the latest return is still loading', () => {
    expect(resolveTickerReturn(undefined, undefined, 0.07)).toEqual({
      mode: '30y',
      rate: 0.07,
      resolvedFrom: 'fallback',
      warning: null,
    });
  });

  it('honors explicit 10y, allTime, and custom selections', () => {
    expect(resolveTickerReturn(latestReturn, { mode: '10y' }, 0.07).rate).toBe(0.08);
    expect(resolveTickerReturn(latestReturn, { mode: 'allTime' }, 0.07).rate).toBe(0.1);
    expect(
      resolveTickerReturn(latestReturn, { mode: 'custom', annualRate: '0.12' }, 0.07),
    ).toEqual({
      mode: 'custom',
      rate: 0.12,
      resolvedFrom: 'custom',
      warning: null,
    });
  });
});

describe('resolveCustomEntryReturn', () => {
  it('uses the custom override when present and falls back to the account rate', () => {
    expect(resolveCustomEntryReturn(0.09, { mode: 'custom', annualRate: '0.12' })).toBe(0.12);
    expect(resolveCustomEntryReturn(0.09, undefined)).toBe(0.09);
  });
});

describe('percentToRateString', () => {
  it('converts percentages to decimal rate strings and clamps them', () => {
    expect(percentToRateString(7.5)).toBe('0.075');
    expect(percentToRateString(150)).toBe('1');
    expect(percentToRateString(-150)).toBe('-1');
  });
});
