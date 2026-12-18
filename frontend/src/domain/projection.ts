import type { PortfolioSnapshot, ReturnAssumptions, UserDocument } from '../api/userDocumentSchema';

export interface ProjectionPoint {
  date: string;
  isProjected: boolean;
  brokerage: number;
  fixedDeposit: number;
  cash: number;
  custom: number;
  customByName: Record<string, number>;
  totalNetWorth: number;
}

/** Fractions of the monthly contribution routed to each bucket (must sum to 1). */
export interface ContributionAllocation {
  brokerage: number;
  fixedDeposit: number;
  cash: number;
}

/** Direct monthly dollar contributions routed into each bucket. */
export interface MonthlyContributions {
  brokerage: number;
  fixedDeposit: number;
  cash: number;
  custom: number;
  /** Optional per-Custom-account monthly contributions keyed by account name. */
  customMonthlyContributions?: Record<string, number>;
}

export const ZERO_MONTHLY_CONTRIBUTIONS: MonthlyContributions = {
  brokerage: 0,
  fixedDeposit: 0,
  cash: 0,
  custom: 0,
};

export interface ProjectionOptions {
  years?: number;
  monthlyContribution?: number;
  fiTarget?: number;
  contributionAllocation?: ContributionAllocation;
  monthlyContributions?: MonthlyContributions;
}

export interface ProjectionResult {
  currency: UserDocument['currency'];
  projectionStartDate: string;
  years: number;
  fiTarget: number;
  fiTargetHitDate: string | null;
  contributionAllocation: ContributionAllocation;
  points: ProjectionPoint[];
}

export interface FiTargetSummary {
  fiTarget: number;
  reached: boolean;
  hitDate: string | null;
  hitYear: number | null;
  yearsFromNow: number | null;
  balances: {
    brokerage: number;
    fixedDeposit: number;
    cash: number;
    custom: number;
    customByName: Record<string, number>;
    totalNetWorth: number;
  } | null;
}

export function customAccountLabel(name: string): string {
  return `Custom - ${name}`;
}

export const DEFAULT_PROJECTION_YEARS = 30;
export const DEFAULT_MONTHLY_CONTRIBUTION = 2500;
export const DEFAULT_FI_TARGET = 1_500_000;

/** Default strategy: most of the contribution goes to the brokerage bucket. */
export const DEFAULT_CONTRIBUTION_ALLOCATION: ContributionAllocation = {
  brokerage: 0.7,
  fixedDeposit: 0.2,
  cash: 0.1,
};

const MAX_YEARS = 100;
const ALLOCATION_TOLERANCE = 1e-9;

const round2 = (value: number): number => Math.round(value * 100) / 100;

function addYears(isoDate: string, years: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC((year ?? 0) + years, (month ?? 1) - 1, day ?? 1));
  return date.toISOString().slice(0, 10);
}

/** Whole calendar years between two ISO dates (negative values are clamped to 0). */
function yearsBetween(fromIso: string, toIso: string): number {
  const [fromYear, fromMonth, fromDay] = fromIso.split('-').map(Number);
  const [toYear, toMonth, toDay] = toIso.split('-').map(Number);
  let years = (toYear ?? 0) - (fromYear ?? 0);
  if ((toMonth ?? 1) < (fromMonth ?? 1) || ((toMonth ?? 1) === (fromMonth ?? 1) && (toDay ?? 1) < (fromDay ?? 1))) {
    years -= 1;
  }
  return Math.max(0, years);
}

/** Snapshots sorted oldest-to-newest, so ordering never depends on document storage order. */
function sortedSnapshotsOf(document: UserDocument): UserDocument['snapshots'] {
  return [...document.snapshots].sort((a, b) => a.date.localeCompare(b.date));
}

/** The most recent user-entered snapshot, regardless of the order it is stored in. */
export function getLatestSnapshot(document: UserDocument): PortfolioSnapshot {
  const sortedSnapshots = sortedSnapshotsOf(document);
  const latest = sortedSnapshots[sortedSnapshots.length - 1];
  if (!latest) {
    throw new RangeError('document must contain at least one snapshot');
  }
  return latest;
}

/** The most recent user-entered snapshot, or `null` when the document has none yet. */
export function getLatestSnapshotOrNull(document: UserDocument): PortfolioSnapshot | null {
  const sortedSnapshots = sortedSnapshotsOf(document);
  return sortedSnapshots[sortedSnapshots.length - 1] ?? null;
}

export interface BucketBalances {
  brokerage: number;
  fixedDeposit: number;
  cash: number;
  custom: number;
}

