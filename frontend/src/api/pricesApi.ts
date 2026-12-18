import { z } from 'zod';
import { CurrencySchema } from './userDocumentSchema';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const TrackedTickerSchema = z.object({
  ticker: z.string().min(1),
  currency: CurrencySchema,
});

export const TrackedTickersResponseSchema = z.object({
  tickers: z.array(TrackedTickerSchema),
});

export const PriceProviderSchema = z.enum(['yahoo', 'stooq']);
export type PriceProvider = z.infer<typeof PriceProviderSchema>;

export const StockPriceResponseSchema = z.object({
  ticker: z.string().min(1),
  priceDate: z.string().regex(ISO_DATE_PATTERN, 'Expected an ISO date string (YYYY-MM-DD)'),
  closePrice: z.coerce.number().nonnegative(),
  currency: CurrencySchema,
  provider: PriceProviderSchema,
});

export type TrackedTicker = z.infer<typeof TrackedTickerSchema>;
export type TrackedTickersResponse = z.infer<typeof TrackedTickersResponseSchema>;
export type StockPriceResponse = z.infer<typeof StockPriceResponseSchema>;

export async function fetchTickers(signal?: AbortSignal): Promise<TrackedTicker[]> {
  const response = await fetch('/api/tickers', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch tickers (HTTP ${response.status})`);
  }

  const payload: unknown = await response.json();
  return TrackedTickersResponseSchema.parse(payload).tickers;
}

export async function fetchPriceOnDate(
  ticker: string,
  date: string,
  signal?: AbortSignal,
): Promise<StockPriceResponse | null> {
  const response = await fetch(
    `/api/prices/${encodeURIComponent(ticker)}/on/${encodeURIComponent(date)}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    },
  );

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch price for ${ticker} on ${date} (HTTP ${response.status})`);
  }

  const payload: unknown = await response.json();
  return StockPriceResponseSchema.parse(payload);
}

export async function fetchLatestPrice(
  ticker: string,
  signal?: AbortSignal,
): Promise<StockPriceResponse | null> {
  const response = await fetch(`/api/prices/${encodeURIComponent(ticker)}/latest`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch latest price for ${ticker} (HTTP ${response.status})`);
  }

  const payload: unknown = await response.json();
  return StockPriceResponseSchema.parse(payload);
}
