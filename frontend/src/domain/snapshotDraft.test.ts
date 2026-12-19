import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StockPriceResponse } from '../api/pricesApi';
import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import {
  SNAPSHOT_DRAFT_STORAGE_KEY,
  clearSnapshotDraft,
  draftTargetKey,
  draftToSnapshot,
  loadSnapshotDraft,
  numericValue,
  percentToRateString,
  saveSnapshotDraft,
  snapshotToDraft,
  valuateHoldings,
  type HoldingRow,
  type SnapshotDraft,
} from './snapshotDraft';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
}

const draft: SnapshotDraft = {
  targetKey: 'new',
  date: '2026-12-18',
  brokerageName: 'Brokerage',
  holdings: [{ id: 'h1', ticker: 'VOO', shares: 10 }],
  fixedDeposits: [{ id: 'f1', name: 'CD', principal: 1000, annualRatePercent: 4.5 }],
  cashAccounts: [{ id: 'c1', name: 'Cash', balance: 500, annualRatePercent: 1 }],
  customAccounts: [{ id: 'x1', name: 'PE', balance: 2000, annualRatePercent: 9 }],
};

describe('snapshotDraft', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('derives distinct target keys for new vs edited snapshots', () => {
    expect(draftTargetKey(null)).toBe('new');
    expect(draftTargetKey(undefined)).toBe('new');
    expect(draftTargetKey('2026-12-15')).toBe('edit:2026-12-15');
  });

  it('round-trips a draft for the matching target key only', () => {
    saveSnapshotDraft(draft);

    expect(loadSnapshotDraft('new')).toEqual(draft);
    expect(loadSnapshotDraft('edit:2026-12-15')).toBeNull();
  });

  it('returns null for corrupt or malformed drafts instead of crashing', () => {
    localStorage.setItem(SNAPSHOT_DRAFT_STORAGE_KEY, '{not-json');
    expect(loadSnapshotDraft('new')).toBeNull();

    localStorage.setItem(SNAPSHOT_DRAFT_STORAGE_KEY, JSON.stringify({ targetKey: 'new' }));
    expect(loadSnapshotDraft('new')).toBeNull();
  });

  it('clears the stored draft', () => {
    saveSnapshotDraft(draft);
    clearSnapshotDraft();

    expect(localStorage.getItem(SNAPSHOT_DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('round-trips a snapshot with a balance-only brokerage account', () => {
    const snapshot: PortfolioSnapshot = {
      date: '2026-12-18',
      accounts: [
        {
          type: 'Brokerage',
          name: 'Vanguard Brokerage',
          balance: '50000.00',
          holdings: [],
        },
      ],
    };
    let nextId = 0;
    const createId = () => `row-${++nextId}`;

    const draftData = snapshotToDraft(snapshot, createId);
    expect(draftData.holdings).toEqual([]);
    expect(draftData.preservedBrokerageBalance).toBe('50000.00');

    const roundTripped = draftToSnapshot(draftData, 0);
    expect(roundTripped).toEqual(snapshot);
  });

  it('round-trips a snapshot through draft data while preserving maturityDate', () => {
    const snapshot: PortfolioSnapshot = {
      date: '2026-12-18',
      accounts: [
        {
          type: 'Brokerage',
          name: 'Vanguard Brokerage',
          balance: '12000.00',
          holdings: [{ ticker: 'VOO', shares: '10.5' }],
        },
        {
          type: 'FixedDeposit',
          name: '12-Month CD',
          principal: '5000.00',
          annualRate: '0.0475',
          maturityDate: '2027-12-18',
        },
        {
          type: 'Cash',
          name: 'Emergency Reserve',
          balance: '2500.00',
          annualRate: '0.01',
        },
        {
          type: 'Custom',
          name: 'Private Equity',
          balance: '3000.00',
          annualRate: '0.09',
        },
      ],
    };
    let nextId = 0;
    const createId = () => `row-${++nextId}`;

    const draftData = snapshotToDraft(snapshot, createId);
    expect(draftData.fixedDeposits[0]?.maturityDate).toBe('2027-12-18');

    const roundTripped = draftToSnapshot(draftData, 12000);

    expect(roundTripped).toEqual(snapshot);
  });

  it('converts percentages to decimal rate strings and clamps them', () => {
    expect(percentToRateString(7.5)).toBe('0.075');
    expect(percentToRateString(150)).toBe('1.5');
    expect(percentToRateString(1500)).toBe('15');
    expect(percentToRateString(10000)).toBe('100');
    expect(percentToRateString(15000)).toBe('100');
    expect(percentToRateString(-150)).toBe('-1');
    expect(percentToRateString(-1500)).toBe('-1');
  });

  it('parses numeric strings and ignores blank or non-numeric values', () => {
    expect(numericValue('123.45')).toBe(123.45);
    expect(numericValue('')).toBe(0);
    expect(numericValue('   ')).toBe(0);
    expect(numericValue('abc')).toBe(0);
    expect(numericValue(Number.NaN)).toBe(0);
  });

  it('preserves balance-only brokerage accounts alongside holdings accounts', () => {
    const snapshot: PortfolioSnapshot = {
      date: '2026-12-18',
      accounts: [
        {
          type: 'Brokerage',
          name: 'Vanguard Brokerage',
          balance: '12000.00',
          holdings: [{ ticker: 'VOO', shares: '10' }],
        },
        {
          type: 'Brokerage',
          name: 'Settlement Cash',
          balance: '5000.00',
          holdings: [],
        },
      ],
    };
    let nextId = 0;
    const createId = () => `row-${++nextId}`;

    const draftData = snapshotToDraft(snapshot, createId);
    expect(draftData.holdings).toHaveLength(1);
    expect(draftData.preservedBrokerageBalance).toBe('5000.00');

    const roundTripped = draftToSnapshot(draftData, 12000);
    expect(roundTripped.accounts[0]).toMatchObject({
      type: 'Brokerage',
      balance: '17000.00',
    });
  });

  it('evaluates holding rows for every pricing state', () => {
    const date = '2026-12-18';
    const holdings: HoldingRow[] = [
      { id: 'empty', ticker: null, shares: 10 },
      { id: 'error', ticker: 'VOO', shares: 10 },
      { id: 'loading', ticker: 'VTI', shares: 10 },
      { id: 'missing', ticker: 'QQQ', shares: 10 },
      { id: 'priced', ticker: 'SPY', shares: 2 },
    ];
    const price: StockPriceResponse = {
      ticker: 'SPY',
      priceDate: '2026-12-18',
      closePrice: 500,
      currency: 'USD',
      provider: 'yahoo',
    };

    const valuations = valuateHoldings(
      holdings,
      date,
      { [`QQQ:${date}`]: null, [`SPY:${date}`]: price },
      { [`VOO:${date}`]: 'boom' },
    );

    expect(valuations).toEqual([
      { key: 'empty', value: 0, state: 'empty' },
      { key: 'error', value: 0, state: 'error' },
      { key: 'loading', value: 0, state: 'loading' },
      { key: 'missing', value: 0, state: 'missing' },
      { key: 'priced', value: 1000, state: 'priced', price },
    ]);
  });
});