export function aggregateSnapshot(snapshot: UserDocument['snapshots'][number]): BucketBalances {
  const buckets: BucketBalances = { brokerage: 0, fixedDeposit: 0, cash: 0, custom: 0 };
  for (const account of snapshot.accounts) {
    switch (account.type) {
      case 'Brokerage':
        buckets.brokerage += Number(account.balance);
        break;
      case 'FixedDeposit':
        buckets.fixedDeposit += Number(account.principal);
        break;
      case 'Cash':
        buckets.cash += Number(account.balance);
        break;
      case 'Custom':
        buckets.custom += Number(account.balance);
        break;
    }
  }
  return {
    brokerage: round2(buckets.brokerage),
    fixedDeposit: round2(buckets.fixedDeposit),
    cash: round2(buckets.cash),
    custom: round2(buckets.custom),
  };
}

function aggregateCustomByName(
  snapshot: UserDocument['snapshots'][number],
): Record<string, number> {
  const sums: Record<string, number> = {};
  for (const account of snapshot.accounts) {
    if (account.type !== 'Custom') {
      continue;
    }
    const name = account.name.trim() || 'Custom';
    sums[name] = (sums[name] ?? 0) + Number(account.balance);
  }
  const byName: Record<string, number> = {};
  for (const [name, balance] of Object.entries(sums)) {
    byName[name] = round2(balance);
  }
  return byName;
}

function toPoint(
  buckets: BucketBalances,
  date: string,
  isProjected: boolean,
  customByName: Record<string, number> = {},
): ProjectionPoint {
  return {
    date,
    isProjected,
    brokerage: buckets.brokerage,
    fixedDeposit: buckets.fixedDeposit,
    cash: buckets.cash,
    custom: buckets.custom,
    customByName,
    totalNetWorth: round2(
      buckets.brokerage + buckets.fixedDeposit + buckets.cash + buckets.custom,
    ),
  };
}

/** End-of-month compounding of a balance with a fixed monthly contribution. */
function compoundMonths(
  balance: number,
  annualRate: number,
  monthlyContribution: number,
  months: number,
): number {
  const monthlyRate = Math.pow(1 + annualRate, 1 / 12) - 1;
  let result = balance;
  for (let month = 0; month < months; month += 1) {
    result = result * (1 + monthlyRate) + monthlyContribution;
  }
  return result;
}

interface RatePosition {
  balance: number;
  annualRate: number;
}

interface BucketProjectionState {
  positions: RatePosition[];
  contributionBalance: number;
  contributionRate: number;
}

function weightedAverageRate(positions: RatePosition[], fallbackRate: number): number {
  if (positions.length === 0) {
    return fallbackRate;
  }
  const totalBalance = positions.reduce((sum, position) => sum + position.balance, 0);
  if (totalBalance <= 0) {
    return positions[0]!.annualRate;
  }
  return (
    positions.reduce((sum, position) => sum + position.annualRate * position.balance, 0) /
    totalBalance
  );
}

function createBucketState(
  positions: RatePosition[],
  fallbackContributionRate: number,
  initialBucketBalance: number,
): BucketProjectionState {
  const firstRate = positions[0]?.annualRate;
  const uniformRate =
    positions.length > 0 && positions.every((position) => position.annualRate === firstRate);
  const normalizedPositions: RatePosition[] =
    uniformRate && firstRate !== undefined
      ? [{ balance: initialBucketBalance, annualRate: firstRate }]
      : positions;
  return {
    positions: normalizedPositions,
    contributionBalance: 0,
    contributionRate: weightedAverageRate(normalizedPositions, fallbackContributionRate),
  };
}

function stepBucket(
  state: BucketProjectionState,
  monthlyContribution: number,
  months: number,
): BucketProjectionState {
  const allRatesEqual =
    state.positions.length > 0 &&
    state.positions.every((position) => position.annualRate === state.contributionRate);
  if (allRatesEqual) {
    const combined =
      state.positions.reduce((sum, position) => sum + position.balance, 0) +
      state.contributionBalance;
    const stepped = compoundMonths(
      combined,
      state.contributionRate,
      monthlyContribution,
      months,
    );
    return {
      positions: [{ balance: stepped, annualRate: state.contributionRate }],
      contributionBalance: 0,
      contributionRate: state.contributionRate,
    };
  }
  return {
    positions: state.positions.map((position) => ({
      balance: compoundMonths(position.balance, position.annualRate, 0, months),
      annualRate: position.annualRate,
    })),
    contributionBalance: compoundMonths(
      state.contributionBalance,
      state.contributionRate,
      monthlyContribution,
      months,
    ),
    contributionRate: state.contributionRate,
  };
}

