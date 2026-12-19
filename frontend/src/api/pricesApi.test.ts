import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPriceOnDate, fetchTickers, StockPriceResponseSchema } from './pricesApi';

describe('pricesApi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('calls GET /api/tickers and parses the ticker list', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        tickers: [
          { ticker: 'VOO', currency: 'USD' },
          { ticker: 'VTI', currency: 'USD' },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const tickers = await fetchTickers();

    expect(fetchMock).toHaveBeenCalledWith('/api/tickers', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: undefined,
    });
    expect(tickers).toEqual([
      { ticker: 'VOO', currency: 'USD' },
      { ticker: 'VTI', currency: 'USD' },
    ]);
  });

  it('calls GET /api/prices/{ticker}/on/{date} and parses the price', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ticker: 'VOO',
        priceDate: '2026-12-11',
        closePrice: 540.25,
        currency: 'USD',
        provider: 'yahoo',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const price = await fetchPriceOnDate('VOO', '2026-12-14');

    expect(fetchMock).toHaveBeenCalledWith('/api/prices/VOO/on/2026-12-14', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: undefined,
    });
    expect(price).toEqual({
      ticker: 'VOO',
      priceDate: '2026-12-11',
      closePrice: 540.25,
      currency: 'USD',
      provider: 'yahoo',
    });
  });

  it('returns null when no price exists on or before the date', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }),
    );

    await expect(fetchPriceOnDate('UNKNOWN', '2026-12-14')).resolves.toBeNull();
  });

  it('rejects non-Yahoo price providers', () => {
    const result = StockPriceResponseSchema.safeParse({
      ticker: 'VOO',
      priceDate: '2026-12-11',
      closePrice: 540.25,
      currency: 'USD',
      provider: 'stooq',
    });

    expect(result.success).toBe(false);
  });

  it('throws when the price endpoint responds with a server error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      }),
    );

    await expect(fetchPriceOnDate('VOO', '2026-12-14')).rejects.toThrow(
      'Failed to fetch price for VOO on 2026-12-14 (HTTP 500)',
    );
  });
});
