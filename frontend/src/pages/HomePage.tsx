import { useMemo, useState } from 'react';
import { Alert, Button, Group, Stack, Tabs, Text, Title } from '@mantine/core';
import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import { AccountsSnapshotCard } from '../components/AccountsSnapshotCard';
import { AppLayout } from '../components/AppLayout';
import { NetWorthHistoryChart } from '../components/NetWorthHistoryChart';
import { NetWorthProjectionChart } from '../components/NetWorthProjectionChart';
import { PortfolioMetricsGrid, type Metric } from '../components/PortfolioMetricsGrid';
import { SnapshotEditorModal } from '../components/SnapshotEditorModal';
import { accountRows, snapshotTotalValue } from '../domain/accountRows';
import type { AllocationEntry } from '../domain/allocation';
import { resolveProjectionReturns } from '../domain/expectedReturns';
import {
  DEFAULT_PROJECTION_YEARS,
  getLatestSnapshotOrNull,
  projectNetWorth,
} from '../domain/projection';
import { useProjectionSettings } from '../hooks/useProjectionSettings';
import { useTickerReturns } from '../hooks/useTickerReturns';
import { usePortfolioStore } from '../store/usePortfolioStore';
import { formatMoney } from '../utils/format';

export function HomePage() {
  const document = usePortfolioStore((s) => s.document);
  const upsertSnapshot = usePortfolioStore((s) => s.upsertSnapshot);
  const deleteSnapshot = usePortfolioStore((s) => s.deleteSnapshot);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSnapshot, setEditingSnapshot] = useState<PortfolioSnapshot | null>(null);

  const latestSnapshot = useMemo(() => getLatestSnapshotOrNull(document), [document]);
  const selectedSnapshot = useMemo(
    () => document.snapshots.find((snapshot) => snapshot.date === selectedDate) ?? latestSnapshot,
    [document.snapshots, selectedDate, latestSnapshot],
  );
  const selectedRows = useMemo(
    () => (selectedSnapshot ? accountRows(selectedSnapshot, document.currency) : []),
    [selectedSnapshot, document.currency],
  );
  const selectedTotalValue = selectedSnapshot
    ? formatMoney(snapshotTotalValue(selectedSnapshot), document.currency)
    : formatMoney(0, document.currency);

  const {
    monthlyContribution,
    fiTarget,
    activeAllocations,
    allocationPercents,
    allocationTotal,
    monthlyContributions,
    expectedReturns,
    handleMonthlyContributionChange,
    handleFiTargetChange,
    handleAllocationPercentsChange,
    handleExpectedReturnChange,
  } = useProjectionSettings(latestSnapshot);

  const activeTickers = useMemo(
    () =>
      activeAllocations
        .filter(
          (entry): entry is Extract<AllocationEntry, { kind: 'brokerageTicker' }> =>
            entry.kind === 'brokerageTicker',
        )
        .map((entry) => entry.ticker),
    [activeAllocations],
  );
  const { returnsByTicker, errorsByTicker, resetErrors } = useTickerReturns(activeTickers);
  const hasReturnErrors = Object.keys(errorsByTicker).length > 0;

  const { returnInfoByKey, resolvedExpectedReturns } = useMemo(
    () =>
      resolveProjectionReturns({
        activeAllocations,
        latestSnapshot,
        expectedReturns,
        returnsByTicker,
        errorsByTicker,
        fallbackBrokerageRate: Number(document.assumptions.brokerageAnnualReturn),
      }),
    [
      activeAllocations,
      document.assumptions.brokerageAnnualReturn,
      errorsByTicker,
      expectedReturns,
      latestSnapshot,
      returnsByTicker,
    ],
  );

  // Projections are computed locally in the browser.
  const projection = useMemo(
    () =>
      latestSnapshot
        ? projectNetWorth(document, {
            years: DEFAULT_PROJECTION_YEARS,
            fiTarget,
            monthlyContributions,
            expectedReturns: resolvedExpectedReturns,
          })
        : null,
    [document, latestSnapshot, fiTarget, monthlyContributions, resolvedExpectedReturns],
  );

  const latestActualPoint =
    projection?.points.find((point) => point.date === projection.projectionStartDate) ?? null;

  const metrics: Metric[] = [
    {
      label: 'Estimated Net Worth',
      value: latestActualPoint
        ? formatMoney(latestActualPoint.totalNetWorth, document.currency)
        : '\u2014',
      subtitle: latestSnapshot
        ? `Latest user-entered snapshot (${latestSnapshot.date})`
        : 'No snapshots yet',
    },
    {
      label: 'Monthly Contribution',
      value: formatMoney(monthlyContribution, document.currency),
      subtitle: 'Editable in the controls below',
    },
    {
      label: 'FI Target',
      value: formatMoney(fiTarget, document.currency),
      subtitle: projection?.fiTargetHitDate
        ? `Reached ${projection.fiTargetHitDate}`
        : 'Not reached within the projection horizon',
    },
  ];

  const handleAddSnapshot = () => {
    setEditingSnapshot(null);
    setEditorOpen(true);
  };

  const handleEditSnapshot = () => {
    if (!selectedSnapshot) {
      return;
    }
    setEditingSnapshot(selectedSnapshot);
    setEditorOpen(true);
  };

  const handleSaveSnapshot = (snapshot: PortfolioSnapshot) => {
    upsertSnapshot(snapshot, editingSnapshot?.date ?? null);
    setSelectedDate(snapshot.date);
  };

  const handleDeleteSnapshot = () => {
    if (!selectedSnapshot) {
      return;
    }
    deleteSnapshot(selectedSnapshot.date);
    setSelectedDate(null);
  };

  return (
    <AppLayout>
      <Stack gap="lg">
        <div>
          <Title order={2}>Portfolio Overview</Title>
          <Text c="dimmed" size="sm">
            Enter your dated portfolio snapshots and view a net worth projection over{' '}
            {DEFAULT_PROJECTION_YEARS} years. Your portfolio is stored in this browser&apos;s
            localStorage.
          </Text>
        </div>

        <Tabs
          defaultValue="current-net-worth"
          variant="pills"
          color="teal"
          radius="md"
          keepMounted={false}
        >
          <Tabs.List
            grow
            mb="md"
            p={4}
            style={{
              border: '1px solid var(--mantine-color-default-border)',
              borderRadius: 'var(--mantine-radius-md)',
            }}
          >
            <Tabs.Tab value="current-net-worth" fz="md" fw={600} py="sm">
              Current Net Worth
            </Tabs.Tab>
            <Tabs.Tab value="net-worth-projection" fz="md" fw={600} py="sm">
              Net Worth Projection
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="current-net-worth" pt="md">
            <Stack gap="lg">
              <AccountsSnapshotCard
                snapshotDate={selectedSnapshot?.date ?? null}
                rows={selectedRows}
                totalValue={selectedTotalValue}
                snapshots={document.snapshots}
                onSelectDate={setSelectedDate}
                onAddSnapshot={handleAddSnapshot}
                onEditSnapshot={handleEditSnapshot}
                onDeleteSnapshot={handleDeleteSnapshot}
                canDelete={selectedSnapshot !== null}
              />
              {document.snapshots.length > 0 ? (
                <NetWorthHistoryChart
                  snapshots={document.snapshots}
                  currency={document.currency}
                />
              ) : (
                <Alert color="blue" variant="light" title="No history yet">
                  Add a portfolio snapshot above to see your net worth history.
                </Alert>
              )}
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="net-worth-projection" pt="md">
            {projection && latestSnapshot ? (
              <Stack gap="lg">
                <PortfolioMetricsGrid metrics={metrics} />
                {hasReturnErrors && (
                  <Alert color="yellow" variant="light" title="Historical returns unavailable">
                    <Group justify="space-between" align="center" gap="sm">
                      <Text size="sm">
                        Some tickers could not load historical returns. Using default return
                        assumptions.
                      </Text>
                      <Button size="xs" variant="light" color="yellow" onClick={resetErrors}>
                        Retry
                      </Button>
                    </Group>
                  </Alert>
                )}
                <NetWorthProjectionChart
                  projection={projection}
                  monthlyContribution={monthlyContribution}
                  onMonthlyContributionChange={handleMonthlyContributionChange}
                  fiTarget={fiTarget}
                  onFiTargetChange={handleFiTargetChange}
                  activeAllocations={activeAllocations}
                  allocationPercents={allocationPercents}
                  onAllocationPercentsChange={handleAllocationPercentsChange}
                  allocationTotal={allocationTotal}
                  returnInfoByKey={returnInfoByKey}
                  onExpectedReturnChange={handleExpectedReturnChange}
                />
              </Stack>
            ) : (
              <Alert color="blue" variant="light" title="No projection yet">
                Add a snapshot in Current Net Worth to build a projection.
              </Alert>
            )}
          </Tabs.Panel>
        </Tabs>

        <SnapshotEditorModal
          opened={editorOpen}
          onClose={() => setEditorOpen(false)}
          initialSnapshot={editingSnapshot}
          onSave={handleSaveSnapshot}
          currency={document.currency}
        />
      </Stack>
    </AppLayout>
  );
}
