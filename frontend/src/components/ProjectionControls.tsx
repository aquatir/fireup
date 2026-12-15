import { useEffect, useRef, useState } from 'react';
import { Badge, Group, NumberInput } from '@mantine/core';
import type { ContributionAllocationPercents } from '../domain/projection';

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

export interface ProjectionControlsProps {
  monthlyContribution: number;
  onMonthlyContributionChange: (value: number) => void;
  fiTarget: number;
  onFiTargetChange: (value: number) => void;
  allocationPercents: ContributionAllocationPercents;
  onAllocationPercentsChange: (allocation: ContributionAllocationPercents) => void;
  allocationTotal: number;
}

export function ProjectionControls({
  monthlyContribution,
  onMonthlyContributionChange,
  fiTarget,
  onFiTargetChange,
  allocationPercents,
  onAllocationPercentsChange,
  allocationTotal,
}: ProjectionControlsProps) {
  const allocationIsValid = allocationTotal === 100;

  return (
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
        onChange={(brokerage) => onAllocationPercentsChange({ ...allocationPercents, brokerage })}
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
  );
}
