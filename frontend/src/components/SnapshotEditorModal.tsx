import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Divider,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { ISO_DATE_PATTERN, type PortfolioSnapshot } from '../api/userDocumentSchema';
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
} from '../domain/snapshotDraft';
import { useSnapshotPrices } from '../hooks/useSnapshotPrices';
import { AccountRowsSection } from './AccountRowsSection';
import { BrokerageHoldingsSection } from './BrokerageHoldingsSection';

interface SnapshotEditorModalProps {
  opened: boolean;
  onClose: () => void;
  initialSnapshot?: PortfolioSnapshot | null;
  onSave: (snapshot: PortfolioSnapshot) => void;
}

let rowIdCounter = 0;

function createRowId(): string {
  rowIdCounter += 1;
  return `row-${Date.now().toString(36)}-${rowIdCounter}-${Math.random().toString(36).slice(2, 8)}`;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function updateRows<T extends { id: string }>(rows: T[], id: string, patch: Partial<T>): T[] {
  return rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
}



export function SnapshotEditorModal({
  opened,
  onClose,
  initialSnapshot,
  onSave,
}: SnapshotEditorModalProps) {
  const [date, setDate] = useState(todayIsoDate());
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

  const { tickers, tickerLoadError, priceCache, priceErrors, resetErrors } = useSnapshotPrices(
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
    resetErrors();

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
      setDate(todayIsoDate());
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
  const valuationById = new Map(holdingValuations.map((item) => [item.key, item]));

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
    if (!ISO_DATE_PATTERN.test(date)) {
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

  return (
    <Modal opened={opened} onClose={onClose} title="Edit Portfolio Snapshot" size="xl">
      <Stack gap="lg">
        {restoredDraft && (
          <Alert color="blue" variant="light" title="Draft restored">
            Restored your unsaved draft for this snapshot from local storage.
          </Alert>
        )}
        {tickerLoadError && (
          <Alert color="yellow" variant="light" title="Ticker list unavailable">
            {tickerLoadError}
          </Alert>
        )}
        {saveError && (
          <Alert color="red" variant="light" title="Cannot save snapshot">
            {saveError}
          </Alert>
        )}

        <TextInput
          label="Snapshot date"
          type="date"
          value={date}
          onChange={(event) => {
            const nextDate = event.currentTarget.value;
            setDate(nextDate);
          }}
          w={200}
        />

        <BrokerageHoldingsSection
          brokerageName={brokerageName}
          onBrokerageNameChange={setBrokerageName}
          holdings={holdings}
          tickerOptions={tickerOptions}
          valuationById={valuationById}
          priceErrors={priceErrors}
          date={date}
          brokerageBalance={brokerageBalance}
          hasHoldingsWithTicker={holdingsWithTicker.length > 0}
          onUpdateHolding={updateHolding}
          onRemoveHolding={(id) =>
            setHoldings((prev) => prev.filter((row) => row.id !== id))
          }
          onAddHolding={() =>
            setHoldings((prev) => [...prev, { id: createRowId(), ticker: null, shares: 0 }])
          }
        />

        <Divider />

        <AccountRowsSection
          title="Fixed Deposits"
          amountLabel="Principal"
          rateLabel="Annual yield"
          namePlaceholder="e.g. 12-Month Treasury CD"
          addLabel="+ Add Fixed Deposit"
          rows={fixedDeposits}
          getAmount={(row) => row.principal}
          onNameChange={(row, nextName) =>
            setFixedDeposits((prev) => updateRows(prev, row.id, { name: nextName }))
          }
          onAmountChange={(row, value) =>
            setFixedDeposits((prev) => updateRows(prev, row.id, { principal: value }))
          }
          onRateChange={(row, value) =>
            setFixedDeposits((prev) =>
              updateRows(prev, row.id, { annualRatePercent: value }),
            )
          }
          onRemove={(id) => setFixedDeposits((prev) => prev.filter((item) => item.id !== id))}
          onAdd={() =>
            setFixedDeposits((prev) => [
              ...prev,
              {
                id: createRowId(),
                name: '',
                principal: 0,
                annualRatePercent: 4.75,
              },
            ])
          }
        />

        <Divider />

        <AccountRowsSection
          title="Cash"
          amountLabel="Balance"
          rateLabel="Annual yield"
          namePlaceholder="e.g. Emergency Reserve"
          addLabel="+ Add Cash"
          rows={cashAccounts}
          getAmount={(row) => row.balance}
          onNameChange={(row, nextName) =>
            setCashAccounts((prev) => updateRows(prev, row.id, { name: nextName }))
          }
          onAmountChange={(row, value) =>
            setCashAccounts((prev) => updateRows(prev, row.id, { balance: value }))
          }
          onRateChange={(row, value) =>
            setCashAccounts((prev) => updateRows(prev, row.id, { annualRatePercent: value }))
          }
          onRemove={(id) => setCashAccounts((prev) => prev.filter((item) => item.id !== id))}
          onAdd={() =>
            setCashAccounts((prev) => [
              ...prev,
              {
                id: createRowId(),
                name: '',
                balance: 0,
                annualRatePercent: 1,
              },
            ])
          }
        />

        <Divider />

        <AccountRowsSection
          title="Custom Instruments"
          amountLabel="Current value"
          rateLabel="Annual growth"
          namePlaceholder="e.g. Private Equity"
          addLabel="+ Add Custom Instrument"
          rows={customAccounts}
          getAmount={(row) => row.balance}
          onNameChange={(row, nextName) =>
            setCustomAccounts((prev) => updateRows(prev, row.id, { name: nextName }))
          }
          onAmountChange={(row, value) =>
            setCustomAccounts((prev) => updateRows(prev, row.id, { balance: value }))
          }
          onRateChange={(row, value) =>
            setCustomAccounts((prev) => updateRows(prev, row.id, { annualRatePercent: value }))
          }
          onRemove={(id) => setCustomAccounts((prev) => prev.filter((item) => item.id !== id))}
          onAdd={() =>
            setCustomAccounts((prev) => [
              ...prev,
              {
                id: createRowId(),
                name: '',
                balance: 0,
                annualRatePercent: 7,
              },
            ])
          }
        />

        <Text size="xs" c="dimmed">
          Your in-progress edits are auto-saved as a local draft until the snapshot is saved.
        </Text>

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={hasUnpricedHolding}>
            Save Snapshot
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
