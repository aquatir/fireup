import { useMemo, useState } from 'react';
import type {
  ExpectedReturnSetting,
  PortfolioSnapshot,
  ProjectionSettings,
} from '../api/userDocumentSchema';
import {
  allocationTotalPercent,
  buildAllocationEntries,
  defaultAllocationPercents,
  toMonthlyContributions,
  type AllocationEntry,
} from '../domain/allocation';
import { DEFAULT_FI_TARGET, type MonthlyContributions } from '../domain/projection';
import { toMoneyString } from '../domain/snapshotDraft';
import { usePortfolioStore } from '../store/usePortfolioStore';

interface AllocationState {
  signature: string;
  percents: Record<string, number>;
  validPercents: Record<string, number>;
}

function matchingSavedAllocations(
  activeAllocations: AllocationEntry[],
  saved: Record<string, number> | undefined,
): Record<string, number> | null {
  if (!saved) {
    return null;
  }
  const activeKeys = activeAllocations.map((entry) => entry.key).sort();
  const savedKeys = Object.keys(saved).sort();
  if (
    activeKeys.length !== savedKeys.length ||
    activeKeys.some((key, index) => key !== savedKeys[index])
  ) {
    return null;
  }
  const percents: Record<string, number> = {};
  for (const entry of activeAllocations) {
    percents[entry.key] = saved[entry.key] ?? 0;
  }
  return percents;
}

export interface ProjectionSettingsHook {
  monthlyContribution: number;
  fiTarget: number;
  activeAllocations: AllocationEntry[];
  allocationPercents: Record<string, number>;
  allocationTotal: number;
  monthlyContributions: MonthlyContributions;
  expectedReturns: Record<string, ExpectedReturnSetting>;
  handleMonthlyContributionChange: (value: number) => void;
  handleFiTargetChange: (value: number) => void;
  handleAllocationPercentsChange: (next: Record<string, number>) => void;
  handleExpectedReturnChange: (key: string, setting: ExpectedReturnSetting) => void;
}

export function useProjectionSettings(
  latestSnapshot: PortfolioSnapshot | null,
): ProjectionSettingsHook {
  const savedSettings = usePortfolioStore((s) => s.document.projectionSettings);
  const updateProjectionSettings = usePortfolioStore((s) => s.updateProjectionSettings);

  const [monthlyContribution, setMonthlyContribution] = useState(() => {
    const saved = savedSettings?.monthlyContribution;
    return saved != null ? Number(saved) : 0;
  });
  const [fiTarget, setFiTarget] = useState(() => {
    const saved = savedSettings?.fiTarget;
    return saved != null ? Number(saved) : DEFAULT_FI_TARGET;
  });
  const [expectedReturns, setExpectedReturns] = useState<Record<string, ExpectedReturnSetting>>(
    () => savedSettings?.expectedReturns ?? {},
  );

  const activeAllocations = useMemo(
    () => buildAllocationEntries(latestSnapshot),
    [latestSnapshot],
  );
  const allocationSignature = JSON.stringify(activeAllocations.map((entry) => entry.key));
  const defaultsForAllocations = useMemo(
    () => defaultAllocationPercents(activeAllocations),
    [activeAllocations],
  );
  const [allocationState, setAllocationState] = useState<AllocationState>(() => {
    const saved = matchingSavedAllocations(
      activeAllocations,
      savedSettings?.allocations ?? undefined,
    );
    const percents = saved ?? defaultsForAllocations;
    const total = allocationTotalPercent(percents, activeAllocations);
    return {
      signature: allocationSignature,
      percents,
      validPercents: total === 100 ? percents : defaultsForAllocations,
    };
  });
  const effectiveAllocation = useMemo<AllocationState>(() => {
    if (allocationState.signature === allocationSignature) {
      return allocationState;
    }
    const saved = matchingSavedAllocations(
      activeAllocations,
      savedSettings?.allocations ?? undefined,
    );
    const percents = saved ?? defaultsForAllocations;
    const total = allocationTotalPercent(percents, activeAllocations);
    return {
      signature: allocationSignature,
      percents,
      validPercents: total === 100 ? percents : defaultsForAllocations,
    };
  }, [
    allocationState,
    allocationSignature,
    defaultsForAllocations,
    activeAllocations,
    savedSettings,
  ]);

  const allocationTotal = allocationTotalPercent(
    effectiveAllocation.percents,
    activeAllocations,
  );

  const monthlyContributions = useMemo(
    () =>
      toMonthlyContributions(
        monthlyContribution,
        effectiveAllocation.validPercents,
        activeAllocations,
      ),
    [monthlyContribution, effectiveAllocation.validPercents, activeAllocations],
  );

  const pruneExpectedReturns = (
    map: Record<string, ExpectedReturnSetting>,
  ): Record<string, ExpectedReturnSetting> => {
    const activeKeys = new Set(activeAllocations.map((entry) => entry.key));
    return Object.fromEntries(Object.entries(map).filter(([key]) => activeKeys.has(key)));
  };

  const persistProjectionSettings = (
    nextMonthlyContribution: number,
    nextFiTarget: number,
    nextPercents: Record<string, number>,
    nextExpectedReturns: Record<string, ExpectedReturnSetting> = expectedReturns,
  ) => {
    const allocations: Record<string, number> = {};
    for (const entry of activeAllocations) {
      const percent = nextPercents[entry.key] ?? 0;
      allocations[entry.key] = Math.max(0, Math.min(100, Math.round(percent)));
    }
    const nextSettings: ProjectionSettings = {
      monthlyContribution: toMoneyString(nextMonthlyContribution),
      fiTarget: toMoneyString(nextFiTarget),
      allocations,
      expectedReturns: pruneExpectedReturns(nextExpectedReturns),
    };
    updateProjectionSettings(nextSettings);
  };

  const handleMonthlyContributionChange = (value: number) => {
    setMonthlyContribution(value);
    persistProjectionSettings(value, fiTarget, effectiveAllocation.validPercents);
  };

  const handleFiTargetChange = (value: number) => {
    setFiTarget(value);
    persistProjectionSettings(monthlyContribution, value, effectiveAllocation.validPercents);
  };

  const handleAllocationPercentsChange = (next: Record<string, number>) => {
    const normalized: Record<string, number> = {};
    for (const entry of activeAllocations) {
      normalized[entry.key] = next[entry.key] ?? 0;
    }
    const total = allocationTotalPercent(normalized, activeAllocations);
    setAllocationState((current) => {
      const base = current.signature === allocationSignature ? current : effectiveAllocation;
      return {
        signature: allocationSignature,
        percents: normalized,
        validPercents: total === 100 ? normalized : base.validPercents,
      };
    });
    if (total === 100) {
      persistProjectionSettings(monthlyContribution, fiTarget, normalized);
    }
  };

  const handleExpectedReturnChange = (key: string, setting: ExpectedReturnSetting) => {
    const next = pruneExpectedReturns({ ...expectedReturns, [key]: setting });
    setExpectedReturns(next);
    persistProjectionSettings(
      monthlyContribution,
      fiTarget,
      effectiveAllocation.validPercents,
      next,
    );
  };

  return {
    monthlyContribution,
    fiTarget,
    activeAllocations,
    allocationPercents: effectiveAllocation.percents,
    allocationTotal,
    monthlyContributions,
    expectedReturns,
    handleMonthlyContributionChange,
    handleFiTargetChange,
    handleAllocationPercentsChange,
    handleExpectedReturnChange,
  };
}
