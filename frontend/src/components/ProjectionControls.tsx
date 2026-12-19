import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Group, NumberInput, Paper, Stack, Text, Tooltip } from '@mantine/core';
import {
  MAX_ANNUAL_RATE_PERCENT,
  MIN_ANNUAL_RATE_PERCENT,
  type ExpectedReturnSetting,
  type ReturnMode,
} from '../api/userDocumentSchema';
import type { AllocationEntry } from '../domain/allocation';
import type { ExpectedReturnRowInfo } from '../domain/expectedReturns';
import { percentToRateString } from '../domain/snapshotDraft';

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
  syncKey?: string;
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
  syncKey,
}: NumericFieldProps) {
  const [draft, setDraft] = useState<number | string>(value);
  const lastEmittedRef = useRef(value);
  const lastSyncKeyRef = useRef(syncKey);

  useEffect(() => {
    // Sync external changes or explicit sync-key changes; never fight in-progress typing.
    if (value !== lastEmittedRef.current || syncKey !== lastSyncKeyRef.current) {
      setDraft(value);
      lastEmittedRef.current = value;
      lastSyncKeyRef.current = syncKey;
    }
  }, [value, syncKey]);

  return (
    <NumberInput
      label={label}
      value={draft}
      onChange={(next) => {
        if (
          next === '' &&
          typeof draft === 'string' &&
          (draft.trim() === '-' || draft.trim() === '.' || draft.trim() === '-.')
        ) {
          setDraft(value);
          lastEmittedRef.current = value;
          return;
        }
        setDraft(next);
        if (next === '') {
          lastEmittedRef.current = 0;
          onChange(0);
          return;
        }
        if (typeof next === 'string') {
          const trimmed = next.trim();
          if (trimmed === '-' || trimmed === '.' || trimmed === '-.') {
            return;
          }
          const parsed = Number(trimmed);
          if (!Number.isFinite(parsed)) {
            return;
          }
          lastEmittedRef.current = parsed;
          onChange(parsed);
          return;
        }
        if (Number.isFinite(next)) {
          lastEmittedRef.current = next;
          onChange(next);
        }
      }}
      onBlur={() => {
        if (draft === '') {
          setDraft(0);
          lastEmittedRef.current = 0;
        } else if (typeof draft === 'string' && !Number.isFinite(Number(draft.trim()))) {
          setDraft(value);
          lastEmittedRef.current = value;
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
            const editableInfo = info && info.kind !== 'readonly' ? info : null;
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

                  {editableInfo && (
                    <Group gap="sm" align="flex-end" wrap="wrap">
                      {editableInfo.kind === 'ticker' && (
                        <Group gap={4} align="flex-end" pb={2}>
                          {TICKER_PRESETS.map((preset) => {
                            const presetRate = formatRatePercent(
                              editableInfo.latestReturn?.[preset.returnKey],
                            );
                            return (
                              <Button
                                key={preset.mode}
                                size="xs"
                                variant={editableInfo.mode === preset.mode ? 'filled' : 'default'}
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
                        min={MIN_ANNUAL_RATE_PERCENT}
                        max={MAX_ANNUAL_RATE_PERCENT}
                        step={0.5}
                        allowNegative
                        width={130}
                        syncKey={
                          editableInfo.kind === 'ticker'
                            ? `${editableInfo.ticker}:${editableInfo.mode}`
                            : editableInfo.kind
                        }
                        value={Number((editableInfo.effectiveRate * 100).toFixed(2))}
                        onChange={(percent) =>
                          onExpectedReturnChange(allocation.key, {
                            mode: 'custom',
                            annualRate: percentToRateString(percent),
                          })
                        }
                      />

                      {editableInfo.kind === 'ticker' && editableInfo.warning && (
                        <Tooltip label={editableInfo.warning} withArrow multiline w={280}>
                          <Badge
                            color="yellow"
                            variant="light"
                            size="sm"
                            mb={6}
                            style={{ cursor: 'help' }}
                            aria-label={editableInfo.warning}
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
