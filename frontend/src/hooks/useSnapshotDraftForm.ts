import { useEffect, useMemo, useState } from 'react';
import { isValidIsoDate, type PortfolioSnapshot } from '../api/userDocumentSchema';
import {
  clearSnapshotDraft,
  draftTargetKey,
  draftToSnapshot,
  loadSnapshotDraft,
  numericValue,
  saveSnapshotDraft,
  snapshotToDraft,
  valuateHoldings,
  type CashRow,
  type CustomRow,
  type FixedDepositRow,
  type HoldingRow,
  type HoldingValuation,
} from '../domain/snapshotDraft';
import { localTodayIsoDate } from '../utils/format';
import { useSnapshotPrices } from './useSnapshotPrices';

export interface UseSnapshotDraftFormParams {
  opened: boolean;
  onClose: () => void;
  initialSnapshot?: PortfolioSnapshot | null;
  onSave: (snapshot: PortfolioSnapshot) => void;
}

export interface SnapshotDraftFormState {
  date: string;
  setDate: (value: string) => void;
  brokerageName: string;
  setBrokerageName: (value: string) => void;
  holdings: HoldingRow[];
  fixedDeposits: FixedDepositRow[];
  cashAccounts: CashRow[];
  customAccounts: CustomRow[];
  tickerOptions: Array<{ value: string; label: string }>;
  tickerLoadError: string | null;
  valuationById: Map<string, HoldingValuation>;
  priceErrors: Record<string, string>;
  brokerageBalance: number;
  hasHoldingsWithTicker: boolean;
  hasUnpricedHolding: boolean;
  saveError: string | null;
  restoredDraft: boolean;
  updateHolding: (id: string, patch: Partial<HoldingRow>) => void;
  removeHolding: (id: string) => void;
  addHolding: () => void;
  updateFixedDeposit: (id: string, patch: Partial<FixedDepositRow>) => void;
  removeFixedDeposit: (id: string) => void;
  addFixedDeposit: () => void;
  updateCashAccount: (id: string, patch: Partial<CashRow>) => void;
  removeCashAccount: (id: string) => void;
  addCashAccount: () => void;
  updateCustomAccount: (id: string, patch: Partial<CustomRow>) => void;
  removeCustomAccount: (id: string) => void;
  addCustomAccount: () => void;
  handleSave: () => void;
}

let rowIdCounter = 0;

function createRowId(): string {
  rowIdCounter += 1;
  return `row-${Date.now().toString(36)}-${rowIdCounter}-${Math.random().toString(36).slice(2, 8)}`;
}

function updateRows<T extends { id: string }>(rows: T[], id: string, patch: Partial<T>): T[] {
  return rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
}

