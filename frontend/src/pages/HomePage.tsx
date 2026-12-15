import { useEffect } from 'react';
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
import { useUserDocumentsStore } from '../store/useUserDocumentsStore';

interface StubMetric {
  label: string;
  value: string;
  subtitle?: string;
}

interface StubAccount {
  name: string;
  type: string;
  details: string;
  value: string;
}

const STUB_METRICS: StubMetric[] = [
  {
    label: 'Estimated Net Worth (Stub)',
    value: '$125,000.00',
    subtitle: 'Across 3 local stub accounts',
  },
  {
    label: 'Monthly Contribution (Stub)',
    value: '$2,500.00',
  },
  {
    label: 'FI Target (Stub)',
    value: '$1,500,000.00',
    subtitle: '4.0% withdrawal rate ($60,000/yr)',
  },
];

const STUB_ACCOUNTS: StubAccount[] = [
  {
    name: 'Vanguard Brokerage',
    type: 'Brokerage',
    details: 'VOO 120, VXUS 200',
    value: '$84,500.00',
  },
  {
    name: '12-Month Treasury CD',
    type: 'FixedDeposit',
    details: '4.75% APY • Matures 2027-06-15',
    value: '$30,000.00',
  },
  {
    name: 'Emergency Reserve',
    type: 'Cash',
    details: 'USD checking & savings',
    value: '$10,500.00',
  },
];

export function HomePage() {
  const documents = useUserDocumentsStore((s) => s.documents);
  const status = useUserDocumentsStore((s) => s.status);
  const error = useUserDocumentsStore((s) => s.error);
  const loadDocuments = useUserDocumentsStore((s) => s.loadDocuments);

  useEffect(() => {
    const controller = new AbortController();
    void loadDocuments(controller.signal);
    return () => controller.abort();
  }, [loadDocuments]);

  const statusBadgeColor =
    status === 'success'
      ? 'teal'
      : status === 'error'
        ? 'red'
        : status === 'loading'
          ? 'blue'
          : 'gray';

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
              <Title order={2}>Portfolio Overview (Stub Data)</Title>
              <Text c="dimmed" size="sm">
                Initial screen with sample portfolio figures and a live request to the Kotlin/Javalin backend.
              </Text>
            </div>

            <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
              {STUB_METRICS.map((metric) => (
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

            <Card withBorder padding="lg">
              <Group justify="space-between" mb="md">
                <div>
                  <Title order={4}>Stub Accounts</Title>
                  <Text size="sm" c="dimmed">
                    Preview of polymorphic accounts (Brokerage, FixedDeposit, Cash)
                  </Text>
                </div>
                <Badge color="gray" variant="light">
                  Stub Preview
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
                  {STUB_ACCOUNTS.map((account) => (
                    <Table.Tr key={account.name}>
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
                    Fetched from <Code>GET /api/user-documents</Code> via Vite proxy to Javalin &amp; PostgreSQL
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
                  Backend responded with 0 stored user documents in PostgreSQL (<Code>user_documents</Code> table is currently empty).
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
