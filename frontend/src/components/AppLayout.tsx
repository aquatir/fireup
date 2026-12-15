import type { ReactNode } from 'react';
import { AppShell, Badge, Container, Group, Title } from '@mantine/core';
import type { RequestStatus } from '../store/useUserDocumentsStore';

const STATUS_BADGE_COLOR: Record<RequestStatus, string> = {
  idle: 'gray',
  loading: 'blue',
  success: 'teal',
  error: 'red',
};

interface AppLayoutProps {
  status: RequestStatus;
  children: ReactNode;
}

export function AppLayout({ status, children }: AppLayoutProps) {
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
            <Badge variant="outline" color={STATUS_BADGE_COLOR[status]}>
              Backend API: {status.toUpperCase()}
            </Badge>
          </Group>
        </Container>
      </AppShell.Header>
      <AppShell.Main>
        <Container size="lg">{children}</Container>
      </AppShell.Main>
    </AppShell>
  );
}
