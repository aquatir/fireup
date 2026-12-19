import { z } from 'zod';

export const CurrencySchema = z.enum(['USD']);
export type Currency = z.infer<typeof CurrencySchema>;

export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NON_NEGATIVE_DECIMAL_PATTERN = /^\d+(\.\d+)?$/;
const SIGNED_DECIMAL_PATTERN = /^-?\d+(\.\d+)?$/;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return false;
  }
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const isoDateString = z
  .string()
  .regex(ISO_DATE_PATTERN, 'Expected an ISO date string (YYYY-MM-DD)')
  .refine(isValidIsoDate, 'Expected a valid calendar date (YYYY-MM-DD)');

// Money and shares travel as decimal strings so precision survives the JSON round-trip.
const nonNegativeDecimalString = z
  .string()
  .regex(NON_NEGATIVE_DECIMAL_PATTERN, 'Expected a non-negative decimal string');

export const MIN_ANNUAL_RATE = -1;
export const MAX_ANNUAL_RATE = 100;
export const MIN_ANNUAL_RATE_PERCENT = MIN_ANNUAL_RATE * 100;
export const MAX_ANNUAL_RATE_PERCENT = MAX_ANNUAL_RATE * 100;

const rateString = z
  .string()
  .regex(SIGNED_DECIMAL_PATTERN, 'Expected a signed decimal string')
  .refine(
    (value) => {
      const numeric = Number(value);
      return numeric >= MIN_ANNUAL_RATE && numeric <= MAX_ANNUAL_RATE;
    },
    `Rate must be between ${MIN_ANNUAL_RATE} and ${MAX_ANNUAL_RATE}`,
  );

export const HoldingSchema = z.object({
  ticker: z.string().min(1),
  shares: nonNegativeDecimalString,
});

export const BrokerageAccountSchema = z.object({
  type: z.literal('Brokerage'),
  name: z.string().min(1),
  balance: nonNegativeDecimalString,
  holdings: z.array(HoldingSchema).default([]),
});

export const FixedDepositAccountSchema = z.object({
  type: z.literal('FixedDeposit'),
  name: z.string().min(1),
  principal: nonNegativeDecimalString,
  annualRate: rateString,
  maturityDate: isoDateString.nullish(),
});

export const CashAccountSchema = z.object({
  type: z.literal('Cash'),
  name: z.string().min(1),
  balance: nonNegativeDecimalString,
  annualRate: rateString.nullish(),
});

export const CustomAccountSchema = z.object({
  type: z.literal('Custom'),
  name: z.string().min(1),
  balance: nonNegativeDecimalString,
  annualRate: rateString,
});

export const AccountSchema = z.discriminatedUnion('type', [
  BrokerageAccountSchema,
  FixedDepositAccountSchema,
  CashAccountSchema,
  CustomAccountSchema,
]);

export const ReturnAssumptionsSchema = z.object({
  brokerageAnnualReturn: rateString,
  fixedDepositAnnualReturn: rateString,
  cashAnnualReturn: rateString,
});

export const ReturnModeSchema = z.enum(['30y', '10y', 'allTime', 'custom']);
export type ReturnMode = z.infer<typeof ReturnModeSchema>;

export const ExpectedReturnSettingSchema = z
  .object({
    mode: ReturnModeSchema,
    annualRate: rateString.nullish(),
  })
  .refine((value) => value.mode !== 'custom' || value.annualRate != null, {
    message: 'annualRate is required when mode is custom',
  });
export type ExpectedReturnSetting = z.infer<typeof ExpectedReturnSettingSchema>;

export const ProjectionSettingsSchema = z.object({
  monthlyContribution: nonNegativeDecimalString,
  fiTarget: nonNegativeDecimalString,
  allocations: z.record(z.string(), z.number().int().min(0).max(100)).default({}),
  expectedReturns: z.record(z.string(), ExpectedReturnSettingSchema).default({}),
});

export const PortfolioSnapshotSchema = z.object({
  date: isoDateString,
  accounts: z.array(AccountSchema),
});

export const UserDocumentSchema = z.object({
  schemaVersion: z.number().int().min(1),
  currency: CurrencySchema,
  assumptions: ReturnAssumptionsSchema,
  snapshots: z.array(PortfolioSnapshotSchema),
  projectionSettings: ProjectionSettingsSchema.nullish(),
});

export type Holding = z.infer<typeof HoldingSchema>;
export type BrokerageAccount = z.infer<typeof BrokerageAccountSchema>;
export type FixedDepositAccount = z.infer<typeof FixedDepositAccountSchema>;
export type CashAccount = z.infer<typeof CashAccountSchema>;
export type CustomAccount = z.infer<typeof CustomAccountSchema>;
export type Account = z.infer<typeof AccountSchema>;
export type ReturnAssumptions = z.infer<typeof ReturnAssumptionsSchema>;
export type ProjectionSettings = z.infer<typeof ProjectionSettingsSchema>;
export type PortfolioSnapshot = z.infer<typeof PortfolioSnapshotSchema>;
export type UserDocument = z.infer<typeof UserDocumentSchema>;
