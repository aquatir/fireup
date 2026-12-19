import { afterEach, describe, expect, it, vi } from 'vitest';
import { LatestStockReturnResponseSchema, fetchLatestReturn } from './returnsApi';

describe('returnsApi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('calls GET /api/returns/{ticker}/latest and parses numeric, string, and null returns', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ticker: 'VOO',
        priceDate: '2026-12-11',
        returnFullTime: '0.101',
        return30y: null,
        return10y: 0.085,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchLatestReturn('VOO');

    expect(fetchMock).toHaveBeenCalledWith('/api/returns/VOO/latest', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: undefined,
    });
    expect(result).toEqual({
      ticker: 'VOO',
      priceDate: '2026-12-11',
      returnFullTime: 0.101,
      return30y: null,
      return10y: 0.085,
    });
  });

  it('treats omitted nullable return fields as null', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          ticker: 'VOO',
          priceDate: '2026-12-18',
          returnFullTime: '0.123153',
          return10y: '0.124224',
        }),
      }),
    );

    await expect(fetchLatestReturn('VOO')).resolves.toEqual({
      ticker: 'VOO',
      priceDate: '2026-12-18',
      returnFullTime: 0.123153,
      return30y: null,
      return10y: 0.124224,
    });
  });

  it('parses historical returns above 100 percent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          ticker: 'NVDA',
          priceDate: '2026-12-11',
          returnFullTime: '1.5',
          return30y: null,
          return10y: 1.25,
        }),
      }),
    );

    await expect(fetchLatestReturn('NVDA')).resolves.toEqual({
      ticker: 'NVDA',
      priceDate: '2026-12-11',
      returnFullTime: 1.5,
      return30y: null,
      return10y: 1.25,
    });
  });

  it('rejects empty or whitespace-only return strings instead of coercing to 0', () => {
    const base = {
      ticker: 'VOO',
      priceDate: '2026-12-11',
      returnFullTime: 0.1,
      return30y: 0.09,
    };

    expect(
      LatestStockReturnResponseSchema.safeParse({ ...base, return10y: '' }).success,
    ).toBe(false);
    expect(
      LatestStockReturnResponseSchema.safeParse({ ...base, return10y: '   ' }).success,
    ).toBe(false);
  });

  it('returns null when no returns exist for a ticker', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }),
    );

    await expect(fetchLatestReturn('UNKNOWN')).resolves.toBeNull();
  });

  it('throws when the returns endpoint responds with a server error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      }),
    );

    await expect(fetchLatestReturn('VOO')).rejects.toThrow(
      'Failed to fetch latest return for VOO (HTTP 500)',
    );
  });
});
