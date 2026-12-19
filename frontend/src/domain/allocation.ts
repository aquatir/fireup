import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import { computeBrokerageMix } from './brokerageMix';
import { customAccountLabel, type MonthlyContributions } from './projection';

export type BucketKey = 'brokerage' | 'fixedDeposit' | 'cash' | 'custom';

export type AllocationEntry =
  | {
      kind: 'brokerageTicker';
      key: string;
      label: string;
      bucket: 'brokerage';
      ticker: string;
      weight: number;
    }
  | {
      kind: 'brokerageUntickered';
      key: 'brokerage';
      label: string;
      bucket: 'brokerage';
      weight: number;
    }
  | {
      kind: 'fixedDeposit';
      key: 'fixedDeposit';
      label: string;
      bucket: 'fixedDeposit';
      weight: number;
    }
  | {
      kind: 'cash';
      key: 'cash';
      label: string;
      bucket: 'cash';
      weight: number;
    }
  | {
      kind: 'custom';
      key: string;
      label: string;
      bucket: 'custom';
      accountName: string;
      weight: number;
    };

export function buildAllocationEntries(snapshot: PortfolioSnapshot | null): AllocationEntry[] {
  if (!snapshot) {
    return [];
  }
  const present = { fixedDeposit: false, cash: false };
  const balances = { fixedDeposit: 0, cash: 0 };
  const customBalances = new Map<string, number>();

  for (const account of snapshot.accounts) {
    switch (account.type) {
      case 'Brokerage':
        break;
      case 'FixedDeposit':
        present.fixedDeposit = true;
        balances.fixedDeposit += Number(account.principal);
        break;
      case 'Cash':
        present.cash = true;
        balances.cash += Number(account.balance);
        break;
      case 'Custom': {
        const name = account.name.trim() || 'Custom';
        customBalances.set(name, (customBalances.get(name) ?? 0) + Number(account.balance));
        break;
      }
    }
  }

  const entries: AllocationEntry[] = [];
  const brokerageMix = computeBrokerageMix(snapshot);

  if (brokerageMix.hasBrokerageAccount) {
    for (const ticker of brokerageMix.tickerOrder) {
      entries.push({
        kind: 'brokerageTicker',
        key: `brokerage:${ticker}`,
        label: ticker,
        bucket: 'brokerage',
        ticker,
        weight: brokerageMix.tickerBalances.get(ticker) ?? 0,
      });
    }
    if (
      brokerageMix.untickeredBalance > 0 ||
      (brokerageMix.hasBrokerageAccount && brokerageMix.tickerOrder.length === 0)
    ) {
      entries.push({
        kind: 'brokerageUntickered',
        key: 'brokerage',
        label:
          brokerageMix.tickerOrder.length > 0 ? 'Brokerage (Untickered)' : 'Brokerage',
        bucket: 'brokerage',
        weight: brokerageMix.untickeredBalance,
      });
    }
  }
  if (present.fixedDeposit) {
    entries.push({
      kind: 'fixedDeposit',
      key: 'fixedDeposit',
      label: 'Fixed Deposit',
      bucket: 'fixedDeposit',
      weight: balances.fixedDeposit,
    });
  }
  if (present.cash) {
    entries.push({
      kind: 'cash',
      key: 'cash',
      label: 'Cash',
      bucket: 'cash',
      weight: balances.cash,
    });
  }
  for (const [name, balance] of customBalances) {
    entries.push({
      kind: 'custom',
      key: `custom:${name}`,
      label: customAccountLabel(name),
      bucket: 'custom',
      accountName: name,
      weight: balance,
    });
  }

  return entries;
}

export function defaultAllocationPercents(
  entries: AllocationEntry[],
): Record<string, number> {
  const percents: Record<string, number> = {};
  for (const entry of entries) {
    percents[entry.key] = 0;
  }
  if (entries.length === 0) {
    return percents;
  }

  const totalWeight = entries.reduce((sum, entry) => sum + Math.max(0, entry.weight), 0);
  if (totalWeight > 0) {
    const shares = entries.map((entry) => {
      const raw = (Math.max(0, entry.weight) / totalWeight) * 100;
      return { key: entry.key, pct: Math.floor(raw), fraction: raw - Math.floor(raw) };
    });
    let remaining = 100 - shares.reduce((sum, item) => sum + item.pct, 0);
    const ranked = [...shares].sort((a, b) => b.fraction - a.fraction);
    for (let index = 0; remaining > 0; index += 1) {
      const target = ranked[index % ranked.length];
      if (target) {
        target.pct += 1;
        remaining -= 1;
      }
    }
    for (const item of shares) {
      percents[item.key] = item.pct;
    }
    return percents;
  }

  const base = Math.floor(100 / entries.length);
  let remaining = 100 - base * entries.length;
  for (const entry of entries) {
    percents[entry.key] = base + (remaining > 0 ? 1 : 0);
    if (remaining > 0) {
      remaining -= 1;
    }
  }
  return percents;
}

export function allocationTotalPercent(
  percents: Record<string, number>,
  entries: AllocationEntry[],
): number {
  return entries.reduce((sum, entry) => sum + (percents[entry.key] ?? 0), 0);
}

export function toMonthlyContributions(
  monthlyContribution: number,
  percents: Record<string, number>,
  entries: AllocationEntry[],
): MonthlyContributions {
  const contributions: MonthlyContributions = {
    brokerage: 0,
    fixedDeposit: 0,
    cash: 0,
    custom: 0,
  };
  const customMonthlyContributions: Record<string, number> = {};
  const brokerageMonthlyContributions: Record<string, number> = {};
  for (const entry of entries) {
    const percent = percents[entry.key] ?? 0;
    const amount = monthlyContribution * (percent / 100);
    switch (entry.kind) {
      case 'custom':
        contributions.custom += amount;
        customMonthlyContributions[entry.accountName] =
          (customMonthlyContributions[entry.accountName] ?? 0) + amount;
        break;
      case 'brokerageTicker':
        contributions.brokerage += amount;
        brokerageMonthlyContributions[entry.ticker] =
          (brokerageMonthlyContributions[entry.ticker] ?? 0) + amount;
        break;
      case 'brokerageUntickered':
        contributions.brokerage += amount;
        break;
      case 'fixedDeposit':
        contributions.fixedDeposit += amount;
        break;
      case 'cash':
        contributions.cash += amount;
        break;
    }
  }
  if (Object.keys(customMonthlyContributions).length > 0) {
    contributions.customMonthlyContributions = customMonthlyContributions;
  }
  if (Object.keys(brokerageMonthlyContributions).length > 0) {
    contributions.brokerageMonthlyContributions = brokerageMonthlyContributions;
  }
  return contributions;
}
