import { useMemo, useState } from 'react';
import { Alert, Stack, Tabs, Text, Title } from '@mantine/core';
import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import { AccountsSnapshotCard } from '../components/AccountsSnapshotCard';
import { AppLayout } from '../components/AppLayout';
import { NetWorthHistoryChart } from '../components/NetWorthHistoryChart';
import { NetWorthProjectionChart } from '../components/NetWorthProjectionChart';
import { PortfolioMetricsGrid, type Metric } from '../components/PortfolioMetricsGrid';
import { SnapshotEditorModal } from '../components/SnapshotEditorModal';
import { accountRows, snapshotTotalValue } from '../domain/accountRows';
import {
  allocationTotalPercent,
  buildAllocationEntries,
  defaultAllocationPercents,
  toMonthlyContributions,
  type AllocationEntry,
} from '../domain/allocation';
import {
  DEFAULT_FI_TARGET,
  DEFAULT_PROJECTION_YEARS,
  getLatestSnapshotOrNull,
  projectNetWorth,
} from '../domain/projection';
import { toMoneyString } from '../domain/snapshotDraft';
import { usePortfolioStore } from '../store/usePortfolioStore';
import { formatMoney } from '../utils/format';

interface AllocationState {
  signature: string;
  percents: Record<string, number>;
  validPercents: Record<string, number>;
}

function matchingSavedAllocations(
  activeAllocations: AllocationEntry[],
  saved: Record<string, number> | undefined,
): Record<string, number> | null {
  if (!saved) {
    return null;
  }
  const activeKeys = activeAllocations.map((entry) => entry.key).sort();
  const savedKeys = Object.keys(saved).sort();
  if (
    activeKeys.length !== savedKeys.length ||
    activeKeys.some((key, index) => key !== savedKeys[index])
  ) {
    return null;
  }
  const percents: Record<string, number> = {};
  for (const entry of activeAllocations) {
    percents[entry.key] = saved[entry.key] ?? 0;
  }
  return percents;
}

export function HomePage() {
  const document = usePortfolioStore((s) => s.document);
  const upsertSnapshot = usePortfolioStore((s) => s.upsertSnapshot);
  const deleteSnapshot = usePortfolioStore((s) => s.deleteSnapshot);
  const updateProjectionSettings = usePortfolioStore((s) => s.updateProjectionSettings);

  const [monthlyContribution, setMonthlyContribution] = useState(() => {
    const saved = document.projectionSettings?.monthlyContribution;
    return saved != null ? Number(saved) : 0;
  });
  const [fiTarget, setFiTarget] = useState(() => {
    const saved = document.projectionSettings?.fiTarget;
    return saved != null ? Number(saved) : DEFAULT_FI_TARGET;
  });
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

  const activeAllocations = useMemo(
    () => buildAllocationEntries(latestSnapshot),
    [latestSnapshot],
  );
  const allocationSignature = activeAllocations.map((entry) => entry.key).join('|');
  const defaultsForAllocations = useMemo(
    () => defaultAllocationPercents(activeAllocations),
    [activeAllocations],
  );
  const [allocationState, setAllocationState] = useState<AllocationState>(() => {
    const saved = matchingSavedAllocations(
      activeAllocations,
      document.projectionSettings?.allocations ?? undefined,
    );
    const percents = saved ?? defaultsForAllocations;
    const total = allocationTotalPercent(percents, activeAllocations);
    return {
      signature: allocationSignature,
      percents,
      validPercents: total === 100 ? percents : defaultsForAllocations,
    };
  });
  const effectiveAllocation = useMemo<AllocationState>(() => {
    if (allocationState.signature === allocationSignature) {
      return allocationState;
    }
    return {
      signature: allocationSignature,
      percents: defaultsForAllocations,
      validPercents: defaultsForAllocations,
    };
  }, [allocationState, allocationSignature, defaultsForAllocations]);

  const allocationTotal = allocationTotalPercent(
    effectiveAllocation.percents,
    activeAllocations,
  );

  const monthlyContributions = useMemo(
    () =>
      toMonthlyContributions(
        monthlyContribution,
        effectiveAllocation.validPercents,
        activeAllocations,
      ),
    [monthlyContribution, effectiveAllocation.validPercents, activeAllocations],
  );

  // Projections are computed locally in the browser.
  const projection = useMemo(
    () =>
      latestSnapshot
        ? projectNetWorth(document, {
            years: DEFAULT_PROJECTION_YEARS,
            fiTarget,
            monthlyContributions,
          })
        : null,
    [document, latestSnapshot, fiTarget, monthlyContributions],
  );

  const persistProjectionSettings = (
    nextMonthlyContribution: number,
    nextFiTarget: number,
    nextPercents: Record<string, number>,
  ) => {
    const allocations: Record<string, number> = {};
    for (const entry of activeAllocations) {
      const percent = nextPercents[entry.key] ?? 0;
      allocations[entry.key] = Math.max(0, Math.min(100, Math.round(percent)));
    }
    updateProjectionSettings({
      monthlyContribution: toMoneyString(nextMonthlyContribution),
      fiTarget: toMoneyString(nextFiTarget),
      allocations,
    });
  };

  const handleMonthlyContributionChange = (value: number) => {
    setMonthlyContribution(value);
    persistProjectionSettings(value, fiTarget, effectiveAllocation.percents);
  };

  const handleFiTargetChange = (value: number) => {
    setFiTarget(value);
    persistProjectionSettings(monthlyContribution, value, effectiveAllocation.percents);
  };

  const handleAllocationPercentsChange = (next: Record<string, number>) => {
    const normalized: Record<string, number> = {};
    for (const entry of activeAllocations) {
      normalized[entry.key] = next[entry.key] ?? 0;
    }
    const total = allocationTotalPercent(normalized, activeAllocations);
    setAllocationState((current) => {
      const base = current.signature === allocationSignature ? current : effectiveAllocation;
      return {
        signature: allocationSignature,
        percents: normalized,
        validPercents: total === 100 ? normalized : base.validPercents,
      };
    });
    persistProjectionSettings(monthlyContribution, fiTarget, normalized);
  };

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
                <NetWorthProjectionChart
                  projection={projection}
                  monthlyContribution={monthlyContribution}
                  onMonthlyContributionChange={handleMonthlyContributionChange}
                  fiTarget={fiTarget}
                  onFiTargetChange={handleFiTargetChange}
                  activeAllocations={activeAllocations}
                  allocationPercents={effectiveAllocation.percents}
                  onAllocationPercentsChange={handleAllocationPercentsChange}
                  allocationTotal={allocationTotal}
                  showControls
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
        />
      </Stack>
    </AppLayout>
  );
}
