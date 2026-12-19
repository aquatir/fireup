import type { LatestStockReturnResponse } from '../api/returnsApi';
import {
  MAX_ANNUAL_RATE,
  MAX_ANNUAL_RATE_PERCENT,
  MIN_ANNUAL_RATE,
  MIN_ANNUAL_RATE_PERCENT,
  type ExpectedReturnSetting,
  type PortfolioSnapshot,
  type ReturnMode,
} from '../api/userDocumentSchema';
import type { AllocationEntry } from './allocation';

export type ResolvedReturnSource = '30y' | '10y' | 'allTime' | 'custom' | 'fallback';

export interface ResolvedTickerReturn {
  mode: ReturnMode;
  rate: number;
  resolvedFrom: ResolvedReturnSource;
  warning: string | null;
}

export type ExpectedReturnRowInfo =
  | {
      kind: 'ticker';
      ticker: string;
      /** Latest historical returns from /api/returns/{ticker}/latest (null if 404, undefined if loading). */
      latestReturn: LatestStockReturnResponse | null | undefined;
      /** Currently saved or default mode ('30y' | '10y' | 'allTime' | 'custom'). */
      mode: ReturnMode;
      /** Effective annual return as a decimal (e.g. 0.095 for 9.5%). */
      effectiveRate: number;
      /** Fallback warning tooltip message, if any. */
      warning: string | null;
    }
  | {
      kind: 'editable';
      /** Effective annual return as a decimal (e.g. 0.095 for 9.5%). */
      effectiveRate: number;
    }
  | {
      kind: 'readonly';
    };

export const WARNING_NO_30Y_USING_10Y =
  "30-year history isn't available for this ticker. Using 10-year CAGR instead.";
export const WARNING_UNDER_10Y_USING_ALL_TIME =
  'This ticker has less than 10 years of history. Using all-time CAGR instead.';
export const WARNING_NO_HISTORY_USING_DEFAULT =
  'No historical return data is available for this ticker. Using the default return assumption.';
export const WARNING_UNSUPPORTED_HISTORY_USING_DEFAULT =
  `Historical CAGR is outside the supported projection range (${MIN_ANNUAL_RATE_PERCENT}% to ${MAX_ANNUAL_RATE_PERCENT}%). Using the default return assumption.`;
export const WARNING_FETCH_ERROR_USING_DEFAULT =
  'Unable to load historical return data for this ticker. Using the default return assumption.';

function isSupportedProjectionRate(rate: number): boolean {
  return Number.isFinite(rate) && rate >= MIN_ANNUAL_RATE && rate <= MAX_ANNUAL_RATE;
}

export function resolveTickerReturn(
  latestReturn: LatestStockReturnResponse | null | undefined,
  setting: ExpectedReturnSetting | undefined,
  fallbackRate: number,
  fetchError?: string,
): ResolvedTickerReturn {
  const mode: ReturnMode = setting?.mode ?? '30y';

  if (mode === 'custom' && setting?.annualRate != null) {
    return {
      mode: 'custom',
      rate: Number(setting.annualRate),
      resolvedFrom: 'custom',
      warning: null,
    };
  }

  const fallbackResult = (): ResolvedTickerReturn => {
    const warning = fetchError
      ? WARNING_FETCH_ERROR_USING_DEFAULT
      : latestReturn !== undefined
        ? WARNING_NO_HISTORY_USING_DEFAULT
        : null;
    return {
      mode,
      rate: fallbackRate,
      resolvedFrom: 'fallback',
      warning,
    };
  };

  const historicalResult = (
    rate: number,
    resolvedFrom: ResolvedReturnSource,
    warning: string | null,
  ): ResolvedTickerReturn => {
    if (!isSupportedProjectionRate(rate)) {
      return {
        mode,
        rate: fallbackRate,
        resolvedFrom: 'fallback',
        warning: WARNING_UNSUPPORTED_HISTORY_USING_DEFAULT,
      };
    }
    return { mode, rate, resolvedFrom, warning };
  };

  if (mode === '30y') {
    if (latestReturn?.return30y != null) {
      return historicalResult(latestReturn.return30y, '30y', null);
    }
    if (latestReturn?.return10y != null) {
      return historicalResult(latestReturn.return10y, '10y', WARNING_NO_30Y_USING_10Y);
    }
    if (latestReturn?.returnFullTime != null) {
      return historicalResult(
        latestReturn.returnFullTime,
        'allTime',
        WARNING_UNDER_10Y_USING_ALL_TIME,
      );
    }
    return fallbackResult();
  }

  if (mode === '10y') {
    if (latestReturn?.return10y != null) {
      return historicalResult(latestReturn.return10y, '10y', null);
    }
    if (latestReturn?.returnFullTime != null) {
      return historicalResult(
        latestReturn.returnFullTime,
        'allTime',
        WARNING_UNDER_10Y_USING_ALL_TIME,
      );
    }
    return fallbackResult();
  }

  if (mode === 'allTime') {
    if (latestReturn?.returnFullTime != null) {
      return historicalResult(latestReturn.returnFullTime, 'allTime', null);
    }
    return fallbackResult();
  }

  // Invalid custom setting without annualRate falls back to the default assumption.
  return {
    mode: 'custom',
    rate: fallbackRate,
    resolvedFrom: 'fallback',
    warning: null,
  };
}

