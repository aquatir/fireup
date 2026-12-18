import type { Currency, PortfolioSnapshot } from '../api/userDocumentSchema';
import { formatMoney, formatRatePercent } from '../utils/format';

export interface AccountRow {
  name: string;
  type: string;
  details: string;
  value: string;
}

export function snapshotTotalValue(snapshot: PortfolioSnapshot): number {
  let total = 0;
  for (const account of snapshot.accounts) {
    switch (account.type) {
      case 'Brokerage':
        total += Number(account.balance);
        break;
      case 'FixedDeposit':
        total += Number(account.principal);
        break;
      case 'Cash':
        total += Number(account.balance);
        break;
      case 'Custom':
        total += Number(account.balance);
        break;
    }
  }
  return total;
}

export function accountRows(snapshot: PortfolioSnapshot, currency: Currency): AccountRow[] {
  return snapshot.accounts.map((account): AccountRow => {
    switch (account.type) {
      case 'Brokerage':
        return {
          name: account.name,
          type: account.type,
          details: account.holdings.map((h) => `${h.ticker} ${Number(h.shares)}`).join(', '),
          value: formatMoney(account.balance, currency),
        };
      case 'FixedDeposit':
        return {
          name: account.name,
          type: account.type,
          details: account.maturityDate
            ? `${formatRatePercent(account.annualRate)} APY \u2022 Matures ${account.maturityDate}`
            : `${formatRatePercent(account.annualRate)} APY`,
          value: formatMoney(account.principal, currency),
        };
      case 'Cash':
        return {
          name: account.name,
          type: account.type,
          details: account.annualRate
            ? `${currency} cash \u2022 ${formatRatePercent(account.annualRate)} APY`
            : `${currency} cash`,
          value: formatMoney(account.balance, currency),
        };
      case 'Custom':
        return {
          name: account.name,
          type: account.type,
          details: `${formatRatePercent(account.annualRate)}/yr growth`,
          value: formatMoney(account.balance, currency),
        };
    }
  });
}
