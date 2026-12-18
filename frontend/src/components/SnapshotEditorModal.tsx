import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Divider,
  Group,
  Modal,
  NumberInput,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import {
  fetchPriceOnDate,
  fetchTickers,
  type StockPriceResponse,
  type TrackedTicker,
} from '../api/pricesApi';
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
import { formatMoney } from '../utils/format';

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

interface EditableAccountRow {
  id: string;
  name: string;
  annualRatePercent: number | string;
}

interface AccountRowsSectionProps<T extends EditableAccountRow> {
  title: string;
  amountLabel: string;
  rateLabel: string;
  namePlaceholder: string;
  addLabel: string;
  rows: T[];
  getAmount: (row: T) => number | string;
  onNameChange: (row: T, value: string) => void;
  onAmountChange: (row: T, value: number | string) => void;
  onRateChange: (row: T, value: number | string) => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
}

function AccountRowsSection<T extends EditableAccountRow>({
  title,
  amountLabel,
  rateLabel,
  namePlaceholder,
  addLabel,
  rows,
  getAmount,
  onNameChange,
  onAmountChange,
  onRateChange,
  onRemove,
  onAdd,
}: AccountRowsSectionProps<T>) {
  return (
    <div>
      <Title order={5} mb="xs">
        {title}
      </Title>
      <Stack gap="sm">
        {rows.map((row) => (
          <Group key={row.id} align="flex-end" gap="sm" wrap="wrap">
            <TextInput
              label="Name"
              placeholder={namePlaceholder}
              value={row.name}
              onChange={(event) => onNameChange(row, event.currentTarget.value)}
              w={220}
            />
            <NumberInput
              label={amountLabel}
              prefix="$"
              thousandSeparator=","
              min={0}
              decimalScale={2}
              value={getAmount(row)}
              onChange={(value) => onAmountChange(row, value)}
              w={170}
            />
            <NumberInput
              label={rateLabel}
              suffix="%"
              min={-100}
              max={100}
              decimalScale={2}
              value={row.annualRatePercent}
              onChange={(value) => onRateChange(row, value)}
              w={140}
            />
            <Button
              size="xs"
              color="red"
              variant="subtle"
              onClick={() => onRemove(row.id)}
            >
              Remove
            </Button>
          </Group>
        ))}
      </Stack>
      <Group mt="sm">
        <Button size="xs" variant="light" onClick={onAdd}>
          {addLabel}
        </Button>
      </Group>
    </div>
  );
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
  const [fixedDeposits, setFixedDeposits] = useState<FixedDepositRow[]>([]);
  const [cashAccounts, setCashAccounts] = useState<CashRow[]>([]);
  const [customAccounts, setCustomAccounts] = useState<CustomRow[]>([]);
  const [tickers, setTickers] = useState<TrackedTicker[]>([]);
  const [tickerLoadError, setTickerLoadError] = useState<string | null>(null);
  const [priceCache, setPriceCache] = useState<Record<string, StockPriceResponse | null>>({});
  const [priceErrors, setPriceErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hydratedTargetKey, setHydratedTargetKey] = useState<string | null>(null);
  const [restoredDraft, setRestoredDraft] = useState(false);
  const inFlightRef = useRef<Map<string, symbol>>(new Map());

  const targetKey = draftTargetKey(initialSnapshot?.date ?? null);

  // Reset the form whenever the modal opens, restoring an auto-saved draft if one matches.
  useEffect(() => {
    if (!opened) {
      setHydratedTargetKey(null);
      return;
    }
    setSaveError(null);
    setPriceErrors({});
    inFlightRef.current = new Map();

    const key = draftTargetKey(initialSnapshot?.date ?? null);
    const draft = loadSnapshotDraft(key);
    if (draft) {
      setDate(draft.date);
      setBrokerageName(draft.brokerageName);
      setHoldings(draft.holdings);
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
    fixedDeposits,
    cashAccounts,
    customAccounts,
  ]);

  // Load the tracked ticker catalog for the searchable dropdown.
  useEffect(() => {
    if (!opened) {
      return;
    }
    const controller = new AbortController();
    setTickerLoadError(null);
    fetchTickers(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setTickers(result);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setTickerLoadError(err instanceof Error ? err.message : 'Unable to load tickers');
      });
    return () => {
      controller.abort();
    };
  }, [opened]);

  // Fetch prices on or before the snapshot date for every selected ticker.
  useEffect(() => {
    if (!opened) {
      return;
    }
    const controller = new AbortController();
    const startedKeys: Array<{ key: string; token: symbol }> = [];
    const tickersInUse = Array.from(
      new Set(
        holdings
          .map((holding) => holding.ticker)
          .filter((ticker): ticker is string => Boolean(ticker)),
      ),
    );
    for (const ticker of tickersInUse) {
      const key = `${ticker}:${date}`;
      if (
        Object.prototype.hasOwnProperty.call(priceCache, key) ||
        Object.prototype.hasOwnProperty.call(priceErrors, key) ||
        inFlightRef.current.has(key)
      ) {
        continue;
      }
      const token = Symbol(key);
      inFlightRef.current.set(key, token);
      startedKeys.push({ key, token });
      fetchPriceOnDate(ticker, date, controller.signal)
        .then((price) => {
          if (controller.signal.aborted) {
            return;
          }
          setPriceCache((prev) => ({ ...prev, [key]: price }));
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) {
            return;
          }
          setPriceErrors((prev) => ({
            ...prev,
            [key]: err instanceof Error ? err.message : 'Unable to load price',
          }));
        })
        .finally(() => {
          if (inFlightRef.current.get(key) === token) {
            inFlightRef.current.delete(key);
          }
        });
    }
    return () => {
      controller.abort();
      for (const { key, token } of startedKeys) {
        if (inFlightRef.current.get(key) === token) {
          inFlightRef.current.delete(key);
        }
      }
    };
    // priceCache/priceErrors are intentionally omitted: cache updates must not abort
    // still-running sibling requests for the same snapshot date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, date, holdings]);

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
    setHoldings((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const handleSave = () => {
    setSaveError(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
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

        <div>
          <Title order={5} mb="xs">
            Brokerage Holdings
          </Title>
          <TextInput
            label="Brokerage account name"
            value={brokerageName}
            onChange={(event) => {
              const nextName = event.currentTarget.value;
              setBrokerageName(nextName);
            }}
            mb="sm"
          />
          {holdings.length === 0 && (
            <Text size="sm" c="dimmed">
              No holdings yet. Add a ticker and specify the number of shares.
            </Text>
          )}
          <Stack gap="sm">
            {holdings.map((holding) => {
              const valuation = valuationById.get(holding.id);
              const priceKey = holding.ticker ? `${holding.ticker}:${date}` : null;
              return (
                <Group key={holding.id} align="flex-end" gap="sm" wrap="wrap">
                  <Select
                    label="Ticker"
                    placeholder="Type to search"
                    searchable
                    nothingFoundMessage="No matching ticker"
                    data={tickerOptions}
                    value={holding.ticker}
                    onChange={(value) => updateHolding(holding.id, { ticker: value })}
                    w={170}
                  />
                  <NumberInput
                    label="Shares"
                    min={0}
                    decimalScale={6}
                    value={holding.shares}
                    onChange={(value) => updateHolding(holding.id, { shares: value })}
                    w={130}
                  />
                  <div style={{ minWidth: 210 }}>
                    {valuation?.state === 'priced' && valuation.price && (
                      <Text size="xs" c="dimmed">
                        {formatMoney(valuation.price.closePrice, valuation.price.currency)} as of{' '}
                        {valuation.price.priceDate}
                      </Text>
                    )}
                    {valuation?.state === 'loading' && (
                      <Text size="xs" c="dimmed">
                        Loading price...
                      </Text>
                    )}
                    {valuation?.state === 'missing' && (
                      <Text size="xs" c="orange">
                        No price available on or before {date}
                      </Text>
                    )}
                    {valuation?.state === 'error' && priceKey && (
                      <Text size="xs" c="red">
                        {priceErrors[priceKey] ?? 'Unable to load price'}
                      </Text>
                    )}
                    {valuation?.state === 'priced' && valuation.price && (
                      <Text size="sm" fw={600}>
                        {formatMoney(valuation.value, valuation.price.currency)}
                      </Text>
                    )}
                  </div>
                  <Button
                    size="xs"
                    color="red"
                    variant="subtle"
                    onClick={() =>
                      setHoldings((prev) => prev.filter((row) => row.id !== holding.id))
                    }
                  >
                    Remove
                  </Button>
                </Group>
              );
            })}
          </Stack>
          <Group justify="space-between" align="center" mt="sm">
            <Button
              size="xs"
              variant="light"
              onClick={() =>
                setHoldings((prev) => [
                  ...prev,
                  { id: createRowId(), ticker: null, shares: 0 },
                ])
              }
            >
              + Add Holding
            </Button>
            {holdingsWithTicker.length > 0 && (
              <Text size="sm" fw={600}>
                Brokerage value: {formatMoney(brokerageBalance, 'USD')}
              </Text>
            )}
          </Group>
        </div>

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
