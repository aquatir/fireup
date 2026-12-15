import type { Currency } from '../api/userDocumentSchema';

export function formatMoney(value: string | number, currency: Currency): string {
  const amount = typeof value === 'string' ? Number(value) : value;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatCompactMoney(value: number, currency: Currency): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatRatePercent(rate: string): string {
  return `${parseFloat((Number(rate) * 100).toPrecision(4))}%`;
}
