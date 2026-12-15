import { Card, SimpleGrid, Text, Title } from '@mantine/core';

export interface Metric {
  label: string;
  value: string;
  subtitle?: string;
}

interface PortfolioMetricsGridProps {
  metrics: Metric[];
}

export function PortfolioMetricsGrid({ metrics }: PortfolioMetricsGridProps) {
  return (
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
  );
}
