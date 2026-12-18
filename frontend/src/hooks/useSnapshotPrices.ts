import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchPriceOnDate,
  fetchTickers,
  type StockPriceResponse,
  type TrackedTicker,
} from '../api/pricesApi';
import { isValidIsoDate } from '../api/userDocumentSchema';
import type { HoldingRow } from '../domain/snapshotDraft';

export interface SnapshotPricesState {
  tickers: TrackedTicker[];
  tickerLoadError: string | null;
  priceCache: Record<string, StockPriceResponse | null>;
  priceErrors: Record<string, string>;
  resetErrors: () => void;
}

/**
 * Loads the tracked ticker catalog and fetches prices on or before the snapshot
 * date for every selected ticker, deduplicating in-flight requests.
 */
export function useSnapshotPrices(
  opened: boolean,
  date: string,
  holdings: HoldingRow[],
): SnapshotPricesState {
  const [tickers, setTickers] = useState<TrackedTicker[]>([]);
  const [tickerLoadError, setTickerLoadError] = useState<string | null>(null);
  const [priceCache, setPriceCache] = useState<Record<string, StockPriceResponse | null>>({});
  const [priceErrors, setPriceErrors] = useState<Record<string, string>>({});
  const [retryGeneration, setRetryGeneration] = useState(0);
  const inFlightRef = useRef<Map<string, symbol>>(new Map());

  const resetErrors = useCallback(() => {
    setPriceErrors({});
    inFlightRef.current = new Map();
    setRetryGeneration((gen) => gen + 1);
  }, []);

  // Clear stale price errors and in-flight markers when the modal closes.
  useEffect(() => {
    if (opened) {
      return;
    }
    inFlightRef.current = new Map();
    setPriceErrors((prev) => (Object.keys(prev).length === 0 ? prev : {}));
  }, [opened]);

  // Load the tracked ticker catalog for the searchable dropdown.
  useEffect(() => {
    if (!opened) {
      return;
    }
    const controller = new AbortController();
    setTickerLoadError(null);
    fetchTickers(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setTickers(result);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setTickerLoadError(err instanceof Error ? err.message : 'Unable to load tickers');
      });
    return () => {
      controller.abort();
    };
  }, [opened]);

  // Fetch prices on or before the snapshot date for every selected ticker.
  useEffect(() => {
    if (!opened || !isValidIsoDate(date)) {
      return;
    }
    const controller = new AbortController();
    const startedKeys: Array<{ key: string; token: symbol }> = [];
    const tickersInUse = Array.from(
      new Set(
        holdings
          .map((holding) => holding.ticker)
          .filter((ticker): ticker is string => Boolean(ticker)),
      ),
    );
    for (const ticker of tickersInUse) {
      const key = `${ticker}:${date}`;
      if (
        Object.prototype.hasOwnProperty.call(priceCache, key) ||
        Object.prototype.hasOwnProperty.call(priceErrors, key) ||
        inFlightRef.current.has(key)
      ) {
        continue;
      }
      const token = Symbol(key);
      inFlightRef.current.set(key, token);
      startedKeys.push({ key, token });
      fetchPriceOnDate(ticker, date, controller.signal)
        .then((price) => {
          if (controller.signal.aborted) {
            return;
          }
          setPriceCache((prev) => ({ ...prev, [key]: price }));
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) {
            return;
          }
          setPriceErrors((prev) => ({
            ...prev,
            [key]: err instanceof Error ? err.message : 'Unable to load price',
          }));
        })
        .finally(() => {
          if (inFlightRef.current.get(key) === token) {
            inFlightRef.current.delete(key);
          }
        });
    }
    return () => {
      controller.abort();
      for (const { key, token } of startedKeys) {
        if (inFlightRef.current.get(key) === token) {
          inFlightRef.current.delete(key);
        }
      }
    };
    // priceCache/priceErrors are intentionally omitted: cache updates must not abort
    // still-running sibling requests for the same snapshot date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, date, holdings, retryGeneration]);

  return { tickers, tickerLoadError, priceCache, priceErrors, resetErrors };
}
