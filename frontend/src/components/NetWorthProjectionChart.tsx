import { useMemo } from 'react';
import { Alert, Badge, Card, Group, List, Text, Title } from '@mantine/core';
import type { ExpectedReturnSetting } from '../api/userDocumentSchema';
import type { AllocationEntry } from '../domain/allocation';
import type { ExpectedReturnRowInfo } from '../domain/expectedReturns';
import { customAccountLabel, summarizeFiTarget, type ProjectionResult } from '../domain/projection';
import { formatMoney } from '../utils/format';
import { EChart } from './EChart';
import { buildNetWorthChartOption } from './netWorthChartOption';
import { ProjectionControls } from './ProjectionControls';

interface NetWorthProjectionChartProps {
  projection: ProjectionResult;
  monthlyContribution: number;
  onMonthlyContributionChange: (value: number) => void;
  fiTarget: number;
  onFiTargetChange: (value: number) => void;
  activeAllocations: AllocationEntry[];
  allocationPercents: Record<string, number>;
  onAllocationPercentsChange: (next: Record<string, number>) => void;
  allocationTotal: number;
  returnInfoByKey: Record<string, ExpectedReturnRowInfo>;
  onExpectedReturnChange: (key: string, setting: ExpectedReturnSetting) => void;
}

export function NetWorthProjectionChart({
  projection,
  monthlyContribution,
  onMonthlyContributionChange,
  fiTarget,
  onFiTargetChange,
  activeAllocations,
  allocationPercents,
  onAllocationPercentsChange,
  allocationTotal,
  returnInfoByKey,
  onExpectedReturnChange,
}: NetWorthProjectionChartProps) {
  const option = useMemo(() => buildNetWorthChartOption(projection), [projection]);
  const fiSummary = useMemo(() => summarizeFiTarget(projection), [projection]);

  const lastPoint = projection.points[projection.points.length - 1];

  const fiStatus = projection.fiTargetHitDate
    ? `FI target hit in ${projection.fiTargetHitDate.slice(0, 4)}`
    : `FI target not reached in ${projection.years}y`;

  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" align="flex-start" mb="md">
        <div>
          <Title order={4}>Net Worth Projection</Title>
          <Text size="sm" c="dimmed">
            Projected net worth based on your latest snapshot and configured yields.
          </Text>
        </div>
        <Badge variant="light" color={projection.fiTargetHitDate ? 'teal' : 'gray'}>
          {fiStatus}
        </Badge>
      </Group>

      <ProjectionControls
        monthlyContribution={monthlyContribution}
        onMonthlyContributionChange={onMonthlyContributionChange}
        fiTarget={fiTarget}
        onFiTargetChange={onFiTargetChange}
        activeAllocations={activeAllocations}
        allocationPercents={allocationPercents}
        onAllocationPercentsChange={onAllocationPercentsChange}
        allocationTotal={allocationTotal}
        returnInfoByKey={returnInfoByKey}
        onExpectedReturnChange={onExpectedReturnChange}
      />

      <EChart option={option} height={380} />

      {fiSummary.reached && fiSummary.balances ? (
        <Alert color="teal" variant="light" title="FI target reached" mt="md">
          <Text size="sm">
            FI target reached by {fiSummary.hitYear} (
            {fiSummary.yearsFromNow === 0
              ? 'already reached today'
              : `${fiSummary.yearsFromNow} years from now`}
            ; {fiSummary.hitDate}).
          </Text>
          <Text size="sm" mt={4}>
            Expected portfolio value at that point:{' '}
            <Text component="span" fw={700}>
              {formatMoney(fiSummary.balances.totalNetWorth, projection.currency)}
            </Text>
          </Text>
          <List size="sm" withPadding mt={4}>
            {fiSummary.balances.brokerage > 0 && (
              <List.Item>
                Brokerage: {formatMoney(fiSummary.balances.brokerage, projection.currency)}
              </List.Item>
            )}
            {fiSummary.balances.fixedDeposit > 0 && (
              <List.Item>
                Fixed Deposit: {formatMoney(fiSummary.balances.fixedDeposit, projection.currency)}
              </List.Item>
            )}
            {fiSummary.balances.cash > 0 && (
              <List.Item>
                Cash: {formatMoney(fiSummary.balances.cash, projection.currency)}
              </List.Item>
            )}
            {Object.entries(fiSummary.balances.customByName).map(([name, balance]) =>
              balance > 0 ? (
                <List.Item key={name}>
                  {customAccountLabel(name)}: {formatMoney(balance, projection.currency)}
                </List.Item>
              ) : null,
            )}
          </List>
        </Alert>
      ) : (
        <Alert color="yellow" variant="light" title="FI target not reached" mt="md">
          The projected portfolio does not reach {formatMoney(projection.fiTarget, projection.currency)}{' '}
          within {projection.years} years{lastPoint ? ` (horizon ends ${lastPoint.date})` : ''}.
          Consider a higher monthly contribution, a longer horizon, or a lower FI target.
        </Alert>
      )}
    </Card>
  );
}
