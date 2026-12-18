import { useMemo } from 'react';
import { Alert, Card, Title } from '@mantine/core';
import type { Currency, PortfolioSnapshot } from '../api/userDocumentSchema';
import { EChart } from './EChart';
import { buildNetWorthHistoryChartOption } from './netWorthHistoryChartOption';

interface NetWorthHistoryChartProps {
  snapshots: PortfolioSnapshot[];
  currency: Currency;
}

export function NetWorthHistoryChart({ snapshots, currency }: NetWorthHistoryChartProps) {
  const option = useMemo(
    () => buildNetWorthHistoryChartOption(snapshots, currency),
    [snapshots, currency],
  );

  return (
    <Card withBorder padding="lg">
      <Title order={4} mb="md">
        Net Worth History
      </Title>
      <EChart option={option} height={320} />
      {snapshots.length === 1 && (
        <Alert color="blue" variant="light" mt="md">
          Add another snapshot as your portfolio changes to see how your net worth trends over
          time.
        </Alert>
      )}
    </Card>
  );
}
