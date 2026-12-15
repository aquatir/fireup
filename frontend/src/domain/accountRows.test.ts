import { describe, expect, it } from 'vitest';
import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import { accountRows } from './accountRows';

const snapshot: PortfolioSnapshot = {
  date: '2026-12-15',
  accounts: [
    {
      type: 'Brokerage',
      name: 'Vanguard Brokerage',
      balance: '84500.00',
      holdings: [
        { ticker: 'VOO', shares: '120' },
        { ticker: 'VXUS', shares: '200' },
      ],
    },
    {
      type: 'FixedDeposit',
      name: '12-Month Treasury CD',
      principal: '30000.00',
      annualRate: '0.0475',
      maturityDate: '2027-06-15',
    },
    {
      type: 'Cash',
      name: 'Emergency Reserve',
      balance: '10500.00',
    },
  ],
};

describe('accountRows', () => {
  it('formats each account type for the latest snapshot table', () => {
    expect(accountRows(snapshot, 'USD')).toEqual([
      {
        name: 'Vanguard Brokerage',
        type: 'Brokerage',
        details: 'VOO 120, VXUS 200',
        value: '$84,500.00',
      },
      {
        name: '12-Month Treasury CD',
        type: 'FixedDeposit',
        details: '4.75% APY \u2022 Matures 2027-06-15',
        value: '$30,000.00',
      },
      {
        name: 'Emergency Reserve',
        type: 'Cash',
        details: 'USD cash',
        value: '$10,500.00',
      },
    ]);
  });
});
