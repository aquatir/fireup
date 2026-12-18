import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import type { MonthlyContributions } from './projection';

export type BucketKey = 'brokerage' | 'fixedDeposit' | 'cash' | 'custom';

export interface AllocationEntry {
  key: string;
  label: string;
  bucket: BucketKey;
  weight: number;
}

export function buildAllocationEntries(snapshot: PortfolioSnapshot | null): AllocationEntry[] {
  if (!snapshot) {
    return [];
  }
  const present: Record<BucketKey, boolean> = {
    brokerage: false,
    fixedDeposit: false,
    cash: false,
    custom: false,
  };
  const balances: Record<BucketKey, number> = {
    brokerage: 0,
    fixedDeposit: 0,
    cash: 0,
    custom: 0,
  };
  const tickers = new Set<string>();

  for (const account of snapshot.accounts) {
    switch (account.type) {
      case 'Brokerage':
        present.brokerage = true;
        balances.brokerage += Number(account.balance);
        for (const holding of account.holdings) {
          const ticker = holding.ticker.trim().toUpperCase();
          if (ticker) {
            tickers.add(ticker);
          }
        }
        break;
      case 'FixedDeposit':
        present.fixedDeposit = true;
        balances.fixedDeposit += Number(account.principal);
        break;
      case 'Cash':
        present.cash = true;
        balances.cash += Number(account.balance);
        break;
      case 'Custom':
        present.custom = true;
        balances.custom += Number(account.balance);
        break;
    }
  }

  const entries: AllocationEntry[] = [];

  if (present.brokerage) {
    const sortedTickers = Array.from(tickers).sort();
    if (sortedTickers.length > 0) {
      const perTicker = balances.brokerage / sortedTickers.length;
      for (const ticker of sortedTickers) {
        entries.push({
          key: `brokerage:${ticker}`,
          label: ticker,
          bucket: 'brokerage',
          weight: perTicker,
        });
      }
    } else {
      entries.push({
        key: 'brokerage',
        label: 'Brokerage',
        bucket: 'brokerage',
        weight: balances.brokerage,
      });
    }
  }
  if (present.fixedDeposit) {
    entries.push({
      key: 'fixedDeposit',
      label: 'Fixed Deposit',
      bucket: 'fixedDeposit',
      weight: balances.fixedDeposit,
    });
  }
  if (present.cash) {
    entries.push({
      key: 'cash',
      label: 'Cash',
      bucket: 'cash',
      weight: balances.cash,
    });
  }
  if (present.custom) {
    entries.push({
      key: 'custom',
      label: 'Custom',
      bucket: 'custom',
      weight: balances.custom,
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
  for (const entry of entries) {
    const percent = percents[entry.key] ?? 0;
    contributions[entry.bucket] += monthlyContribution * (percent / 100);
  }
  return contributions;
}
