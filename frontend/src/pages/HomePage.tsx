import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AppShell,
  Badge,
  Button,
  Card,
  Code,
  Container,
  Group,
  Loader,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import sampleDocumentJson from '../../../fixtures/sample-user-document.json';
import {
  UserDocumentSchema,
  type Account,
  type PortfolioSnapshot,
  type UserDocument,
} from '../api/userDocumentSchema';
import { NetWorthProjectionChart } from '../components/NetWorthProjectionChart';
import { formatRatePercent, formatUsd } from '../components/netWorthChartOption';
import {
  DEFAULT_CONTRIBUTION_ALLOCATION,
  DEFAULT_FI_TARGET,
  DEFAULT_MONTHLY_CONTRIBUTION,
  projectNetWorth,
  type ContributionAllocation,
  type ContributionAllocationPercents,
} from '../domain/projection';
import { useUserDocumentsStore } from '../store/useUserDocumentsStore';

// Shared contract fixture: also deserialized by backend JUnit tests.
const sampleDocument: UserDocument = UserDocumentSchema.parse(sampleDocumentJson);
const latestSnapshot: PortfolioSnapshot = sampleDocument.snapshots[sampleDocument.snapshots.length - 1];

interface StubMetric {
  label: string;
  value: string;
  subtitle?: string;
}

interface AccountRow {
  name: string;
  type: string;
  details: string;
  value: string;
}

function accountRows(snapshot: PortfolioSnapshot): AccountRow[] {
  return snapshot.accounts.map((account: Account): AccountRow => {
    switch (account.type) {
      case 'Brokerage':
        return {
          name: account.name,
          type: account.type,
          details: account.holdings.map((h) => `${h.ticker} ${Number(h.shares)}`).join(', '),
          value: formatUsd(account.balance),
        };
      case 'FixedDeposit':
        return {
          name: account.name,
          type: account.type,
          details: `${formatRatePercent(account.annualRate)} APY \u2022 Matures ${account.maturityDate}`,
          value: formatUsd(account.principal),
        };
      case 'Cash':
        return {
          name: account.name,
          type: account.type,
          details: `${sampleDocument.currency} cash`,
          value: formatUsd(account.balance),
        };
    }
  });
}

const latestAccountRows = accountRows(latestSnapshot);

