import { useEffect, useMemo, useState } from 'react';
import { Stack, Text, Title } from '@mantine/core';
import sampleDocumentJson from '../../../fixtures/sample-user-document.json';
import { UserDocumentSchema, type UserDocument } from '../api/userDocumentSchema';
import { AccountsSnapshotCard } from '../components/AccountsSnapshotCard';
import { AppLayout } from '../components/AppLayout';
import { CloudDocumentsCard } from '../components/CloudDocumentsCard';
import { NetWorthProjectionChart } from '../components/NetWorthProjectionChart';
import { PortfolioMetricsGrid, type Metric } from '../components/PortfolioMetricsGrid';
import { accountRows } from '../domain/accountRows';
import {
  DEFAULT_CONTRIBUTION_ALLOCATION,
  DEFAULT_CONTRIBUTION_ALLOCATION_PERCENTS,
  DEFAULT_FI_TARGET,
  DEFAULT_MONTHLY_CONTRIBUTION,
  DEFAULT_PROJECTION_YEARS,
  allocationTotalPercent,
  getLatestSnapshot,
  projectNetWorth,
  toContributionAllocation,
  type ContributionAllocation,
  type ContributionAllocationPercents,
} from '../domain/projection';
import { useUserDocumentsStore } from '../store/useUserDocumentsStore';
import { formatMoney } from '../utils/format';

// Shared contract fixture: also deserialized by backend JUnit tests.
const sampleDocument: UserDocument = UserDocumentSchema.parse(sampleDocumentJson);
const latestSnapshot = getLatestSnapshot(sampleDocument);
const latestAccountRows = accountRows(latestSnapshot, sampleDocument.currency);

interface AllocationState {
  percents: ContributionAllocationPercents;
  valid: ContributionAllocation;
}

export function HomePage() {
  const documents = useUserDocumentsStore((s) => s.documents);
  const status = useUserDocumentsStore((s) => s.status);
  const error = useUserDocumentsStore((s) => s.error);
  const loadDocuments = useUserDocumentsStore((s) => s.loadDocuments);

  const [monthlyContribution, setMonthlyContribution] = useState(DEFAULT_MONTHLY_CONTRIBUTION);
  const [fiTarget, setFiTarget] = useState(DEFAULT_FI_TARGET);
  const [allocationState, setAllocationState] = useState<AllocationState>({
    percents: DEFAULT_CONTRIBUTION_ALLOCATION_PERCENTS,
    valid: DEFAULT_CONTRIBUTION_ALLOCATION,
  });

  const allocationTotal = allocationTotalPercent(allocationState.percents);

  const handleAllocationPercentsChange = (percents: ContributionAllocationPercents) => {
    setAllocationState((current) => {
      // Mid-edit totals keep the last valid chart allocation.
      const valid = toContributionAllocation(percents);
      return valid ? { percents, valid } : { ...current, percents };
    });
  };

  // Projections are computed locally in the browser; no financial data is sent to the backend.
  const projection = useMemo(
    () =>
      projectNetWorth(sampleDocument, {
        years: DEFAULT_PROJECTION_YEARS,
        monthlyContribution,
        fiTarget,
        contributionAllocation: allocationState.valid,
      }),
    [monthlyContribution, fiTarget, allocationState.valid],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDocuments(controller.signal);
    return () => controller.abort();
  }, [loadDocuments]);

  const latestActualPoint =
    projection.points.find((point) => point.date === projection.projectionStartDate) ?? null;

  const metrics: Metric[] = [
    {
      label: 'Estimated Net Worth',
      value: latestActualPoint
        ? formatMoney(latestActualPoint.totalNetWorth, sampleDocument.currency)
        : '…',
      subtitle: `Latest user-entered snapshot (${latestSnapshot.date}, test data)`,
    },
    {
      label: 'Monthly Contribution',
      value: formatMoney(monthlyContribution, sampleDocument.currency),
      subtitle: 'Editable in the projection chart',
    },
    {
      label: 'FI Target',
      value: formatMoney(fiTarget, sampleDocument.currency),
      subtitle: projection.fiTargetHitDate
        ? `Reached ${projection.fiTargetHitDate}`
        : 'Not reached within the projection horizon',
    },
  ];

  return (
    <AppLayout status={status}>
      <Stack gap="lg">
        <div>
          <Title order={2}>Portfolio Overview (Test Data)</Title>
          <Text c="dimmed" size="sm">
            A sample user document with historical snapshots, plus a net worth projection
            computed locally in your browser over {DEFAULT_PROJECTION_YEARS} years.
          </Text>
        </div>

        <PortfolioMetricsGrid metrics={metrics} />

        <NetWorthProjectionChart
          projection={projection}
          assumptions={sampleDocument.assumptions}
          monthlyContribution={monthlyContribution}
          onMonthlyContributionChange={setMonthlyContribution}
          fiTarget={fiTarget}
          onFiTargetChange={setFiTarget}
          allocationPercents={allocationState.percents}
          onAllocationPercentsChange={handleAllocationPercentsChange}
          allocationTotal={allocationTotal}
        />

        <AccountsSnapshotCard snapshotDate={latestSnapshot.date} rows={latestAccountRows} />

        <CloudDocumentsCard
          documents={documents}
          status={status}
          error={error}
          onRefresh={() => void loadDocuments()}
        />
      </Stack>
    </AppLayout>
  );
}
