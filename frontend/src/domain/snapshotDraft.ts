import { z } from 'zod';
import type { StockPriceResponse } from '../api/pricesApi';
import {
  MAX_ANNUAL_RATE,
  MIN_ANNUAL_RATE,
  PortfolioSnapshotSchema,
  type Account,
  type BrokerageAccount,
  type CashAccount,
  type CustomAccount,
  type FixedDepositAccount,
  type PortfolioSnapshot,
} from '../api/userDocumentSchema';

const numericDraftValue = z.union([z.number(), z.string()]);

export const HoldingRowSchema = z.object({
  id: z.string(),
  ticker: z.string().nullable(),
  shares: numericDraftValue,
});

export const FixedDepositRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  principal: numericDraftValue,
  annualRatePercent: numericDraftValue,
  maturityDate: z.string().optional(),
});

export const CashRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  balance: numericDraftValue,
  annualRatePercent: numericDraftValue,
});

export const CustomRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  balance: numericDraftValue,
  annualRatePercent: numericDraftValue,
});

export const SnapshotDraftSchema = z.object({
  targetKey: z.string(),
  date: z.string(),
  brokerageName: z.string(),
  holdings: z.array(HoldingRowSchema),
  preservedBrokerageBalance: z.string().optional(),
  fixedDeposits: z.array(FixedDepositRowSchema),
  cashAccounts: z.array(CashRowSchema),
  customAccounts: z.array(CustomRowSchema),
});

export type HoldingRow = z.infer<typeof HoldingRowSchema>;
export type FixedDepositRow = z.infer<typeof FixedDepositRowSchema>;
export type CashRow = z.infer<typeof CashRowSchema>;
export type CustomRow = z.infer<typeof CustomRowSchema>;
export type SnapshotDraft = z.infer<typeof SnapshotDraftSchema>;
export type SnapshotDraftData = Omit<SnapshotDraft, 'targetKey'>;

export type HoldingValuation =
  | { key: string; value: number; state: 'empty' }
  | { key: string; value: number; state: 'error' }
  | { key: string; value: number; state: 'loading' }
  | { key: string; value: number; state: 'missing' }
  | { key: string; value: number; state: 'priced'; price: StockPriceResponse };

