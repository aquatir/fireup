import type { LatestStockReturnResponse } from '../api/returnsApi';
import type { ExpectedReturnSetting, ReturnMode } from '../api/userDocumentSchema';
import { percentToRateString } from './snapshotDraft';

export { percentToRateString };

export type ResolvedReturnSource = '30y' | '10y' | 'allTime' | 'custom' | 'fallback';

export interface ResolvedTickerReturn {
  mode: ReturnMode;
  rate: number;
  resolvedFrom: ResolvedReturnSource;
  warning: string | null;
}

export interface ExpectedReturnRowInfo {
  /** Present for brokerage:TICKER entries; undefined for custom/other entries. */
  ticker?: string;
  /** Latest historical returns from /api/returns/{ticker}/latest (null if 404, undefined if loading). */
  latestReturn?: LatestStockReturnResponse | null;
  /** Currently saved or default mode ('30y' | '10y' | 'allTime' | 'custom'). */
  mode: ReturnMode;
  /** Effective annual return as a decimal (e.g. 0.095 for 9.5%). */
  effectiveRate: number;
  /** Fallback warning tooltip message, if any. */
  warning: string | null;
  /** True for brokerage:TICKER, brokerage, and custom:NAME entries; false for fixedDeposit/cash. */
  editableReturn: boolean;
}

export const WARNING_NO_30Y_USING_10Y =
  "30-year history isn't available for this ticker. Using 10-year CAGR instead.";
export const WARNING_UNDER_10Y_USING_ALL_TIME =
  'This ticker has less than 10 years of history. Using all-time CAGR instead.';
export const WARNING_NO_HISTORY_USING_DEFAULT =
  'No historical return data is available for this ticker. Using the default return assumption.';

export function resolveTickerReturn(
  latestReturn: LatestStockReturnResponse | null | undefined,
  setting: ExpectedReturnSetting | undefined,
  fallbackRate: number,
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

  if (mode === '30y') {
    if (latestReturn?.return30y != null) {
      return { mode, rate: latestReturn.return30y, resolvedFrom: '30y', warning: null };
    }
    if (latestReturn?.return10y != null) {
      return {
        mode,
        rate: latestReturn.return10y,
        resolvedFrom: '10y',
        warning: WARNING_NO_30Y_USING_10Y,
      };
    }
    if (latestReturn?.returnFullTime != null) {
      return {
        mode,
        rate: latestReturn.returnFullTime,
        resolvedFrom: 'allTime',
        warning: WARNING_UNDER_10Y_USING_ALL_TIME,
      };
    }
    return {
      mode,
      rate: fallbackRate,
      resolvedFrom: 'fallback',
      warning: latestReturn !== undefined ? WARNING_NO_HISTORY_USING_DEFAULT : null,
    };
  }

  if (mode === '10y') {
    if (latestReturn?.return10y != null) {
      return { mode, rate: latestReturn.return10y, resolvedFrom: '10y', warning: null };
    }
    if (latestReturn?.returnFullTime != null) {
      return {
        mode,
        rate: latestReturn.returnFullTime,
        resolvedFrom: 'allTime',
        warning: WARNING_UNDER_10Y_USING_ALL_TIME,
      };
    }
    return {
      mode,
      rate: fallbackRate,
      resolvedFrom: 'fallback',
      warning: latestReturn !== undefined ? WARNING_NO_HISTORY_USING_DEFAULT : null,
    };
  }

  if (mode === 'allTime') {
    if (latestReturn?.returnFullTime != null) {
      return {
        mode: 'allTime',
        rate: latestReturn.returnFullTime,
        resolvedFrom: 'allTime',
        warning: null,
      };
    }
    return {
      mode: 'allTime',
      rate: fallbackRate,
      resolvedFrom: 'fallback',
      warning: latestReturn !== undefined ? WARNING_NO_HISTORY_USING_DEFAULT : null,
    };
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
