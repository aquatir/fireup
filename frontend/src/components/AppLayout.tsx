import type { ReactNode } from 'react';
import { AppShell, Badge, Container, Group, Title } from '@mantine/core';

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  return (
    <AppShell header={{ height: 60 }} padding="md">
      <AppShell.Header>
        <Container size="lg" h="100%">
          <Group h="100%" gap="sm">
            <Title order={3}>Fireup</Title>
            <Badge variant="light" color="teal">
              Financial Independence Tracker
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
