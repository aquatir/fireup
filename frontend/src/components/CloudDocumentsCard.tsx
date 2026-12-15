import { Alert, Button, Card, Code, Group, Loader, Table, Text, Title } from '@mantine/core';
import type { UserDocumentResponse } from '../api/userDocumentsApi';
import type { RequestStatus } from '../store/useUserDocumentsStore';

interface CloudDocumentsCardProps {
  documents: UserDocumentResponse[];
  status: RequestStatus;
  error: string | null;
  onRefresh: () => void;
}

export function CloudDocumentsCard({
  documents,
  status,
  error,
  onRefresh,
}: CloudDocumentsCardProps) {
  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" mb="md">
        <div>
          <Title order={4}>Cloud User Documents (Live Backend API)</Title>
          <Text size="sm" c="dimmed">
            Fetched from <Code>GET /api/user-documents</Code> via Vite proxy to Javalin &amp;
            PostgreSQL
          </Text>
        </div>
        <Button variant="light" size="sm" loading={status === 'loading'} onClick={onRefresh}>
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
  );
}
