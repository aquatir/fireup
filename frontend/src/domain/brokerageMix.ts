import type { PortfolioSnapshot } from '../api/userDocumentSchema';

export interface BrokerageMix {
  tickerOrder: string[];
  tickerBalances: Map<string, number>;
  untickeredBalance: number;
  hasBrokerageAccount: boolean;
}

/**
 * Splits every Brokerage account's balance across its unique normalized tickers
 * (equal split), aggregating balances for tickers held across multiple accounts.
 * Accounts without tickers contribute to the untickered balance.
 */
export function computeBrokerageMix(snapshot: PortfolioSnapshot | null): BrokerageMix {
  const tickerOrder: string[] = [];
  const tickerBalances = new Map<string, number>();
  let untickeredBalance = 0;
  let hasBrokerageAccount = false;

  if (!snapshot) {
    return { tickerOrder, tickerBalances, untickeredBalance, hasBrokerageAccount };
  }

  for (const account of snapshot.accounts) {
    if (account.type !== 'Brokerage') {
      continue;
    }
    hasBrokerageAccount = true;
    const balance = Number(account.balance);
    const tickers = Array.from(
      new Set(
        account.holdings
          .map((holding) => holding.ticker.trim().toUpperCase())
          .filter((ticker) => ticker.length > 0),
      ),
    );
    if (tickers.length === 0) {
      untickeredBalance += balance;
    } else {
      const perTicker = balance / tickers.length;
      for (const ticker of tickers) {
        if (!tickerBalances.has(ticker)) {
          tickerBalances.set(ticker, 0);
          tickerOrder.push(ticker);
        }
        tickerBalances.set(ticker, (tickerBalances.get(ticker) ?? 0) + perTicker);
      }
    }
  }

  tickerOrder.sort();
  return { tickerOrder, tickerBalances, untickeredBalance, hasBrokerageAccount };
}