function bucketTotal(state: BucketProjectionState): number {
  return (
    state.positions.reduce((sum, position) => sum + position.balance, 0) +
    state.contributionBalance
  );
}

function validateAllocation(allocation: ContributionAllocation): void {
  const { brokerage, fixedDeposit, cash } = allocation;
  if (
    !Number.isFinite(brokerage) ||
    !Number.isFinite(fixedDeposit) ||
    !Number.isFinite(cash) ||
    brokerage < 0 ||
    fixedDeposit < 0 ||
    cash < 0
  ) {
    throw new RangeError('contributionAllocation fractions must be non-negative numbers');
  }
  if (Math.abs(brokerage + fixedDeposit + cash - 1) > ALLOCATION_TOLERANCE) {
    throw new RangeError('contributionAllocation fractions must sum to 1');
  }
}

function validateMonthlyContributions(contributions: MonthlyContributions): void {
  const values = [
    contributions.brokerage,
    contributions.fixedDeposit,
    contributions.cash,
    contributions.custom,
    ...Object.values(contributions.customMonthlyContributions ?? {}),
  ];
  for (const value of values) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError('monthlyContributions must be non-negative numbers');
    }
  }
}

/**
 * Deterministic net worth projection computed entirely in the browser.
 *
 * Historical snapshots are user-entered facts (`isProjected: false`). Everything after the
 * last snapshot is projection territory (`isProjected: true`), driven purely by the document's
 * assumed annual returns plus editable monthly contributions added at the end of every month.
 */
