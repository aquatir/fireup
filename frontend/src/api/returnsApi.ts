import { z } from 'zod';
import { ISO_DATE_PATTERN } from './userDocumentSchema';

const nullableReturn = z
  .union([z.number(), z.string().trim().min(1)])
  .transform((value) => Number(value))
  .refine(Number.isFinite, 'Expected a finite number')
  .nullish();

export const LatestStockReturnResponseSchema = z
  .object({
    ticker: z.string().min(1),
    priceDate: z.string().regex(ISO_DATE_PATTERN, 'Expected an ISO date string (YYYY-MM-DD)'),
    returnFullTime: nullableReturn,
    return30y: nullableReturn,
    return10y: nullableReturn,
  })
  .transform((value) => ({
    ticker: value.ticker,
    priceDate: value.priceDate,
    returnFullTime: value.returnFullTime ?? null,
    return30y: value.return30y ?? null,
    return10y: value.return10y ?? null,
  }));

export type LatestStockReturnResponse = z.infer<typeof LatestStockReturnResponseSchema>;

export async function fetchLatestReturn(
  ticker: string,
  signal?: AbortSignal,
): Promise<LatestStockReturnResponse | null> {
  const response = await fetch(`/api/returns/${encodeURIComponent(ticker)}/latest`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch latest return for ${ticker} (HTTP ${response.status})`);
  }

  const payload: unknown = await response.json();
  return LatestStockReturnResponseSchema.parse(payload);
}