export function HomePage() {
  const documents = useUserDocumentsStore((s) => s.documents);
  const status = useUserDocumentsStore((s) => s.status);
  const error = useUserDocumentsStore((s) => s.error);
  const loadDocuments = useUserDocumentsStore((s) => s.loadDocuments);

  const [monthlyContribution, setMonthlyContribution] = useState(DEFAULT_MONTHLY_CONTRIBUTION);
  const [fiTarget, setFiTarget] = useState(DEFAULT_FI_TARGET);
  const [allocationPercents, setAllocationPercents] = useState<ContributionAllocationPercents>({
    brokerage: 70,
    fixedDeposit: 20,
    cash: 10,
  });
  const [validAllocation, setValidAllocation] = useState<ContributionAllocation>(
    DEFAULT_CONTRIBUTION_ALLOCATION,
  );

  const allocationTotal =
    allocationPercents.brokerage + allocationPercents.fixedDeposit + allocationPercents.cash;

  useEffect(() => {
    // Only recompute when the three percentages add up; mid-edit totals keep the last valid chart.
    if (allocationTotal === 100) {
      setValidAllocation({
        brokerage: allocationPercents.brokerage / 100,
        fixedDeposit: allocationPercents.fixedDeposit / 100,
        cash: allocationPercents.cash / 100,
      });
    }
  }, [allocationTotal, allocationPercents]);

  // Projections are computed locally in the browser; no financial data is sent to the backend.
  const projection = useMemo(
    () =>
      projectNetWorth(sampleDocument, {
        years: 30,
        monthlyContribution,
        fiTarget,
        contributionAllocation: validAllocation,
      }),
    [monthlyContribution, fiTarget, validAllocation],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDocuments(controller.signal);
    return () => controller.abort();
  }, [loadDocuments]);

  const latestActualPoint = useMemo(
    () => [...projection.points].reverse().find((point) => !point.isProjected) ?? null,
    [projection],
  );

  const statusBadgeColor =
    status === 'success'
      ? 'teal'
      : status === 'error'
        ? 'red'
        : status === 'loading'
          ? 'blue'
          : 'gray';

  const metrics: StubMetric[] = [
    {
      label: 'Estimated Net Worth',
      value: latestActualPoint ? formatUsd(latestActualPoint.totalNetWorth) : '…',
      subtitle: `Latest user-entered snapshot (${latestSnapshot.date}, test data)`,
    },
    {
      label: 'Monthly Contribution',
      value: formatUsd(monthlyContribution),
      subtitle: 'Editable in the projection chart',
    },
    {
      label: 'FI Target',
      value: formatUsd(fiTarget),
      subtitle: projection.fiTargetHitDate
        ? `Reached ${projection.fiTargetHitDate}`
        : 'Not reached within the projection horizon',
    },
  ];

  return (
    <AppShell header={{ height: 60 }} padding="md">
      <AppShell.Header>
        <Container size="lg" h="100%">
          <Group h="100%" justify="space-between">
            <Group gap="sm">
              <Title order={3}>Fireup</Title>
              <Badge variant="light" color="teal">
                Financial Independence Tracker
              </Badge>
            </Group>
            <Badge variant="outline" color={statusBadgeColor}>
              Backend API: {status.toUpperCase()}
            </Badge>
          </Group>
        </Container>
      </AppShell.Header>

      <AppShell.Main>
        <Container size="lg">
          <Stack gap="lg">
            <div>
              <Title order={2}>Portfolio Overview (Test Data)</Title>
              <Text c="dimmed" size="sm">
                A sample user document with historical snapshots, plus a net worth projection
                computed locally in your browser over 30 years.
              </Text>
            </div>

            <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
              {metrics.map((metric) => (
                <Card key={metric.label} withBorder padding="lg">
                  <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                    {metric.label}
                  </Text>
                  <Title order={3} mt="xs">
                    {metric.value}
                  </Title>
                  {metric.subtitle && (
                    <Text size="xs" c="dimmed" mt="xs">
                      {metric.subtitle}
                    </Text>
                  )}
                </Card>
              ))}
            </SimpleGrid>

            <NetWorthProjectionChart
              projection={projection}
              assumptions={sampleDocument.assumptions}
              monthlyContribution={monthlyContribution}
              onMonthlyContributionChange={setMonthlyContribution}
              fiTarget={fiTarget}
              onFiTargetChange={setFiTarget}
              allocationPercents={allocationPercents}
              onAllocationPercentsChange={setAllocationPercents}
              allocationTotal={allocationTotal}
            />

            <Card withBorder padding="lg">
              <Group justify="space-between" mb="md">
                <div>
                  <Title order={4}>Accounts &mdash; Latest Snapshot</Title>
                  <Text size="sm" c="dimmed">
                    User-entered data from {latestSnapshot.date}, displayed as-is
                  </Text>
                </div>
                <Badge color="gray" variant="light">
                  Test Data
                </Badge>
              </Group>

              <Table striped highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Account</Table.Th>
                    <Table.Th>Type</Table.Th>
                    <Table.Th>Holdings / Terms</Table.Th>
                    <Table.Th ta="right">Balance</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {latestAccountRows.map((account) => (
                    <Table.Tr key={`${account.type}-${account.name}`}>
                      <Table.Td fw={500}>{account.name}</Table.Td>
                      <Table.Td>
                        <Badge variant="light">{account.type}</Badge>
                      </Table.Td>
                      <Table.Td>{account.details}</Table.Td>
                      <Table.Td ta="right" fw={600}>
                        {account.value}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Card>

            <Card withBorder padding="lg">
              <Group justify="space-between" mb="md">
                <div>
                  <Title order={4}>Cloud User Documents (Live Backend API)</Title>
                  <Text size="sm" c="dimmed">
                    Fetched from <Code>GET /api/user-documents</Code> via Vite proxy to Javalin
                    &amp; PostgreSQL
                  </Text>
                </div>
                <Button
                  variant="light"
                  size="sm"
                  loading={status === 'loading'}
                  onClick={() => void loadDocuments()}
                >
                  Refresh from Backend
                </Button>
              </Group>

              {status === 'loading' && (
                <Group gap="sm">
                  <Loader size="sm" />
                  <Text size="sm">Loading documents from backend...</Text>
                </Group>
              )}

              {status === 'error' && (
                <Alert color="red" title="Backend request failed">
                  {error}
                </Alert>
              )}

              {status === 'success' && documents.length === 0 && (
                <Alert color="teal" title="Connected to Backend">
                  Backend responded with 0 stored user documents in PostgreSQL (
                  <Code>user_documents</Code> table is currently empty).
                </Alert>
              )}

              {status === 'success' && documents.length > 0 && (
                <Table striped highlightOnHover>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>User ID</Table.Th>
                      <Table.Th>Schema Version</Table.Th>
                      <Table.Th>Revision</Table.Th>
                      <Table.Th>Updated At</Table.Th>
                      <Table.Th>Document JSON</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {documents.map((doc) => (
                      <Table.Tr key={doc.userId}>
                        <Table.Td>
                          <Code>{doc.userId}</Code>
                        </Table.Td>
                        <Table.Td>{doc.schemaVersion}</Table.Td>
                        <Table.Td>{doc.revision}</Table.Td>
                        <Table.Td>{doc.updatedAt}</Table.Td>
                        <Table.Td>
                          <Code>{JSON.stringify(doc.doc)}</Code>
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              )}
            </Card>
          </Stack>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