export function projectNetWorth(
  document: UserDocument,
  options: ProjectionOptions = {},
): ProjectionResult {
  const years = options.years ?? DEFAULT_PROJECTION_YEARS;
  const monthlyContribution = options.monthlyContribution ?? DEFAULT_MONTHLY_CONTRIBUTION;
  const fiTarget = options.fiTarget ?? DEFAULT_FI_TARGET;
  const contributionAllocation = options.contributionAllocation ?? DEFAULT_CONTRIBUTION_ALLOCATION;
  const monthlyContributions = options.monthlyContributions;

  if (!Number.isInteger(years) || years < 1 || years > MAX_YEARS) {
    throw new RangeError(`years must be between 1 and ${MAX_YEARS}`);
  }
  if (!Number.isFinite(monthlyContribution) || monthlyContribution < 0) {
    throw new RangeError('monthlyContribution must be a non-negative number');
  }
  validateAllocation(contributionAllocation);
  if (monthlyContributions) {
    validateMonthlyContributions(monthlyContributions);
  }
  const brokerageMonthlyContribution = monthlyContributions
    ? monthlyContributions.brokerage
    : monthlyContribution * contributionAllocation.brokerage;
  const fixedDepositMonthlyContribution = monthlyContributions
    ? monthlyContributions.fixedDeposit
    : monthlyContribution * contributionAllocation.fixedDeposit;
  const cashMonthlyContribution = monthlyContributions
    ? monthlyContributions.cash
    : monthlyContribution * contributionAllocation.cash;
  const explicitCustomContributions = monthlyContributions?.customMonthlyContributions;
  const legacyCustomMonthlyContribution = monthlyContributions ? monthlyContributions.custom : 0;

  const sortedSnapshots = sortedSnapshotsOf(document);
  if (sortedSnapshots.length === 0) {
    throw new RangeError('document must contain at least one snapshot');
  }

  const points: ProjectionPoint[] = sortedSnapshots.map((snapshot) =>
    toPoint(
      aggregateSnapshot(snapshot),
      snapshot.date,
      false,
      aggregateCustomByName(snapshot),
    ),
  );

  const latestSnapshot = sortedSnapshots[sortedSnapshots.length - 1]!;
  const projectionStartDate = latestSnapshot.date;
  const assumptions: ReturnAssumptions = document.assumptions;
  const latestBuckets = aggregateSnapshot(latestSnapshot);

  const fixedDepositPositions: RatePosition[] = [];
  const cashPositions: RatePosition[] = [];
  const customNameOrder: string[] = [];
  const customPositionsByName = new Map<string, RatePosition[]>();
  const customBalanceByName = new Map<string, number>();
  for (const account of latestSnapshot.accounts) {
    switch (account.type) {
      case 'Brokerage':
        break;
      case 'FixedDeposit':
        fixedDepositPositions.push({
          balance: Number(account.principal),
          annualRate: Number(account.annualRate),
        });
        break;
      case 'Cash':
        cashPositions.push({
          balance: Number(account.balance),
          annualRate: Number(account.annualRate ?? assumptions.cashAnnualReturn),
        });
        break;
      case 'Custom': {
        const name = account.name.trim() || 'Custom';
        let positions = customPositionsByName.get(name);
        if (!positions) {
          positions = [];
          customPositionsByName.set(name, positions);
          customNameOrder.push(name);
          customBalanceByName.set(name, 0);
        }
        const balance = Number(account.balance);
        positions.push({
          balance,
          annualRate: Number(account.annualRate),
        });
        customBalanceByName.set(name, (customBalanceByName.get(name) ?? 0) + balance);
        break;
      }
    }
  }

  let brokerage = latestBuckets.brokerage;
  let fixedDepositState = createBucketState(
    fixedDepositPositions,
    Number(assumptions.fixedDepositAnnualReturn),
    latestBuckets.fixedDeposit,
  );
  let cashState = createBucketState(
    cashPositions,
    Number(assumptions.cashAnnualReturn),
    latestBuckets.cash,
  );

  const customStates = new Map<string, BucketProjectionState>();
  for (const name of customNameOrder) {
    const positions = customPositionsByName.get(name) ?? [];
    customStates.set(
      name,
      createBucketState(
        positions,
        positions[0]?.annualRate ?? 0,
        customBalanceByName.get(name) ?? 0,
      ),
    );
  }
  const totalCustomBalance = customNameOrder.reduce(
    (sum, name) => sum + (customBalanceByName.get(name) ?? 0),
    0,
  );
  const customContributionFor = (name: string): number => {
    if (explicitCustomContributions) {
      return explicitCustomContributions[name] ?? 0;
    }
    if (legacyCustomMonthlyContribution <= 0 || customNameOrder.length === 0) {
      return 0;
    }
    if (totalCustomBalance > 0) {
      return (
        legacyCustomMonthlyContribution *
        ((customBalanceByName.get(name) ?? 0) / totalCustomBalance)
      );
    }
    return legacyCustomMonthlyContribution / customNameOrder.length;
  };

  for (let year = 1; year <= years; year += 1) {
    brokerage = compoundMonths(
      brokerage,
      Number(assumptions.brokerageAnnualReturn),
      brokerageMonthlyContribution,
      12,
    );
    fixedDepositState = stepBucket(fixedDepositState, fixedDepositMonthlyContribution, 12);
    cashState = stepBucket(cashState, cashMonthlyContribution, 12);

    const customByName: Record<string, number> = {};
    let customTotal = 0;
    for (const name of customNameOrder) {
      const currentState = customStates.get(name)!;
      const nextState = stepBucket(currentState, customContributionFor(name), 12);
      customStates.set(name, nextState);
      const total = bucketTotal(nextState);
      customByName[name] = round2(total);
      customTotal += total;
    }

    const rounded = {
      brokerage: round2(brokerage),
      fixedDeposit: round2(bucketTotal(fixedDepositState)),
      cash: round2(bucketTotal(cashState)),
      custom: round2(customTotal),
    };
    points.push(toPoint(rounded, addYears(projectionStartDate, year), true, customByName));
  }

  const fiTargetHitDate = points.find((point) => point.totalNetWorth >= fiTarget)?.date ?? null;

  return {
    currency: document.currency,
    projectionStartDate,
    years,
    fiTarget,
    fiTargetHitDate,
    contributionAllocation,
    points,
  };
}

/**
 * Summarizes FI target progress for the graph footer: the hit year, how many
 * whole years from `asOf` (defaults to today), and the bucket values at that point.
 */
export function summarizeFiTarget(
  projection: ProjectionResult,
  asOf: string = new Date().toISOString().slice(0, 10),
): FiTargetSummary {
  const hitPoint = projection.fiTargetHitDate
    ? projection.points.find((point) => point.date === projection.fiTargetHitDate)
    : undefined;

  if (!hitPoint) {
    return {
      fiTarget: projection.fiTarget,
      reached: false,
      hitDate: null,
      hitYear: null,
      yearsFromNow: null,
      balances: null,
    };
  }

  return {
    fiTarget: projection.fiTarget,
    reached: true,
    hitDate: hitPoint.date,
    hitYear: Number(hitPoint.date.slice(0, 4)),
    yearsFromNow: yearsBetween(asOf, hitPoint.date),
    balances: {
      brokerage: hitPoint.brokerage,
      fixedDeposit: hitPoint.fixedDeposit,
      cash: hitPoint.cash,
      custom: hitPoint.custom,
      customByName: { ...hitPoint.customByName },
      totalNetWorth: hitPoint.totalNetWorth,
    },
  };
}
