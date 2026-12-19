import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchLatestReturn, type LatestStockReturnResponse } from '../api/returnsApi';

export interface TickerReturnsState {
  returnsByTicker: Record<string, LatestStockReturnResponse | null>;
  loadingTickers: ReadonlySet<string>;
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
  const [loadingTickers, setLoadingTickers] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const inFlightRef = useRef<Map<string, symbol>>(new Map());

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

    setLoadingTickers((previous) => {
      const next = new Set(previous);
      for (const { ticker } of started) {
        next.add(ticker);
      }
      return next;
    });

    for (const { ticker, token } of started) {
      fetchLatestReturn(ticker, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) {
            return;
          }
          setReturnsByTicker((previous) => ({ ...previous, [ticker]: result }));
        })
        .catch(() => {
          if (controller.signal.aborted) {
            return;
          }
          setReturnsByTicker((previous) => ({ ...previous, [ticker]: null }));
        })
        .finally(() => {
          if (inFlightRef.current.get(ticker) === token) {
            inFlightRef.current.delete(ticker);
          }
          if (!controller.signal.aborted) {
            setLoadingTickers((previous) => {
              if (!previous.has(ticker)) {
                return previous;
              }
              const next = new Set(previous);
              next.delete(ticker);
              return next;
            });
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
      setLoadingTickers((previous) => {
        let changed = false;
        const next = new Set(previous);
        for (const { ticker } of started) {
          if (next.delete(ticker)) {
            changed = true;
          }
        }
        return changed ? next : previous;
      });
    };
    // returnsByTicker is intentionally omitted: cache updates must not abort sibling requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedTickersKey]);

  return { returnsByTicker, loadingTickers };
}
