import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Badge, Card, Group, List, NumberInput, Text, Title } from '@mantine/core';
import type { ReturnAssumptions } from '../api/userDocumentSchema';
import {
  summarizeFiTarget,
  type ContributionAllocationPercents,
  type ProjectionResult,
} from '../domain/projection';
import { EChart } from './EChart';
import { buildNetWorthChartOption, formatRatePercent, formatUsd } from './netWorthChartOption';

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

interface NumericFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max?: number;
  step: number;
  prefix?: string;
  suffix?: string;
  thousandSeparator?: string;
  decimalScale?: number;
  width: number;
}

/**
 * Mantine NumberInput wrapper that keeps a local draft while editing, so clearing
 * the field leaves it empty instead of snapping back to a leading `0`.
 */
function NumericField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  prefix,
  suffix,
  thousandSeparator,
  decimalScale,
  width,
}: NumericFieldProps) {
  const [draft, setDraft] = useState<number | string>(value);
  const lastEmittedRef = useRef(value);

  useEffect(() => {
    // Sync only external changes; never fight the user's in-progress typing.
    if (value !== lastEmittedRef.current) {
      setDraft(value);
      lastEmittedRef.current = value;
    }
  }, [value]);

  return (
    <NumberInput
      label={label}
      value={draft}
      onChange={(next) => {
        setDraft(next);
        const numeric = typeof next === 'number' ? next : 0;
        lastEmittedRef.current = numeric;
        onChange(numeric);
      }}
      onBlur={() => {
        if (draft === '') {
          setDraft(0);
          lastEmittedRef.current = 0;
        }
      }}
      min={min}
      max={max}
      step={step}
      prefix={prefix}
      suffix={suffix}
      thousandSeparator={thousandSeparator}
      decimalScale={decimalScale}
      allowNegative={false}
      w={width}
    />
  );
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

  const allocationIsValid = allocationTotal === 100;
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

      <Group gap="sm" align="flex-end" wrap="wrap" mb="md">
        <NumericField
          label="Monthly contribution"
          prefix="$"
          thousandSeparator=","
          decimalScale={0}
          min={0}
          step={100}
          width={170}
          value={monthlyContribution}
          onChange={onMonthlyContributionChange}
        />
        <NumericField
          label="FI target"
          prefix="$"
          thousandSeparator=","
          decimalScale={0}
          min={0}
          step={50000}
          width={170}
          value={fiTarget}
          onChange={onFiTargetChange}
        />
        <NumericField
          label="Brokerage"
          suffix="%"
          decimalScale={0}
          min={0}
          max={100}
          step={5}
          width={110}
          value={allocationPercents.brokerage}
          onChange={(brokerage) =>
            onAllocationPercentsChange({ ...allocationPercents, brokerage })
          }
        />
        <NumericField
          label="Fixed Deposit"
          suffix="%"
          decimalScale={0}
          min={0}
          max={100}
          step={5}
          width={110}
          value={allocationPercents.fixedDeposit}
          onChange={(fixedDeposit) =>
            onAllocationPercentsChange({ ...allocationPercents, fixedDeposit })
          }
        />
        <NumericField
          label="Cash"
          suffix="%"
          decimalScale={0}
          min={0}
          max={100}
          step={5}
          width={110}
          value={allocationPercents.cash}
          onChange={(cash) => onAllocationPercentsChange({ ...allocationPercents, cash })}
        />
        {!allocationIsValid && (
          <Badge color="yellow" variant="light" mb={6}>
            Split total: {allocationTotal}% (must equal 100%)
          </Badge>
        )}
      </Group>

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
              {formatUsd(fiSummary.balances.totalNetWorth)}
            </Text>
          </Text>
          <List size="sm" withPadding mt={4}>
            <List.Item>Brokerage: {formatUsd(fiSummary.balances.brokerage)}</List.Item>
            <List.Item>Fixed Deposit: {formatUsd(fiSummary.balances.fixedDeposit)}</List.Item>
            <List.Item>Cash: {formatUsd(fiSummary.balances.cash)}</List.Item>
          </List>
        </Alert>
      ) : (
        <Alert color="yellow" variant="light" title="FI target not reached" mt="md">
          The projected portfolio does not reach {formatUsd(projection.fiTarget)} within{' '}
          {projection.years} years{lastPoint ? ` (horizon ends ${lastPoint.date})` : ''}. Consider
          a higher monthly contribution, a longer horizon, or a lower FI target.
        </Alert>
      )}
    </Card>
  );
}
