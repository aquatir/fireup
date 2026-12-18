import { useEffect, useRef, useState } from 'react';
import { Badge, Group, NumberInput } from '@mantine/core';
import type { AllocationEntry } from '../domain/allocation';
import { numericValue } from '../domain/snapshotDraft';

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
        const numeric = numericValue(next);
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
  activeAllocations: AllocationEntry[];
  allocationPercents: Record<string, number>;
  onAllocationPercentsChange: (next: Record<string, number>) => void;
  allocationTotal: number;
}

export function ProjectionControls({
  monthlyContribution,
  onMonthlyContributionChange,
  fiTarget,
  onFiTargetChange,
  activeAllocations,
  allocationPercents,
  onAllocationPercentsChange,
  allocationTotal,
}: ProjectionControlsProps) {
  const showSplitWarning = activeAllocations.length > 0 && allocationTotal !== 100;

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
      {activeAllocations.map((allocation) => (
        <NumericField
          key={allocation.key}
          label={`${allocation.label} %`}
          suffix="%"
          decimalScale={0}
          min={0}
          max={100}
          step={5}
          width={120}
          value={allocationPercents[allocation.key] ?? 0}
          onChange={(value) =>
            onAllocationPercentsChange({ ...allocationPercents, [allocation.key]: value })
          }
        />
      ))}
      {showSplitWarning && (
        <Badge color="yellow" variant="light" mb={6}>
          Split total: {allocationTotal}% (must equal 100%)
        </Badge>
      )}
    </Group>
  );
}
