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
import {
  PortfolioSnapshotSchema,
  type Account,
  type BrokerageAccount,
  type PortfolioSnapshot,
} from '../api/userDocumentSchema';
import { fetchPriceOnDate, fetchTickers, type StockPriceResponse, type TrackedTicker } from '../api/pricesApi';
import {
  clearSnapshotDraft,
  draftTargetKey,
  loadSnapshotDraft,
  saveSnapshotDraft,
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

function numericValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function toMoneyString(value: unknown): string {
  const numeric = Math.max(0, numericValue(value));
  return numeric.toFixed(2);
}

function toSharesString(value: unknown): string {
  const numeric = Math.max(0, numericValue(value));
  return numeric.toFixed(6).replace(/\.?0+$/, '') || '0';
}

function percentToRateString(value: unknown): string {
  const numeric = Math.min(100, Math.max(-100, numericValue(value)));
  return (numeric / 100).toFixed(6).replace(/\.?0+$/, '') || '0';
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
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
  const inFlightRef = useRef<Set<string>>(new Set());

  const targetKey = draftTargetKey(initialSnapshot?.date ?? null);

  // Reset the form whenever the modal opens, restoring an auto-saved draft if one matches.
  useEffect(() => {
    if (!opened) {
      setHydratedTargetKey(null);
      return;
    }
    setSaveError(null);
    setPriceErrors({});
    inFlightRef.current = new Set();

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

    setDate(initialSnapshot.date);

    const brokerageAccounts = initialSnapshot.accounts.filter(
      (account): account is BrokerageAccount => account.type === 'Brokerage',
    );
    setBrokerageName(brokerageAccounts[0]?.name ?? 'Brokerage');
    setHoldings(
      brokerageAccounts.flatMap((account) =>
        account.holdings.map((holding) => ({
          id: createRowId(),
          ticker: holding.ticker,
          shares: Number(holding.shares),
        })),
      ),
    );
    setFixedDeposits(
      initialSnapshot.accounts
        .filter((account) => account.type === 'FixedDeposit')
        .map((account) => ({
          id: createRowId(),
          name: account.name,
          principal: Number(account.principal),
          annualRatePercent: Number(account.annualRate) * 100,
        })),
    );
    setCashAccounts(
      initialSnapshot.accounts
        .filter((account) => account.type === 'Cash')
        .map((account) => ({
          id: createRowId(),
          name: account.name,
          balance: Number(account.balance),
          annualRatePercent: account.annualRate ? Number(account.annualRate) * 100 : 1,
        })),
    );
    setCustomAccounts(
      initialSnapshot.accounts
        .filter((account) => account.type === 'Custom')
        .map((account) => ({
          id: createRowId(),
          name: account.name,
          balance: Number(account.balance),
          annualRatePercent: Number(account.annualRate) * 100,
        })),
    );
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
    let active = true;
    setTickerLoadError(null);
    fetchTickers()
      .then((result) => {
        if (active) {
          setTickers(result);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setTickerLoadError(err instanceof Error ? err.message : 'Unable to load tickers');
        }
      });
    return () => {
      active = false;
    };
  }, [opened]);

  // Fetch prices on or before the snapshot date for every selected ticker.
  useEffect(() => {
    if (!opened) {
      return;
    }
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
      inFlightRef.current.add(key);
      fetchPriceOnDate(ticker, date)
        .then((price) => {
          setPriceCache((prev) => ({ ...prev, [key]: price }));
        })
        .catch((err: unknown) => {
          setPriceErrors((prev) => ({
            ...prev,
            [key]: err instanceof Error ? err.message : 'Unable to load price',
          }));
        })
        .finally(() => {
          inFlightRef.current.delete(key);
        });
    }
  }, [opened, date, holdings, priceCache, priceErrors]);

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

  const holdingValuations = holdings.map((holding) => {
    if (!holding.ticker) {
      return { key: holding.id, value: 0, state: 'empty' as const };
    }
    const key = `${holding.ticker}:${date}`;
    if (Object.prototype.hasOwnProperty.call(priceErrors, key)) {
      return { key: holding.id, value: 0, state: 'error' as const };
    }
    if (!Object.prototype.hasOwnProperty.call(priceCache, key)) {
      return { key: holding.id, value: 0, state: 'loading' as const };
    }
    const price = priceCache[key];
    const shares = numericValue(holding.shares);
    if (price === null || price === undefined) {
      return { key: holding.id, value: 0, state: 'missing' as const };
    }
    return {
      key: holding.id,
      value: shares * price.closePrice,
      state: 'priced' as const,
      price,
    };
  });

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

    const accounts: Account[] = [];

    if (holdingsWithTicker.length > 0) {
      accounts.push({
        type: 'Brokerage',
        name: brokerageName.trim() || 'Brokerage',
        balance: toMoneyString(brokerageBalance),
        holdings: holdingsWithTicker.map((holding) => ({
          ticker: holding.ticker as string,
          shares: toSharesString(holding.shares),
        })),
      });
    }

    for (const row of fixedDeposits) {
      accounts.push({
        type: 'FixedDeposit',
        name: row.name.trim() || 'Fixed Deposit',
        principal: toMoneyString(row.principal),
        annualRate: percentToRateString(row.annualRatePercent),
      });
    }

    for (const row of cashAccounts) {
      accounts.push({
        type: 'Cash',
        name: row.name.trim() || 'Cash',
        balance: toMoneyString(row.balance),
        annualRate: percentToRateString(row.annualRatePercent),
      });
    }

    for (const row of customAccounts) {
      accounts.push({
        type: 'Custom',
        name: row.name.trim() || 'Custom Instrument',
        balance: toMoneyString(row.balance),
        annualRate: percentToRateString(row.annualRatePercent),
      });
    }

    if (accounts.length === 0) {
      setSaveError('Add at least one holding or account before saving.');
      return;
    }

    try {
      const snapshot = PortfolioSnapshotSchema.parse({ date, accounts });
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

        <div>
          <Title order={5} mb="xs">
            Fixed Deposits
          </Title>
          <Stack gap="sm">
            {fixedDeposits.map((row) => (
              <Group key={row.id} align="flex-end" gap="sm" wrap="wrap">
                <TextInput
                  label="Name"
                  placeholder="e.g. 12-Month Treasury CD"
                  value={row.name}
                  onChange={(event) => {
                    const nextName = event.currentTarget.value;
                    setFixedDeposits((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, name: nextName } : item,
                      ),
                    );
                  }}
                  w={220}
                />
                <NumberInput
                  label="Principal"
                  prefix="$"
                  thousandSeparator=","
                  min={0}
                  decimalScale={2}
                  value={row.principal}
                  onChange={(value) =>
                    setFixedDeposits((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, principal: value } : item,
                      ),
                    )
                  }
                  w={170}
                />
                <NumberInput
                  label="Annual yield"
                  suffix="%"
                  min={-100}
                  max={100}
                  decimalScale={2}
                  value={row.annualRatePercent}
                  onChange={(value) =>
                    setFixedDeposits((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, annualRatePercent: value } : item,
                      ),
                    )
                  }
                  w={140}
                />
                <Button
                  size="xs"
                  color="red"
                  variant="subtle"
                  onClick={() =>
                    setFixedDeposits((prev) => prev.filter((item) => item.id !== row.id))
                  }
                >
                  Remove
                </Button>
              </Group>
            ))}
          </Stack>
          <Group mt="sm">
            <Button
              size="xs"
              variant="light"
              onClick={() =>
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
            >
              + Add Fixed Deposit
            </Button>
          </Group>
        </div>

        <Divider />

        <div>
          <Title order={5} mb="xs">
            Cash
          </Title>
          <Stack gap="sm">
            {cashAccounts.map((row) => (
              <Group key={row.id} align="flex-end" gap="sm" wrap="wrap">
                <TextInput
                  label="Name"
                  placeholder="e.g. Emergency Reserve"
                  value={row.name}
                  onChange={(event) => {
                    const nextName = event.currentTarget.value;
                    setCashAccounts((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, name: nextName } : item,
                      ),
                    );
                  }}
                  w={220}
                />
                <NumberInput
                  label="Balance"
                  prefix="$"
                  thousandSeparator=","
                  min={0}
                  decimalScale={2}
                  value={row.balance}
                  onChange={(value) =>
                    setCashAccounts((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, balance: value } : item,
                      ),
                    )
                  }
                  w={170}
                />
                <NumberInput
                  label="Annual yield"
                  suffix="%"
                  min={-100}
                  max={100}
                  decimalScale={2}
                  value={row.annualRatePercent}
                  onChange={(value) =>
                    setCashAccounts((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, annualRatePercent: value } : item,
                      ),
                    )
                  }
                  w={140}
                />
                <Button
                  size="xs"
                  color="red"
                  variant="subtle"
                  onClick={() =>
                    setCashAccounts((prev) => prev.filter((item) => item.id !== row.id))
                  }
                >
                  Remove
                </Button>
              </Group>
            ))}
          </Stack>
          <Group mt="sm">
            <Button
              size="xs"
              variant="light"
              onClick={() =>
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
            >
              + Add Cash
            </Button>
          </Group>
        </div>

        <Divider />

        <div>
          <Title order={5} mb="xs">
            Custom Instruments
          </Title>
          <Stack gap="sm">
            {customAccounts.map((row) => (
              <Group key={row.id} align="flex-end" gap="sm" wrap="wrap">
                <TextInput
                  label="Name"
                  placeholder="e.g. Private Equity"
                  value={row.name}
                  onChange={(event) => {
                    const nextName = event.currentTarget.value;
                    setCustomAccounts((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, name: nextName } : item,
                      ),
                    );
                  }}
                  w={220}
                />
                <NumberInput
                  label="Current value"
                  prefix="$"
                  thousandSeparator=","
                  min={0}
                  decimalScale={2}
                  value={row.balance}
                  onChange={(value) =>
                    setCustomAccounts((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, balance: value } : item,
                      ),
                    )
                  }
                  w={170}
                />
                <NumberInput
                  label="Annual growth"
                  suffix="%"
                  min={-100}
                  max={100}
                  decimalScale={2}
                  value={row.annualRatePercent}
                  onChange={(value) =>
                    setCustomAccounts((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, annualRatePercent: value } : item,
                      ),
                    )
                  }
                  w={150}
                />
                <Button
                  size="xs"
                  color="red"
                  variant="subtle"
                  onClick={() =>
                    setCustomAccounts((prev) => prev.filter((item) => item.id !== row.id))
                  }
                >
                  Remove
                </Button>
              </Group>
            ))}
          </Stack>
          <Group mt="sm">
            <Button
              size="xs"
              variant="light"
              onClick={() =>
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
            >
              + Add Custom Instrument
            </Button>
          </Group>
        </div>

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
