import { create } from 'zustand';
import {
  UserDocumentSchema,
  type PortfolioSnapshot,
  type ProjectionSettings,
  type UserDocument,
} from '../api/userDocumentSchema';

export const PORTFOLIO_STORAGE_KEY = 'fireup.userDocument.v1';

export function createEmptyDocument(): UserDocument {
  return {
    schemaVersion: 1,
    currency: 'USD',
    assumptions: {
      brokerageAnnualReturn: '0.07',
      fixedDepositAnnualReturn: '0.0475',
      cashAnnualReturn: '0.01',
    },
    snapshots: [],
  };
}

export function loadDocumentFromStorage(): UserDocument {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PORTFOLIO_STORAGE_KEY);
      if (raw) {
        const parsed = UserDocumentSchema.safeParse(JSON.parse(raw));
        if (parsed.success) {
          return parsed.data;
        }
      }
    }
  } catch {
    // Ignore unreadable/corrupt storage and fall back to an empty document.
  }
  return createEmptyDocument();
}

export function saveDocumentToStorage(document: UserDocument): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PORTFOLIO_STORAGE_KEY, JSON.stringify(document));
    }
  } catch {
    // Storage may be unavailable (quota, private mode); keep in-memory state.
  }
}

function sortSnapshots(snapshots: PortfolioSnapshot[]): PortfolioSnapshot[] {
  return [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
}

function areProjectionSettingsEqual(
  left: ProjectionSettings | null | undefined,
  right: ProjectionSettings,
): boolean {
  if (!left) {
    return false;
  }
  if (
    left.monthlyContribution !== right.monthlyContribution ||
    left.fiTarget !== right.fiTarget
  ) {
    return false;
  }
  const leftKeys = Object.keys(left.allocations);
  const rightKeys = Object.keys(right.allocations);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }
  if (!leftKeys.every((key) => left.allocations[key] === right.allocations[key])) {
    return false;
  }
  const leftReturns = left.expectedReturns ?? {};
  const rightReturns = right.expectedReturns ?? {};
  const leftReturnKeys = Object.keys(leftReturns);
  const rightReturnKeys = Object.keys(rightReturns);
  if (leftReturnKeys.length !== rightReturnKeys.length) {
    return false;
  }
  return leftReturnKeys.every((key) => {
    const a = leftReturns[key];
    const b = rightReturns[key];
    return a?.mode === b?.mode && (a?.annualRate ?? null) === (b?.annualRate ?? null);
  });
}

export interface PortfolioState {
  document: UserDocument;
  upsertSnapshot: (snapshot: PortfolioSnapshot, previousDate?: string | null) => void;
  deleteSnapshot: (date: string) => void;
  updateProjectionSettings: (settings: ProjectionSettings) => void;
}

export const usePortfolioStore = create<PortfolioState>((set) => ({
  document: loadDocumentFromStorage(),
  upsertSnapshot: (snapshot, previousDate) =>
    set((state) => {
      const nextSnapshots = sortSnapshots([
        ...state.document.snapshots.filter(
          (existing) =>
            existing.date !== snapshot.date &&
            (!previousDate || existing.date !== previousDate),
        ),
        snapshot,
      ]);
      const nextDocument: UserDocument = { ...state.document, snapshots: nextSnapshots };
      saveDocumentToStorage(nextDocument);
      return { document: nextDocument };
    }),
  deleteSnapshot: (date) =>
    set((state) => {
      const nextSnapshots = state.document.snapshots.filter((snapshot) => snapshot.date !== date);
      if (nextSnapshots.length === state.document.snapshots.length) {
        return state;
      }
      const nextDocument: UserDocument = { ...state.document, snapshots: nextSnapshots };
      saveDocumentToStorage(nextDocument);
      return { document: nextDocument };
    }),
  updateProjectionSettings: (settings) =>
    set((state) => {
      if (areProjectionSettingsEqual(state.document.projectionSettings, settings)) {
        return state;
      }
      const nextDocument: UserDocument = { ...state.document, projectionSettings: settings };
      saveDocumentToStorage(nextDocument);
      return { document: nextDocument };
    }),
}));
