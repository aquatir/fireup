import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Group, NumberInput, Paper, Stack, Text, Tooltip } from '@mantine/core';
import type { ExpectedReturnSetting, ReturnMode } from '../api/userDocumentSchema';
import type { AllocationEntry } from '../domain/allocation';
import type { ExpectedReturnRowInfo } from '../domain/expectedReturns';
import { numericValue, percentToRateString } from '../domain/snapshotDraft';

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
  allowNegative?: boolean;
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
  allowNegative = false,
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
      allowNegative={allowNegative}
      w={width}
    />
  );
}

const TICKER_PRESETS: Array<{
  mode: Exclude<ReturnMode, 'custom'>;
  label: string;
  returnKey: 'return30y' | 'return10y' | 'returnFullTime';
}> = [
  { mode: '30y', label: '30y', returnKey: 'return30y' },
  { mode: '10y', label: '10y', returnKey: 'return10y' },
  { mode: 'allTime', label: 'All-time', returnKey: 'returnFullTime' },
];

function formatRatePercent(rate: number | null | undefined): string | null {
  if (rate == null || !Number.isFinite(rate)) {
    return null;
  }
  return `${Number((rate * 100).toFixed(2))}%`;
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
  returnInfoByKey: Record<string, ExpectedReturnRowInfo>;
  onExpectedReturnChange: (key: string, setting: ExpectedReturnSetting) => void;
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
  returnInfoByKey,
  onExpectedReturnChange,
}: ProjectionControlsProps) {
  const showSplitWarning = activeAllocations.length > 0 && allocationTotal !== 100;

  return (
    <>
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
        {showSplitWarning && (
          <Badge color="yellow" variant="light" mb={6}>
            Split total: {allocationTotal}% (must equal 100%)
          </Badge>
        )}
      </Group>

      {activeAllocations.length > 0 && (
        <Stack gap="xs" mb="md">
          {activeAllocations.map((allocation) => {
            const info = returnInfoByKey[allocation.key];
            return (
              <Paper key={allocation.key} withBorder p="xs" radius="sm">
                <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
                  <Group gap="sm" align="flex-end" wrap="wrap">
                    <Text fw={600} size="sm" miw={140} pb={6}>
                      {allocation.label}
                    </Text>
                    <NumericField
                      label="Allocation"
                      suffix="%"
                      decimalScale={0}
                      min={0}
                      max={100}
                      step={5}
                      width={110}
                      value={allocationPercents[allocation.key] ?? 0}
                      onChange={(value) =>
                        onAllocationPercentsChange({
                          ...allocationPercents,
                          [allocation.key]: value,
                        })
                      }
                    />
                  </Group>

                  {info?.editableReturn && (
                    <Group gap="sm" align="flex-end" wrap="wrap">
                      {info.ticker && (
                        <Group gap={4} align="flex-end" pb={2}>
                          {TICKER_PRESETS.map((preset) => {
                            const presetRate = formatRatePercent(
                              info.latestReturn?.[preset.returnKey],
                            );
                            return (
                              <Button
                                key={preset.mode}
                                size="xs"
                                variant={info.mode === preset.mode ? 'filled' : 'default'}
                                color="teal"
                                onClick={() =>
                                  onExpectedReturnChange(allocation.key, { mode: preset.mode })
                                }
                              >
                                {presetRate ? `${preset.label} (${presetRate})` : preset.label}
                              </Button>
                            );
                          })}
                        </Group>
                      )}

                      <NumericField
                        label="Expected return"
                        suffix="%"
                        decimalScale={2}
                        min={-100}
                        max={100}
                        step={0.5}
                        allowNegative
                        width={130}
                        value={Number((info.effectiveRate * 100).toFixed(2))}
                        onChange={(percent) =>
                          onExpectedReturnChange(allocation.key, {
                            mode: 'custom',
                            annualRate: percentToRateString(percent),
                          })
                        }
                      />

                      {info.warning && (
                        <Tooltip label={info.warning} withArrow multiline w={280}>
                          <Badge
                            color="yellow"
                            variant="light"
                            size="sm"
                            mb={6}
                            style={{ cursor: 'help' }}
                            aria-label={info.warning}
                          >
                            !
                          </Badge>
                        </Tooltip>
                      )}
                    </Group>
                  )}
                </Group>
              </Paper>
            );
          })}
        </Stack>
      )}
    </>
  );
}
