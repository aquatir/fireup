import { describe, expect, it } from 'vitest';
import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import { accountRows, snapshotTotalValue } from './accountRows';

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

  it('formats undated deposits, cash yields, and custom instruments', () => {
    expect(
      accountRows(
        {
          date: '2026-12-18',
          accounts: [
            {
              type: 'FixedDeposit',
              name: 'Permanent Deposit',
              principal: '10000.00',
              annualRate: '0.04',
            },
            {
              type: 'Cash',
              name: 'High Yield Cash',
              balance: '5000.00',
              annualRate: '0.035',
            },
            {
              type: 'Custom',
              name: 'Private Equity',
              balance: '15000.00',
              annualRate: '0.09',
            },
          ],
        },
        'USD',
      ),
    ).toEqual([
      {
        name: 'Permanent Deposit',
        type: 'FixedDeposit',
        details: '4% APY',
        value: '$10,000.00',
      },
      {
        name: 'High Yield Cash',
        type: 'Cash',
        details: 'USD cash \u2022 3.5% APY',
        value: '$5,000.00',
      },
      {
        name: 'Private Equity',
        type: 'Custom',
        details: '9%/yr growth',
        value: '$15,000.00',
      },
    ]);
  });

  it('sums every source into the snapshot total', () => {
    expect(snapshotTotalValue(snapshot)).toBe(125000);

    expect(
      snapshotTotalValue({
        date: '2026-12-18',
        accounts: [
          { type: 'Brokerage', name: 'B', balance: '1000.50', holdings: [] },
          { type: 'FixedDeposit', name: 'F', principal: '2000.25', annualRate: '0.04' },
          { type: 'Cash', name: 'C', balance: '300.00' },
          { type: 'Custom', name: 'X', balance: '4000.00', annualRate: '0.09' },
        ],
      }),
    ).toBeCloseTo(7300.75, 6);
  });
});
