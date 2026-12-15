import type { PortfolioSnapshot, ReturnAssumptions, UserDocument } from '../api/userDocumentSchema';

export interface ProjectionPoint {
  date: string;
  isProjected: boolean;
  brokerage: number;
  fixedDeposit: number;
  cash: number;
  totalNetWorth: number;
}

/** Fractions of the monthly contribution routed to each bucket (must sum to 1). */
export interface ContributionAllocation {
  brokerage: number;
  fixedDeposit: number;
  cash: number;
}

/** Percent split used by the UI controls (must sum to 100). */
export interface ContributionAllocationPercents {
  brokerage: number;
  fixedDeposit: number;
  cash: number;
}

export interface ProjectionOptions {
  years?: number;
  monthlyContribution?: number;
  fiTarget?: number;
  contributionAllocation?: ContributionAllocation;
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
    totalNetWorth: number;
  } | null;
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

/** The default split expressed in whole percents, for the UI controls. */
export const DEFAULT_CONTRIBUTION_ALLOCATION_PERCENTS: ContributionAllocationPercents = {
  brokerage: Math.round(DEFAULT_CONTRIBUTION_ALLOCATION.brokerage * 100),
  fixedDeposit: Math.round(DEFAULT_CONTRIBUTION_ALLOCATION.fixedDeposit * 100),
  cash: Math.round(DEFAULT_CONTRIBUTION_ALLOCATION.cash * 100),
};

export function allocationTotalPercent(percents: ContributionAllocationPercents): number {
  return percents.brokerage + percents.fixedDeposit + percents.cash;
}

/** Converts a percent split to fractions, or `null` when the split does not total 100%. */
export function toContributionAllocation(
  percents: ContributionAllocationPercents,
): ContributionAllocation | null {
  if (allocationTotalPercent(percents) !== 100) {
    return null;
  }
  return {
    brokerage: percents.brokerage / 100,
    fixedDeposit: percents.fixedDeposit / 100,
    cash: percents.cash / 100,
  };
}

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

interface BucketBalances {
  brokerage: number;
  fixedDeposit: number;
  cash: number;
}

function aggregateSnapshot(snapshot: UserDocument['snapshots'][number]): BucketBalances {
  const buckets: BucketBalances = { brokerage: 0, fixedDeposit: 0, cash: 0 };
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
    }
  }
  return {
    brokerage: round2(buckets.brokerage),
    fixedDeposit: round2(buckets.fixedDeposit),
    cash: round2(buckets.cash),
  };
}

function toPoint(buckets: BucketBalances, date: string, isProjected: boolean): ProjectionPoint {
  return {
    date,
    isProjected,
    brokerage: buckets.brokerage,
    fixedDeposit: buckets.fixedDeposit,
    cash: buckets.cash,
    totalNetWorth: round2(buckets.brokerage + buckets.fixedDeposit + buckets.cash),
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

/**
 * Deterministic net worth projection computed entirely in the browser.
 *
 * Historical snapshots are user-entered facts (`isProjected: false`). Everything after the
 * last snapshot is projection territory (`isProjected: true`), driven purely by the document's
 * assumed annual returns plus the (editable) monthly contribution, which is split across the
 * three buckets according to `contributionAllocation` and added at the end of every month.
 */
export function projectNetWorth(
  document: UserDocument,
  options: ProjectionOptions = {},
): ProjectionResult {
  const years = options.years ?? DEFAULT_PROJECTION_YEARS;
  const monthlyContribution = options.monthlyContribution ?? DEFAULT_MONTHLY_CONTRIBUTION;
  const fiTarget = options.fiTarget ?? DEFAULT_FI_TARGET;
  const contributionAllocation = options.contributionAllocation ?? DEFAULT_CONTRIBUTION_ALLOCATION;

  if (!Number.isInteger(years) || years < 1 || years > MAX_YEARS) {
    throw new RangeError(`years must be between 1 and ${MAX_YEARS}`);
  }
  if (!Number.isFinite(monthlyContribution) || monthlyContribution < 0) {
    throw new RangeError('monthlyContribution must be a non-negative number');
  }
  validateAllocation(contributionAllocation);

  const sortedSnapshots = sortedSnapshotsOf(document);
  if (sortedSnapshots.length === 0) {
    throw new RangeError('document must contain at least one snapshot');
  }

  const points: ProjectionPoint[] = sortedSnapshots.map((snapshot) =>
    toPoint(aggregateSnapshot(snapshot), snapshot.date, false),
  );

  const latestSnapshot = sortedSnapshots[sortedSnapshots.length - 1]!;
  const projectionStartDate = latestSnapshot.date;
  const assumptions: ReturnAssumptions = document.assumptions;
  let balances = aggregateSnapshot(latestSnapshot);

  for (let year = 1; year <= years; year += 1) {
    balances = {
      brokerage: compoundMonths(
        balances.brokerage,
        Number(assumptions.brokerageAnnualReturn),
        monthlyContribution * contributionAllocation.brokerage,
        12,
      ),
      fixedDeposit: compoundMonths(
        balances.fixedDeposit,
        Number(assumptions.fixedDepositAnnualReturn),
        monthlyContribution * contributionAllocation.fixedDeposit,
        12,
      ),
      cash: compoundMonths(
        balances.cash,
        Number(assumptions.cashAnnualReturn),
        monthlyContribution * contributionAllocation.cash,
        12,
      ),
    };
    const rounded = {
      brokerage: round2(balances.brokerage),
      fixedDeposit: round2(balances.fixedDeposit),
      cash: round2(balances.cash),
    };
    points.push(toPoint(rounded, addYears(projectionStartDate, year), true));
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
      totalNetWorth: hitPoint.totalNetWorth,
    },
  };
}
