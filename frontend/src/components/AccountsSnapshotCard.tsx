import { Badge, Card, Group, Table, Text, Title } from '@mantine/core';
import type { AccountRow } from '../domain/accountRows';

interface AccountsSnapshotCardProps {
  snapshotDate: string;
  rows: AccountRow[];
}

export function AccountsSnapshotCard({ snapshotDate, rows }: AccountsSnapshotCardProps) {
  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" mb="md">
        <div>
          <Title order={4}>Accounts &mdash; Latest Snapshot</Title>
          <Text size="sm" c="dimmed">
            User-entered data from {snapshotDate}, displayed as-is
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
          {rows.map((account) => (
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
  );
}