export function resolveCustomEntryReturn(
  accountRate: number,
  setting: ExpectedReturnSetting | undefined,
): number {
  if (setting?.mode === 'custom' && setting.annualRate != null) {
    return Number(setting.annualRate);
  }
  return accountRate;
}

export interface ProjectionReturnResolutionInput {
  activeAllocations: AllocationEntry[];
  latestSnapshot: PortfolioSnapshot | null;
  expectedReturns: Record<string, ExpectedReturnSetting>;
  returnsByTicker: Record<string, LatestStockReturnResponse | null>;
  errorsByTicker?: Record<string, string>;
  fallbackBrokerageRate: number;
}

export interface ProjectionReturnResolution {
  returnInfoByKey: Record<string, ExpectedReturnRowInfo>;
  resolvedExpectedReturns: Record<string, number>;
}

export function resolveProjectionReturns(
  input: ProjectionReturnResolutionInput,
): ProjectionReturnResolution {
  const returnInfoByKey: Record<string, ExpectedReturnRowInfo> = {};
  const resolvedExpectedReturns: Record<string, number> = {};

  const customRateTotals = new Map<
    string,
    { weightedRate: number; balance: number; firstRate: number }
  >();
  if (input.latestSnapshot) {
    for (const account of input.latestSnapshot.accounts) {
      if (account.type !== 'Custom') {
        continue;
      }
      const name = account.name.trim() || 'Custom';
      const balance = Number(account.balance);
      const rate = Number(account.annualRate);
      const existing = customRateTotals.get(name);
      if (existing) {
        existing.weightedRate += rate * balance;
        existing.balance += balance;
      } else {
        customRateTotals.set(name, { weightedRate: rate * balance, balance, firstRate: rate });
      }
    }
  }
  const customAccountRates = new Map<string, number>();
  for (const [name, totals] of customRateTotals) {
    customAccountRates.set(
      name,
      totals.balance > 0 ? totals.weightedRate / totals.balance : totals.firstRate,
    );
  }

  for (const entry of input.activeAllocations) {
    const setting = input.expectedReturns[entry.key];
    switch (entry.kind) {
      case 'brokerageTicker': {
        const latestReturn = input.returnsByTicker[entry.ticker];
        const resolved = resolveTickerReturn(
          latestReturn,
          setting,
          input.fallbackBrokerageRate,
          input.errorsByTicker?.[entry.ticker],
        );
        resolvedExpectedReturns[entry.key] = resolved.rate;
        returnInfoByKey[entry.key] = {
          kind: 'ticker',
          ticker: entry.ticker,
          latestReturn,
          mode: resolved.mode,
          effectiveRate: resolved.rate,
          warning: resolved.warning,
        };
        break;
      }
      case 'brokerageUntickered': {
        const hasOverride = setting?.mode === 'custom' && setting.annualRate != null;
        const rate = resolveCustomEntryReturn(input.fallbackBrokerageRate, setting);
        if (hasOverride) {
          resolvedExpectedReturns[entry.key] = rate;
        }
        returnInfoByKey[entry.key] = {
          kind: 'editable',
          effectiveRate: rate,
        };
        break;
      }
      case 'custom': {
        const hasOverride = setting?.mode === 'custom' && setting.annualRate != null;
        const rate = resolveCustomEntryReturn(
          customAccountRates.get(entry.accountName) ?? 0,
          setting,
        );
        if (hasOverride) {
          resolvedExpectedReturns[entry.key] = rate;
        }
        returnInfoByKey[entry.key] = {
          kind: 'editable',
          effectiveRate: rate,
        };
        break;
      }
      case 'fixedDeposit':
      case 'cash': {
        returnInfoByKey[entry.key] = { kind: 'readonly' };
        break;
      }
    }
  }

  return { returnInfoByKey, resolvedExpectedReturns };
}
