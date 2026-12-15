import { useMemo } from 'react';
import { Alert, Badge, Card, Group, List, Text, Title } from '@mantine/core';
import type { ReturnAssumptions } from '../api/userDocumentSchema';
import {
  summarizeFiTarget,
  type ContributionAllocationPercents,
  type ProjectionResult,
} from '../domain/projection';
import { formatMoney, formatRatePercent } from '../utils/format';
import { EChart } from './EChart';
import { buildNetWorthChartOption } from './netWorthChartOption';
import { ProjectionControls } from './ProjectionControls';

interface NetWorthProjectionChartProps {
  projection: ProjectionResult;
  assumptions: ReturnAssumptions;
  monthlyContribution: number;
  onMonthlyContributionChange: (value: number) => void;
  fiTarget: number;
  onFiTargetChange: (value: number) => void;
  allocationPercents: ContributionAllocationPercents;
  onAllocationPercentsChange: (allocation: ContributionAllocationPercents) => void;
  allocationTotal: number;
}

export function NetWorthProjectionChart({
  projection,
  assumptions,
  monthlyContribution,
  onMonthlyContributionChange,
  fiTarget,
  onFiTargetChange,
  allocationPercents,
  onAllocationPercentsChange,
  allocationTotal,
}: NetWorthProjectionChartProps) {
  const option = useMemo(() => buildNetWorthChartOption(projection), [projection]);
  const fiSummary = useMemo(() => summarizeFiTarget(projection), [projection]);

  const activeSplit = projection.contributionAllocation;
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
            Computed locally in your browser &mdash; no financial data leaves this device.
            User-entered snapshots, then assumed annual returns: Brokerage{' '}
            {formatRatePercent(assumptions.brokerageAnnualReturn)} &middot; Fixed Deposit{' '}
            {formatRatePercent(assumptions.fixedDepositAnnualReturn)} &middot; Cash{' '}
            {formatRatePercent(assumptions.cashAnnualReturn)}. Contribution split: Brokerage{' '}
            {Math.round(activeSplit.brokerage * 100)}% &middot; Fixed Deposit{' '}
            {Math.round(activeSplit.fixedDeposit * 100)}% &middot; Cash{' '}
            {Math.round(activeSplit.cash * 100)}%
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
        allocationPercents={allocationPercents}
        onAllocationPercentsChange={onAllocationPercentsChange}
        allocationTotal={allocationTotal}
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
            <List.Item>
              Brokerage: {formatMoney(fiSummary.balances.brokerage, projection.currency)}
            </List.Item>
            <List.Item>
              Fixed Deposit: {formatMoney(fiSummary.balances.fixedDeposit, projection.currency)}
            </List.Item>
            <List.Item>Cash: {formatMoney(fiSummary.balances.cash, projection.currency)}</List.Item>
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
