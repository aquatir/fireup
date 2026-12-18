import { Button, Card, Group, Select, Table, Text, Title } from '@mantine/core';
import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import type { AccountRow } from '../domain/accountRows';

interface AccountsSnapshotCardProps {
  snapshotDate: string | null;
  rows: AccountRow[];
  totalValue: string;
  snapshots: PortfolioSnapshot[];
  onSelectDate: (date: string) => void;
  onAddSnapshot: () => void;
  onEditSnapshot: () => void;
  onDeleteSnapshot: () => void;
  canDelete: boolean;
}

export function AccountsSnapshotCard({
  snapshotDate,
  rows,
  totalValue,
  snapshots,
  onSelectDate,
  onAddSnapshot,
  onEditSnapshot,
  onDeleteSnapshot,
  canDelete,
}: AccountsSnapshotCardProps) {
  const isEmpty = snapshots.length === 0 || snapshotDate === null;

  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" align="flex-start" mb="md" wrap="wrap">
        <div>
          <Title order={4}>Accounts &mdash; Snapshot</Title>
          <Text size="sm" c="dimmed">
            {isEmpty
              ? 'No snapshots yet. Add your first portfolio snapshot to get started.'
              : `User-entered data from ${snapshotDate}`}
          </Text>
        </div>
        <Group gap="xs" wrap="wrap">
          {!isEmpty && (
            <Select
              aria-label="Snapshot date"
              allowDeselect={false}
              data={snapshots.map((snapshot) => ({
                value: snapshot.date,
                label: snapshot.date,
              }))}
              value={snapshotDate}
              onChange={(value) => {
                if (value) {
                  onSelectDate(value);
                }
              }}
              w={150}
            />
          )}
          <Button size="sm" variant="light" onClick={onAddSnapshot}>
            Add Snapshot
          </Button>
          {!isEmpty && (
            <>
              <Button size="sm" variant="light" onClick={onEditSnapshot}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="light"
                color="red"
                disabled={!canDelete}
                onClick={onDeleteSnapshot}
              >
                Delete
              </Button>
            </>
          )}
        </Group>
      </Group>

      {isEmpty ? (
        <Text size="sm" c="dimmed">
          Enter holdings, fixed deposits, cash, and custom instruments in a dated snapshot to
          calculate your current net worth and projection.
        </Text>
      ) : (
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
            {rows.map((account, index) => (
              <Table.Tr key={`${account.type}-${account.name}-${index}`}>
                <Table.Td fw={500}>{account.name}</Table.Td>
                <Table.Td>
                  <Text size="sm">{account.type}</Text>
                </Table.Td>
                <Table.Td>{account.details}</Table.Td>
                <Table.Td ta="right" fw={600}>
                  {account.value}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
          <Table.Tfoot>
            <Table.Tr>
              <Table.Th colSpan={3}>Total</Table.Th>
              <Table.Th ta="right">{totalValue}</Table.Th>
            </Table.Tr>
          </Table.Tfoot>
        </Table>
      )}
    </Card>
  );
}