export function useSnapshotDraftForm({
  opened,
  onClose,
  initialSnapshot,
  onSave,
}: UseSnapshotDraftFormParams): SnapshotDraftFormState {
  const [date, setDate] = useState(localTodayIsoDate());
  const [brokerageName, setBrokerageName] = useState('Brokerage');
  const [holdings, setHoldings] = useState<HoldingRow[]>([]);
  const [preservedBrokerageBalance, setPreservedBrokerageBalance] = useState<string | undefined>(
    undefined,
  );
  const [fixedDeposits, setFixedDeposits] = useState<FixedDepositRow[]>([]);
  const [cashAccounts, setCashAccounts] = useState<CashRow[]>([]);
  const [customAccounts, setCustomAccounts] = useState<CustomRow[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hydratedTargetKey, setHydratedTargetKey] = useState<string | null>(null);
  const [restoredDraft, setRestoredDraft] = useState(false);

  const { tickers, tickerLoadError, priceCache, priceErrors } = useSnapshotPrices(
    opened,
    date,
    holdings,
  );

  const targetKey = draftTargetKey(initialSnapshot?.date ?? null);

  // Reset the form whenever the modal opens, restoring an auto-saved draft if one matches.
  useEffect(() => {
    if (!opened) {
      setHydratedTargetKey(null);
      return;
    }
    setSaveError(null);

    const key = draftTargetKey(initialSnapshot?.date ?? null);
    const draft = loadSnapshotDraft(key);
    if (draft) {
      setDate(draft.date);
      setBrokerageName(draft.brokerageName);
      setHoldings(draft.holdings);
      setPreservedBrokerageBalance(draft.preservedBrokerageBalance);
      setFixedDeposits(draft.fixedDeposits);
      setCashAccounts(draft.cashAccounts);
      setCustomAccounts(draft.customAccounts);
      setRestoredDraft(true);
      setHydratedTargetKey(key);
      return;
    }
    setRestoredDraft(false);

    if (!initialSnapshot) {
      setDate(localTodayIsoDate());
      setBrokerageName('Brokerage');
      setHoldings([]);
      setPreservedBrokerageBalance(undefined);
      setFixedDeposits([]);
      setCashAccounts([]);
      setCustomAccounts([]);
      setHydratedTargetKey(key);
      return;
    }

    const draftData = snapshotToDraft(initialSnapshot, createRowId);
    setDate(draftData.date);
    setBrokerageName(draftData.brokerageName);
    setHoldings(draftData.holdings);
    setPreservedBrokerageBalance(draftData.preservedBrokerageBalance);
    setFixedDeposits(draftData.fixedDeposits);
    setCashAccounts(draftData.cashAccounts);
    setCustomAccounts(draftData.customAccounts);
    setHydratedTargetKey(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, initialSnapshot]);

  // Auto-save the in-progress form to localStorage so a crash or reload does not lose input.
  useEffect(() => {
    if (!opened || hydratedTargetKey === null || hydratedTargetKey !== targetKey) {
      return;
    }
    saveSnapshotDraft({
      targetKey,
      date,
      brokerageName,
      holdings,
      ...(preservedBrokerageBalance !== undefined ? { preservedBrokerageBalance } : {}),
      fixedDeposits,
      cashAccounts,
      customAccounts,
    });
  }, [
    opened,
    hydratedTargetKey,
    targetKey,
    date,
    brokerageName,
    holdings,
    preservedBrokerageBalance,
    fixedDeposits,
    cashAccounts,
    customAccounts,
  ]);

  const tickerOptions = useMemo(() => {
    const values = new Set(tickers.map((ticker) => ticker.ticker));
    for (const holding of holdings) {
      if (holding.ticker) {
        values.add(holding.ticker);
      }
    }
    return Array.from(values)
      .sort()
      .map((ticker) => ({ value: ticker, label: ticker }));
  }, [tickers, holdings]);

  const holdingValuations = useMemo(
    () => valuateHoldings(holdings, date, priceCache, priceErrors),
    [holdings, date, priceCache, priceErrors],
  );

  const brokerageBalance = holdingValuations.reduce((sum, item) => sum + item.value, 0);
  const valuationById = useMemo(
    () => new Map(holdingValuations.map((item) => [item.key, item])),
    [holdingValuations],
  );

  const holdingsWithTicker = holdings.filter((holding) => holding.ticker);
  const hasUnpricedHolding = holdingsWithTicker.some((holding) => {
    if (numericValue(holding.shares) <= 0) {
      return false;
    }
    const valuation = valuationById.get(holding.id);
    return !valuation || valuation.state !== 'priced';
  });

  const updateHolding = (id: string, patch: Partial<HoldingRow>) => {
    setHoldings((prev) => updateRows(prev, id, patch));
  };

  const handleSave = () => {
    setSaveError(null);
    if (!isValidIsoDate(date)) {
      setSaveError('Select a valid snapshot date.');
      return;
    }
    if (hasUnpricedHolding) {
      setSaveError('Some holdings do not have a price for this date yet.');
      return;
    }

    try {
      const snapshot = draftToSnapshot(
        {
          date,
          brokerageName,
          holdings,
          ...(preservedBrokerageBalance !== undefined ? { preservedBrokerageBalance } : {}),
          fixedDeposits,
          cashAccounts,
          customAccounts,
        },
        brokerageBalance,
      );
      clearSnapshotDraft();
      onSave(snapshot);
      onClose();
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Invalid snapshot data');
    }
  };

  return {
    date,
    setDate,
    brokerageName,
    setBrokerageName,
    holdings,
    fixedDeposits,
    cashAccounts,
    customAccounts,
    tickerOptions,
    tickerLoadError,
    valuationById,
    priceErrors,
    brokerageBalance,
    hasHoldingsWithTicker: holdingsWithTicker.length > 0,
    hasUnpricedHolding,
    saveError,
    restoredDraft,
    updateHolding,
    removeHolding: (id) => setHoldings((prev) => prev.filter((row) => row.id !== id)),
    addHolding: () => setHoldings((prev) => [...prev, { id: createRowId(), ticker: null, shares: 0 }]),
    updateFixedDeposit: (id, patch) =>
      setFixedDeposits((prev) => updateRows(prev, id, patch)),
    removeFixedDeposit: (id) =>
      setFixedDeposits((prev) => prev.filter((item) => item.id !== id)),
    addFixedDeposit: () =>
      setFixedDeposits((prev) => [
        ...prev,
        {
          id: createRowId(),
          name: '',
          principal: 0,
          annualRatePercent: 4.75,
        },
      ]),
    updateCashAccount: (id, patch) =>
      setCashAccounts((prev) => updateRows(prev, id, patch)),
    removeCashAccount: (id) => setCashAccounts((prev) => prev.filter((item) => item.id !== id)),
    addCashAccount: () =>
      setCashAccounts((prev) => [
        ...prev,
        {
          id: createRowId(),
          name: '',
          balance: 0,
          annualRatePercent: 1,
        },
      ]),
    updateCustomAccount: (id, patch) =>
      setCustomAccounts((prev) => updateRows(prev, id, patch)),
    removeCustomAccount: (id) =>
      setCustomAccounts((prev) => prev.filter((item) => item.id !== id)),
    addCustomAccount: () =>
      setCustomAccounts((prev) => [
        ...prev,
        {
          id: createRowId(),
          name: '',
          balance: 0,
          annualRatePercent: 7,
        },
      ]),
    handleSave,
  };
}
