import type { Currency, PortfolioSnapshot } from '../api/userDocumentSchema';
import { formatMoney, formatRatePercent } from '../utils/format';

export interface AccountRow {
  name: string;
  type: string;
  details: string;
  value: string;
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
          details: `${formatRatePercent(account.annualRate)} APY \u2022 Matures ${account.maturityDate}`,
          value: formatMoney(account.principal, currency),
        };
      case 'Cash':
        return {
          name: account.name,
          type: account.type,
          details: `${currency} cash`,
          value: formatMoney(account.balance, currency),
        };
    }
  });
}
