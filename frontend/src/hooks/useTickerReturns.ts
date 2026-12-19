import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchLatestReturn, type LatestStockReturnResponse } from '../api/returnsApi';

export interface TickerReturnsState {
  returnsByTicker: Record<string, LatestStockReturnResponse | null>;
  errorsByTicker: Record<string, string>;
  resetErrors: () => void;
}

/**
 * Loads the latest historical return point for every active ticker, caching
 * results by normalized ticker and deduplicating in-flight requests.
 */
export function useTickerReturns(tickers: string[]): TickerReturnsState {
  const normalizedTickersKey = useMemo(() => {
    const unique = new Set<string>();
    for (const ticker of tickers) {
      const normalized = ticker.trim().toUpperCase();
      if (normalized) {
        unique.add(normalized);
      }
    }
    return Array.from(unique).sort().join(',');
  }, [tickers]);

  const [returnsByTicker, setReturnsByTicker] = useState<
    Record<string, LatestStockReturnResponse | null>
  >({});
  const [errorsByTicker, setErrorsByTicker] = useState<Record<string, string>>({});
  const [retryGeneration, setRetryGeneration] = useState(0);
  const inFlightRef = useRef<Map<string, symbol>>(new Map());

  const resetErrors = useCallback(() => {
    setErrorsByTicker({});
    inFlightRef.current = new Map();
    setRetryGeneration((generation) => generation + 1);
  }, []);

  useEffect(() => {
    const uniqueTickers = normalizedTickersKey ? normalizedTickersKey.split(',') : [];
    if (uniqueTickers.length === 0) {
      return;
    }

    const controller = new AbortController();
    const started: Array<{ ticker: string; token: symbol }> = [];

    for (const ticker of uniqueTickers) {
      if (
        Object.prototype.hasOwnProperty.call(returnsByTicker, ticker) ||
        Object.prototype.hasOwnProperty.call(errorsByTicker, ticker) ||
        inFlightRef.current.has(ticker)
      ) {
        continue;
      }
      const token = Symbol(ticker);
      inFlightRef.current.set(ticker, token);
      started.push({ ticker, token });
    }

    if (started.length === 0) {
      return;
    }

    for (const { ticker, token } of started) {
      fetchLatestReturn(ticker, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) {
            return;
          }
          setReturnsByTicker((previous) => ({ ...previous, [ticker]: result }));
          setErrorsByTicker((previous) => {
            if (!Object.prototype.hasOwnProperty.call(previous, ticker)) {
              return previous;
            }
            const next = { ...previous };
            delete next[ticker];
            return next;
          });
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) {
            return;
          }
          setErrorsByTicker((previous) => ({
            ...previous,
            [ticker]: err instanceof Error ? err.message : 'Unable to load historical returns',
          }));
        })
        .finally(() => {
          if (inFlightRef.current.get(ticker) === token) {
            inFlightRef.current.delete(ticker);
          }
        });
    }

    return () => {
      controller.abort();
      for (const { ticker, token } of started) {
        if (inFlightRef.current.get(ticker) === token) {
          inFlightRef.current.delete(ticker);
        }
      }
    };
    // returnsByTicker/errorsByTicker are intentionally omitted: cache updates must not abort
    // still-running sibling requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedTickersKey, retryGeneration]);

  return { returnsByTicker, errorsByTicker, resetErrors };
}
