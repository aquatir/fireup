import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SNAPSHOT_DRAFT_STORAGE_KEY,
  clearSnapshotDraft,
  draftTargetKey,
  loadSnapshotDraft,
  saveSnapshotDraft,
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
});
