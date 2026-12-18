import { describe, expect, it } from 'vitest';
import type { PortfolioSnapshot } from '../api/userDocumentSchema';
import {
  allocationTotalPercent,
  buildAllocationEntries,
  defaultAllocationPercents,
  toMonthlyContributions,
} from './allocation';

const snapshot: PortfolioSnapshot = {
  date: '2026-12-15',
  accounts: [
    {
      type: 'Brokerage',
      name: 'Vanguard Brokerage',
      balance: '50000.00',
      holdings: [
        { ticker: 'VOO', shares: '90' },
        { ticker: 'VXUS', shares: '150' },
      ],
    },
    {
      type: 'FixedDeposit',
      name: 'CD',
      principal: '30000.00',
      annualRate: '0.0475',
    },
    {
      type: 'Cash',
      name: 'Cash',
      balance: '20000.00',
    },
  ],
};

describe('allocation helpers', () => {
  it('creates one allocation entry per brokerage ticker plus other present buckets', () => {
    const entries = buildAllocationEntries(snapshot);

    expect(entries.map((entry) => ({ key: entry.key, label: entry.label, bucket: entry.bucket })))
      .toEqual([
        { key: 'brokerage:VOO', label: 'VOO', bucket: 'brokerage' },
        { key: 'brokerage:VXUS', label: 'VXUS', bucket: 'brokerage' },
        { key: 'fixedDeposit', label: 'Fixed Deposit', bucket: 'fixedDeposit' },
        { key: 'cash', label: 'Cash', bucket: 'cash' },
      ]);
  });

  it('falls back to a single brokerage entry when no tickers are held', () => {
    const entries = buildAllocationEntries({
      date: '2026-12-15',
      accounts: [{ type: 'Brokerage', name: 'Brokerage', balance: '1000.00', holdings: [] }],
    });

    expect(entries).toEqual([
      { key: 'brokerage', label: 'Brokerage', bucket: 'brokerage', weight: 1000 },
    ]);
  });

  it('distributes default percents by balance weight and sums to 100', () => {
    const entries = buildAllocationEntries(snapshot);
    const percents = defaultAllocationPercents(entries);

    expect(percents).toEqual({
      'brokerage:VOO': 25,
      'brokerage:VXUS': 25,
      fixedDeposit: 30,
      cash: 20,
    });
    expect(allocationTotalPercent(percents, entries)).toBe(100);
  });

  it('splits equally when all weights are zero', () => {
    const entries = buildAllocationEntries({
      date: '2026-12-15',
      accounts: [
        { type: 'Cash', name: 'Cash', balance: '0.00' },
        { type: 'FixedDeposit', name: 'CD', principal: '0.00', annualRate: '0.04' },
      ],
    });
    const percents = defaultAllocationPercents(entries);

    expect(percents).toEqual({ cash: 50, fixedDeposit: 50 });
  });

  it('aggregates ticker percents into the brokerage monthly contribution bucket', () => {
    const entries = buildAllocationEntries(snapshot);
    const percents = {
      'brokerage:VOO': 20,
      'brokerage:VXUS': 30,
      fixedDeposit: 40,
      cash: 10,
    };

    expect(toMonthlyContributions(1000, percents, entries)).toEqual({
      brokerage: 500,
      fixedDeposit: 400,
      cash: 100,
      custom: 0,
    });
  });
});
