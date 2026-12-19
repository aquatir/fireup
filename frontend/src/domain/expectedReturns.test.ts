import { describe, expect, it } from 'vitest';
import type { LatestStockReturnResponse } from '../api/returnsApi';
import { UserDocumentSchema, type PortfolioSnapshot } from '../api/userDocumentSchema';
import { buildAllocationEntries } from './allocation';
import {
  WARNING_FETCH_ERROR_USING_DEFAULT,
  WARNING_NO_30Y_USING_10Y,
  WARNING_NO_HISTORY_USING_DEFAULT,
  WARNING_UNDER_10Y_USING_ALL_TIME,
  WARNING_UNSUPPORTED_HISTORY_USING_DEFAULT,
  resolveCustomEntryReturn,
  resolveProjectionReturns,
  resolveTickerReturn,
} from './expectedReturns';
import { projectNetWorth } from './projection';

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

  it('warns and falls back when a fetch error prevented loading historical returns', () => {
    expect(resolveTickerReturn(undefined, undefined, 0.07, 'HTTP 500')).toEqual({
      mode: '30y',
      rate: 0.07,
      resolvedFrom: 'fallback',
      warning: WARNING_FETCH_ERROR_USING_DEFAULT,
    });
  });

  it('accepts historical CAGR above 100 percent', () => {
    expect(resolveTickerReturn({ ...latestReturn, return30y: 1.5 }, undefined, 0.07)).toEqual({
      mode: '30y',
      rate: 1.5,
      resolvedFrom: '30y',
      warning: null,
    });

    expect(
      resolveTickerReturn(
        { ...latestReturn, return30y: null, return10y: null, returnFullTime: 3.0 },
        undefined,
        0.07,
      ),
    ).toEqual({
      mode: '30y',
      rate: 3,
      resolvedFrom: 'allTime',
      warning: WARNING_UNDER_10Y_USING_ALL_TIME,
    });
  });

  it('falls back with a warning when the selected historical CAGR is out of range', () => {
    expect(
      resolveTickerReturn({ ...latestReturn, return30y: 100.5 }, undefined, 0.07),
    ).toEqual({
      mode: '30y',
      rate: 0.07,
      resolvedFrom: 'fallback',
      warning: WARNING_UNSUPPORTED_HISTORY_USING_DEFAULT,
    });

    expect(
      resolveTickerReturn({ ...latestReturn, returnFullTime: -1.2 }, { mode: 'allTime' }, 0.07),
    ).toEqual({
      mode: 'allTime',
      rate: 0.07,
      resolvedFrom: 'fallback',
      warning: WARNING_UNSUPPORTED_HISTORY_USING_DEFAULT,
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

describe('resolveProjectionReturns', () => {
  const customSnapshot: PortfolioSnapshot = {
    date: '2026-12-15',
    accounts: [
      { type: 'Custom', name: 'PE', balance: '10000.00', annualRate: '0' },
      { type: 'Custom', name: 'PE', balance: '10000.00', annualRate: '0.2' },
    ],
  };

  it('does not override same-name Custom accounts unless an explicit override is saved', () => {
    const resolution = resolveProjectionReturns({
      activeAllocations: buildAllocationEntries(customSnapshot),
      latestSnapshot: customSnapshot,
      expectedReturns: {},
      returnsByTicker: {},
      fallbackBrokerageRate: 0.07,
    });

    expect(resolution.resolvedExpectedReturns['custom:PE']).toBeUndefined();
    expect(resolution.returnInfoByKey['custom:PE']).toEqual({
      kind: 'editable',
      effectiveRate: 0.1,
    });

    const document = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: {
        brokerageAnnualReturn: '0.07',
        fixedDepositAnnualReturn: '0.0475',
        cashAnnualReturn: '0.01',
      },
      snapshots: [customSnapshot],
    });
    const projection = projectNetWorth(document, {
      years: 2,
      expectedReturns: resolution.resolvedExpectedReturns,
    });

    // 10,000 * 1.00^2 + 10,000 * 1.20^2 = 24,400
    expect(projection.points.at(-1)?.custom).toBe(24400);
  });

  it('applies an explicit override to all same-name Custom accounts', () => {
    const resolution = resolveProjectionReturns({
      activeAllocations: buildAllocationEntries(customSnapshot),
      latestSnapshot: customSnapshot,
      expectedReturns: { 'custom:PE': { mode: 'custom', annualRate: '0.10' } },
      returnsByTicker: {},
      fallbackBrokerageRate: 0.07,
    });

    expect(resolution.resolvedExpectedReturns['custom:PE']).toBe(0.1);
  });

  it('passes historical CAGR above 100 percent through to projection resolution', () => {
    const snapshot: PortfolioSnapshot = {
      date: '2026-12-15',
      accounts: [
        {
          type: 'Brokerage',
          name: 'Brokerage',
          balance: '10000.00',
          holdings: [{ ticker: 'NVDA', shares: '10' }],
        },
      ],
    };
    const resolution = resolveProjectionReturns({
      activeAllocations: buildAllocationEntries(snapshot),
      latestSnapshot: snapshot,
      expectedReturns: {},
      returnsByTicker: {
        NVDA: {
          ticker: 'NVDA',
          priceDate: '2026-12-11',
          returnFullTime: 1.5,
          return30y: 1.5,
          return10y: 1.25,
        },
      },
      fallbackBrokerageRate: 0.07,
    });

    expect(resolution.resolvedExpectedReturns['brokerage:NVDA']).toBe(1.5);
    expect(resolution.returnInfoByKey['brokerage:NVDA']).toMatchObject({
      kind: 'ticker',
      effectiveRate: 1.5,
      warning: null,
    });
  });

  it('marks fixed deposit and cash rows as readonly and resolves ticker fallbacks', () => {
    const snapshot: PortfolioSnapshot = {
      date: '2026-12-15',
      accounts: [
        {
          type: 'Brokerage',
          name: 'Brokerage',
          balance: '10000.00',
          holdings: [{ ticker: 'VOO', shares: '10' }],
        },
        { type: 'FixedDeposit', name: 'CD', principal: '5000.00', annualRate: '0.04' },
        { type: 'Cash', name: 'Cash', balance: '1000.00' },
      ],
    };
    const resolution = resolveProjectionReturns({
      activeAllocations: buildAllocationEntries(snapshot),
      latestSnapshot: snapshot,
      expectedReturns: {},
      returnsByTicker: {},
      errorsByTicker: { VOO: 'HTTP 500' },
      fallbackBrokerageRate: 0.07,
    });

    expect(resolution.returnInfoByKey['brokerage:VOO']).toMatchObject({
      kind: 'ticker',
      ticker: 'VOO',
      effectiveRate: 0.07,
      warning: WARNING_FETCH_ERROR_USING_DEFAULT,
    });
    expect(resolution.returnInfoByKey.fixedDeposit).toEqual({ kind: 'readonly' });
    expect(resolution.returnInfoByKey.cash).toEqual({ kind: 'readonly' });
  });
});
