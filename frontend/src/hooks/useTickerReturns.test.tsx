// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchLatestReturn, type LatestStockReturnResponse } from '../api/returnsApi';
import { useTickerReturns, type TickerReturnsState } from './useTickerReturns';

vi.mock('../api/returnsApi', () => ({
  fetchLatestReturn: vi.fn(),
}));

const vooReturn: LatestStockReturnResponse = {
  ticker: 'VOO',
  priceDate: '2026-12-11',
  returnFullTime: 0.1,
  return30y: 0.09,
  return10y: 0.08,
};

function Harness({ tickers }: { tickers: string[] }) {
  latest = useTickerReturns(tickers);
  return null;
}

let container: HTMLDivElement;
let root: Root | null = null;
let latest: TickerReturnsState | null = null;

async function flushPromises() {
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
}

describe('useTickerReturns', () => {
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    latest = null;
    vi.mocked(fetchLatestReturn).mockReset();
  });

  afterEach(async () => {
    await act(async () => {
      root?.unmount();
    });
    root = null;
    container.remove();
    vi.clearAllMocks();
  });

  it('normalizes, dedupes, and caches successful ticker returns', async () => {
    vi.mocked(fetchLatestReturn).mockResolvedValue(vooReturn);

    await act(async () => {
      root?.render(<Harness tickers={['voo', 'VOO', ' voo ']} />);
    });
    await flushPromises();

    expect(fetchLatestReturn).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetchLatestReturn).mock.calls[0]?.[0]).toBe('VOO');
    expect(latest?.returnsByTicker.VOO).toEqual(vooReturn);
    expect(latest?.errorsByTicker).toEqual({});
  });

  it('caches a 404 null response without recording an error', async () => {
    vi.mocked(fetchLatestReturn).mockResolvedValue(null);

    await act(async () => {
      root?.render(<Harness tickers={['UNKNOWN']} />);
    });
    await flushPromises();

    expect(Object.prototype.hasOwnProperty.call(latest?.returnsByTicker, 'UNKNOWN')).toBe(true);
    expect(latest?.returnsByTicker.UNKNOWN).toBeNull();
    expect(latest?.errorsByTicker).toEqual({});
  });

  it('records request errors without poisoning the cache and retries after resetErrors', async () => {
    vi.mocked(fetchLatestReturn)
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(vooReturn);

    await act(async () => {
      root?.render(<Harness tickers={['VOO']} />);
    });
    await flushPromises();

    expect(latest?.errorsByTicker.VOO).toBe('network down');
    expect(Object.prototype.hasOwnProperty.call(latest?.returnsByTicker, 'VOO')).toBe(false);
    expect(fetchLatestReturn).toHaveBeenCalledTimes(1);

    await act(async () => {
      latest?.resetErrors();
    });
    await flushPromises();

    expect(fetchLatestReturn).toHaveBeenCalledTimes(2);
    expect(latest?.returnsByTicker.VOO).toEqual(vooReturn);
    expect(latest?.errorsByTicker).toEqual({});
  });

  it('aborts in-flight requests on unmount without mutating state', async () => {
    let resolveRequest: (value: LatestStockReturnResponse | null) => void = () => {};
    vi.mocked(fetchLatestReturn).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );

    await act(async () => {
      root?.render(<Harness tickers={['VOO']} />);
    });
    const signal = vi.mocked(fetchLatestReturn).mock.calls[0]?.[1];

    await act(async () => {
      root?.unmount();
    });
    root = null;

    expect(signal?.aborted).toBe(true);
    expect(latest?.returnsByTicker).toEqual({});
    resolveRequest(vooReturn);
  });
});
