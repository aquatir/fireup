// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPriceOnDate, fetchTickers } from '../api/pricesApi';
import type { HoldingRow } from '../domain/snapshotDraft';
import { useSnapshotPrices, type SnapshotPricesState } from './useSnapshotPrices';

vi.mock('../api/pricesApi', () => ({
  fetchTickers: vi.fn(),
  fetchPriceOnDate: vi.fn(),
}));

const date = '2026-12-18';
const holdings: HoldingRow[] = [{ id: 'h1', ticker: 'VOO', shares: 10 }];

function Harness({ opened }: { opened: boolean }) {
  latest = useSnapshotPrices(opened, date, holdings);
  return null;
}

let container: HTMLDivElement;
let root: Root;
let latest: SnapshotPricesState | null = null;

describe('useSnapshotPrices', () => {
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    latest = null;
    vi.mocked(fetchTickers).mockResolvedValue([]);
    vi.mocked(fetchPriceOnDate).mockReset();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.clearAllMocks();
  });

  it('fetches each holding price once when the modal opens', async () => {
    const price = {
      ticker: 'VOO',
      priceDate: '2026-12-17',
      closePrice: 500,
      currency: 'USD' as const,
      provider: 'yahoo' as const,
    };
    vi.mocked(fetchPriceOnDate).mockResolvedValue(price);

    await act(async () => {
      root.render(<Harness opened />);
    });
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchPriceOnDate).toHaveBeenCalledTimes(1);
    expect(latest?.priceCache['VOO:2026-12-18']).toEqual(price);
  });

  it('retries price fetches after resetErrors clears a previous failure', async () => {
    const price = {
      ticker: 'VOO',
      priceDate: '2026-12-17',
      closePrice: 500,
      currency: 'USD' as const,
      provider: 'yahoo' as const,
    };
    vi.mocked(fetchPriceOnDate)
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(price);

    await act(async () => {
      root.render(<Harness opened />);
    });
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(latest?.priceErrors['VOO:2026-12-18']).toBe('network down');
    expect(latest?.priceCache['VOO:2026-12-18']).toBeUndefined();
    expect(fetchPriceOnDate).toHaveBeenCalledTimes(1);

    await act(async () => {
      latest?.resetErrors();
    });
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchPriceOnDate).toHaveBeenCalledTimes(2);
    expect(latest?.priceCache['VOO:2026-12-18']).toEqual(price);
    expect(latest?.priceErrors).toEqual({});
  });
});