export function numericValue(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') {
      return 0;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function toMoneyString(value: unknown): string {
  const numeric = Math.max(0, numericValue(value));
  return numeric.toFixed(2);
}

export function toSharesString(value: unknown): string {
  const numeric = Math.max(0, numericValue(value));
  return numeric.toFixed(6).replace(/\.?0+$/, '') || '0';
}

export function percentToRateString(value: unknown): string {
  const numeric = Math.min(
    MAX_ANNUAL_RATE * 100,
    Math.max(MIN_ANNUAL_RATE * 100, numericValue(value)),
  );
  return (numeric / 100).toFixed(6).replace(/\.?0+$/, '') || '0';
}

export function snapshotToDraft(
  snapshot: PortfolioSnapshot,
  createId: () => string,
): SnapshotDraftData {
  const brokerageAccounts = snapshot.accounts.filter(
    (account): account is BrokerageAccount => account.type === 'Brokerage',
  );
  const holdings = brokerageAccounts.flatMap((account) =>
    account.holdings.map((holding) => ({
      id: createId(),
      ticker: holding.ticker,
      shares: Number(holding.shares),
    })),
  );
  const balanceOnlyBrokerageAccounts = brokerageAccounts.filter(
    (account) => account.holdings.length === 0,
  );
  const preservedBrokerageBalance =
    balanceOnlyBrokerageAccounts.length > 0
      ? toMoneyString(
          balanceOnlyBrokerageAccounts.reduce(
            (sum, account) => sum + Number(account.balance),
            0,
          ),
        )
      : undefined;
  return {
    date: snapshot.date,
    brokerageName: brokerageAccounts[0]?.name ?? 'Brokerage',
    holdings,
    ...(preservedBrokerageBalance !== undefined ? { preservedBrokerageBalance } : {}),
    fixedDeposits: snapshot.accounts
      .filter((account): account is FixedDepositAccount => account.type === 'FixedDeposit')
      .map((account) => ({
        id: createId(),
        name: account.name,
        principal: Number(account.principal),
        annualRatePercent: Number(account.annualRate) * 100,
        ...(account.maturityDate ? { maturityDate: account.maturityDate } : {}),
      })),
    cashAccounts: snapshot.accounts
      .filter((account): account is CashAccount => account.type === 'Cash')
      .map((account) => ({
        id: createId(),
        name: account.name,
        balance: Number(account.balance),
        annualRatePercent: account.annualRate ? Number(account.annualRate) * 100 : 1,
      })),
    customAccounts: snapshot.accounts
      .filter((account): account is CustomAccount => account.type === 'Custom')
      .map((account) => ({
        id: createId(),
        name: account.name,
        balance: Number(account.balance),
        annualRatePercent: Number(account.annualRate) * 100,
      })),
  };
}

export function draftToSnapshot(
  draft: SnapshotDraftData,
  brokerageBalance: number,
): PortfolioSnapshot {
  const accounts: Account[] = [];
  const holdingsWithTicker = draft.holdings.filter(
    (holding): holding is HoldingRow & { ticker: string } => Boolean(holding.ticker),
  );

  if (holdingsWithTicker.length > 0) {
    const totalBrokerageBalance =
      brokerageBalance +
      (draft.preservedBrokerageBalance !== undefined
        ? numericValue(draft.preservedBrokerageBalance)
        : 0);
    accounts.push({
      type: 'Brokerage',
      name: draft.brokerageName.trim() || 'Brokerage',
      balance: toMoneyString(totalBrokerageBalance),
      holdings: holdingsWithTicker.map((holding) => ({
        ticker: holding.ticker,
        shares: toSharesString(holding.shares),
      })),
    });
  } else if (draft.preservedBrokerageBalance !== undefined) {
    accounts.push({
      type: 'Brokerage',
      name: draft.brokerageName.trim() || 'Brokerage',
      balance: toMoneyString(Number(draft.preservedBrokerageBalance)),
      holdings: [],
    });
  }

  for (const row of draft.fixedDeposits) {
    accounts.push({
      type: 'FixedDeposit',
      name: row.name.trim() || 'Fixed Deposit',
      principal: toMoneyString(row.principal),
      annualRate: percentToRateString(row.annualRatePercent),
      ...(row.maturityDate ? { maturityDate: row.maturityDate } : {}),
    });
  }

  for (const row of draft.cashAccounts) {
    accounts.push({
      type: 'Cash',
      name: row.name.trim() || 'Cash',
      balance: toMoneyString(row.balance),
      annualRate: percentToRateString(row.annualRatePercent),
    });
  }

  for (const row of draft.customAccounts) {
    accounts.push({
      type: 'Custom',
      name: row.name.trim() || 'Custom Instrument',
      balance: toMoneyString(row.balance),
      annualRate: percentToRateString(row.annualRatePercent),
    });
  }

  if (accounts.length === 0) {
    throw new Error('Add at least one holding or account before saving.');
  }

  return PortfolioSnapshotSchema.parse({ date: draft.date, accounts });
}

export function valuateHoldings(
  holdings: HoldingRow[],
  date: string,
  priceCache: Record<string, StockPriceResponse | null>,
  priceErrors: Record<string, string>,
): HoldingValuation[] {
  return holdings.map((holding): HoldingValuation => {
    if (!holding.ticker) {
      return { key: holding.id, value: 0, state: 'empty' };
    }
    const key = `${holding.ticker}:${date}`;
    if (Object.prototype.hasOwnProperty.call(priceErrors, key)) {
      return { key: holding.id, value: 0, state: 'error' };
    }
    if (!Object.prototype.hasOwnProperty.call(priceCache, key)) {
      return { key: holding.id, value: 0, state: 'loading' };
    }
    const price = priceCache[key];
    const shares = numericValue(holding.shares);
    if (price === null || price === undefined) {
      return { key: holding.id, value: 0, state: 'missing' };
    }
    return {
      key: holding.id,
      value: shares * price.closePrice,
      state: 'priced',
      price,
    };
  });
}

export const SNAPSHOT_DRAFT_STORAGE_KEY = 'fireup.snapshotDraft.v1';

export function draftTargetKey(initialSnapshotDate: string | null | undefined): string {
  return initialSnapshotDate ? `edit:${initialSnapshotDate}` : 'new';
}

export function loadSnapshotDraft(targetKey: string): SnapshotDraft | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(SNAPSHOT_DRAFT_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = SnapshotDraftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.targetKey !== targetKey) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function saveSnapshotDraft(draft: SnapshotDraft): void {
  try {
    if (typeof localStorage === 'undefined') {
      return;
    }
    localStorage.setItem(SNAPSHOT_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Storage may be unavailable (quota, private mode); ignore draft persistence failures.
  }
}

export function clearSnapshotDraft(): void {
  try {
    if (typeof localStorage === 'undefined') {
      return;
    }
    localStorage.removeItem(SNAPSHOT_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}
