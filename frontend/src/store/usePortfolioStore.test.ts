import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PortfolioSnapshot, UserDocument } from '../api/userDocumentSchema';
import {
  PORTFOLIO_STORAGE_KEY,
  createEmptyDocument,
  loadDocumentFromStorage,
  saveDocumentToStorage,
  usePortfolioStore,
} from './usePortfolioStore';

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

const storedDocument: UserDocument = {
  schemaVersion: 1,
  currency: 'USD',
  assumptions: {
    brokerageAnnualReturn: '0.07',
    fixedDepositAnnualReturn: '0.0475',
    cashAnnualReturn: '0.01',
  },
  snapshots: [
    {
      date: '2026-12-15',
      accounts: [
        {
          type: 'Brokerage',
          name: 'Vanguard Brokerage',
          balance: '84500.00',
          holdings: [{ ticker: 'VOO', shares: '120' }],
        },
      ],
    },
  ],
};

const newSnapshot: PortfolioSnapshot = {
  date: '2026-12-18',
  accounts: [
    {
      type: 'Brokerage',
      name: 'Vanguard Brokerage',
      balance: '90000.00',
      holdings: [{ ticker: 'VOO', shares: '160' }],
    },
    {
      type: 'Custom',
      name: 'Private Equity',
      balance: '12000.00',
      annualRate: '0.09',
    },
  ],
};

describe('usePortfolioStore', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    usePortfolioStore.setState({ document: createEmptyDocument() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts with an empty document when storage is empty or corrupt', () => {
    expect(loadDocumentFromStorage()).toEqual(createEmptyDocument());
    expect(loadDocumentFromStorage().snapshots).toEqual([]);

    localStorage.setItem(PORTFOLIO_STORAGE_KEY, '{not-json');
    expect(loadDocumentFromStorage()).toEqual(createEmptyDocument());

    localStorage.setItem(PORTFOLIO_STORAGE_KEY, JSON.stringify({ schemaVersion: 99 }));
    expect(loadDocumentFromStorage()).toEqual(createEmptyDocument());
  });

  it('loads a valid persisted document from localStorage', () => {
    saveDocumentToStorage(storedDocument);

    const loaded = loadDocumentFromStorage();
    expect(loaded).toEqual(storedDocument);
    expect(loaded.snapshots).toHaveLength(1);
  });

  it('inserts a new snapshot and keeps snapshots sorted by date', () => {
    usePortfolioStore.setState({ document: storedDocument });
    usePortfolioStore.getState().upsertSnapshot(newSnapshot);

    const snapshots = usePortfolioStore.getState().document.snapshots;
    expect(snapshots.map((s) => s.date)).toEqual(['2026-12-15', '2026-12-18']);

    const persisted = JSON.parse(localStorage.getItem(PORTFOLIO_STORAGE_KEY) ?? '{}');
    expect(persisted.snapshots).toHaveLength(2);
  });

  it('replaces an existing snapshot with the same date', () => {
    usePortfolioStore.setState({ document: storedDocument });
    usePortfolioStore.getState().upsertSnapshot({
      date: '2026-12-15',
      accounts: [{ type: 'Cash', name: 'Only Cash', balance: '500.00' }],
    });

    const snapshots = usePortfolioStore.getState().document.snapshots;
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]?.accounts).toEqual([
      { type: 'Cash', name: 'Only Cash', balance: '500.00' },
    ]);
  });

  it('renames an existing snapshot date without duplicating the original', () => {
    usePortfolioStore.setState({ document: storedDocument });
    const renamedSnapshot: PortfolioSnapshot = {
      date: '2026-12-20',
      accounts: [{ type: 'Cash', name: 'Renamed', balance: '750.00' }],
    };

    usePortfolioStore.getState().upsertSnapshot(renamedSnapshot, '2026-12-15');

    const snapshots = usePortfolioStore.getState().document.snapshots;
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toEqual(renamedSnapshot);
    expect(JSON.parse(localStorage.getItem(PORTFOLIO_STORAGE_KEY) ?? '{}').snapshots).toEqual([
      renamedSnapshot,
    ]);
  });

  it('persists projection settings and reloads them from storage', () => {
    usePortfolioStore.setState({ document: storedDocument });
    const settings = {
      monthlyContribution: '2500.00',
      fiTarget: '1500000.00',
      allocations: {
        'brokerage:VOO': 70,
        fixedDeposit: 20,
        cash: 10,
      },
      expectedReturns: {
        'brokerage:VOO': { mode: '30y' as const },
        'fixedDeposit': { mode: 'custom' as const, annualRate: '0.05' },
      },
    };

    usePortfolioStore.getState().updateProjectionSettings(settings);

    expect(usePortfolioStore.getState().document.projectionSettings).toEqual(settings);
    expect(loadDocumentFromStorage().projectionSettings).toEqual(settings);
  });

  it('detects expected return changes when comparing projection settings', () => {
    usePortfolioStore.setState({ document: storedDocument });
    const base = {
      monthlyContribution: '1000.00',
      fiTarget: '1000000.00',
      allocations: { cash: 100 },
    };
    usePortfolioStore.getState().updateProjectionSettings({
      ...base,
      expectedReturns: { cash: { mode: 'custom', annualRate: '0.02' } },
    });
    const documentAfterFirstUpdate = usePortfolioStore.getState().document;

    usePortfolioStore.getState().updateProjectionSettings({
      ...base,
      expectedReturns: { cash: { mode: 'custom', annualRate: '0.03' } },
    });

    expect(usePortfolioStore.getState().document).not.toBe(documentAfterFirstUpdate);
    expect(usePortfolioStore.getState().document.projectionSettings?.expectedReturns).toEqual({
      cash: { mode: 'custom', annualRate: '0.03' },
    });
  });

  it('does not rewrite state or storage when projection settings are unchanged', () => {
    usePortfolioStore.setState({ document: storedDocument });
    const settings = {
      monthlyContribution: '2500.00',
      fiTarget: '1500000.00',
      allocations: { cash: 100 },
      expectedReturns: {},
    };
    usePortfolioStore.getState().updateProjectionSettings(settings);
    const documentAfterFirstUpdate = usePortfolioStore.getState().document;
    const setItemSpy = vi.spyOn(localStorage, 'setItem');

    usePortfolioStore.getState().updateProjectionSettings({
      monthlyContribution: '2500.00',
      fiTarget: '1500000.00',
      allocations: { cash: 100 },
      expectedReturns: {},
    });

    expect(usePortfolioStore.getState().document).toBe(documentAfterFirstUpdate);
    expect(setItemSpy).not.toHaveBeenCalled();
  });

  it('deletes snapshots, including the last remaining one', () => {
    usePortfolioStore.setState({ document: storedDocument });
    usePortfolioStore.getState().deleteSnapshot('2026-12-15');

    expect(usePortfolioStore.getState().document.snapshots).toEqual([]);
    expect(JSON.parse(localStorage.getItem(PORTFOLIO_STORAGE_KEY) ?? '{}').snapshots).toEqual(
      [],
    );
  });
});
