import { z } from 'zod';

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
  fixedDeposits: z.array(FixedDepositRowSchema),
  cashAccounts: z.array(CashRowSchema),
  customAccounts: z.array(CustomRowSchema),
});

export type HoldingRow = z.infer<typeof HoldingRowSchema>;
export type FixedDepositRow = z.infer<typeof FixedDepositRowSchema>;
export type CashRow = z.infer<typeof CashRowSchema>;
export type CustomRow = z.infer<typeof CustomRowSchema>;
export type SnapshotDraft = z.infer<typeof SnapshotDraftSchema>;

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
