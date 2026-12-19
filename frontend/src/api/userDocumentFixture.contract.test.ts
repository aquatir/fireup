import { describe, expect, it } from 'vitest';
import sampleDocumentJson from '../../../fixtures/sample-user-document.json';
import { UserDocumentSchema, isValidIsoDate } from './userDocumentSchema';

describe('sample-user-document fixture contract', () => {
  it('validates against the current frontend document schema', () => {
    const document = UserDocumentSchema.parse(sampleDocumentJson);

    expect(document.schemaVersion).toBe(1);
    expect(document.currency).toBe('USD');
    expect(document.snapshots).toHaveLength(3);
    expect(document.projectionSettings).toEqual({
      monthlyContribution: '2500.00',
      fiTarget: '1500000.00',
      allocations: {
        'brokerage:VOO': 40,
        'brokerage:VXUS': 30,
        fixedDeposit: 20,
        cash: 10,
      },
      expectedReturns: {
        'brokerage:VOO': { mode: '30y' },
        'brokerage:VXUS': { mode: 'custom', annualRate: '0.065' },
      },
    });
  });

  it('keeps the last snapshot as the up-to-date portfolio', () => {
    const document = UserDocumentSchema.parse(sampleDocumentJson);
    const latest = document.snapshots[document.snapshots.length - 1];

    expect(latest?.date).toBe('2026-12-15');
    expect(latest?.accounts.map((a) => a.type)).toEqual(['Brokerage', 'FixedDeposit', 'Cash']);
    expect(latest?.accounts[0]).toMatchObject({ type: 'Brokerage', balance: '84500.00' });
    expect(latest?.accounts[1]).toMatchObject({
      type: 'FixedDeposit',
      principal: '30000.00',
      maturityDate: '2027-06-15',
    });
    expect(latest?.accounts[2]).toMatchObject({ type: 'Cash', balance: '10500.00' });
  });

  it('rejects an unknown account type', () => {
    const invalid = JSON.parse(
      JSON.stringify(sampleDocumentJson).replace('"type":"Brokerage"', '"type":"Crypto"'),
    );

    expect(() => UserDocumentSchema.parse(invalid)).toThrow();
  });

  it('accepts explicit null optional fields from the backend contract', () => {
    const document = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: {
        brokerageAnnualReturn: '0.07',
        fixedDepositAnnualReturn: '0.0475',
        cashAnnualReturn: '0.01',
      },
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            {
              type: 'FixedDeposit',
              name: 'CD',
              principal: '1000.00',
              annualRate: '0.04',
              maturityDate: null,
            },
            { type: 'Cash', name: 'Cash', balance: '500.00', annualRate: null },
          ],
        },
      ],
      projectionSettings: null,
    });

    expect(document.projectionSettings).toBeNull();
  });

  it('accepts Custom accounts, undated FixedDeposits, and Cash yields', () => {
    const document = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: {
        brokerageAnnualReturn: '0.07',
        fixedDepositAnnualReturn: '0.0475',
        cashAnnualReturn: '0.01',
      },
      snapshots: [
        {
          date: '2026-12-15',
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
      ],
    });

    const accounts = document.snapshots[0]?.accounts ?? [];
    expect(accounts.map((a) => a.type)).toEqual(['FixedDeposit', 'Cash', 'Custom']);
  });

  it('rejects impossible calendar dates and accepts leap days', () => {
    expect(isValidIsoDate('2026-02-31')).toBe(false);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('0099-01-01')).toBe(true);

    const baseDocument = {
      schemaVersion: 1,
      currency: 'USD',
      assumptions: {
        brokerageAnnualReturn: '0.07',
        fixedDepositAnnualReturn: '0.0475',
        cashAnnualReturn: '0.01',
      },
      snapshots: [
        {
          date: '2026-02-31',
          accounts: [{ type: 'Cash', name: 'Cash', balance: '1000.00' }],
        },
      ],
    };

    expect(() => UserDocumentSchema.parse(baseDocument)).toThrow();

    const leapDocument = UserDocumentSchema.parse({
      ...baseDocument,
      snapshots: [
        {
          date: '2024-02-29',
          accounts: [{ type: 'Cash', name: 'Cash', balance: '1000.00' }],
        },
      ],
    });
    expect(leapDocument.snapshots[0]?.date).toBe('2024-02-29');
  });

  it('fills defaults for omitted holdings and allocations', () => {
    const document = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: {
        brokerageAnnualReturn: '0.07',
        fixedDepositAnnualReturn: '0.0475',
        cashAnnualReturn: '0.01',
      },
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [{ type: 'Brokerage', name: 'Vanguard', balance: '1000.00' }],
        },
      ],
      projectionSettings: {
        monthlyContribution: '1000.00',
        fiTarget: '1000000.00',
      },
    });

    expect(document.snapshots[0]?.accounts[0]).toMatchObject({
      type: 'Brokerage',
      holdings: [],
    });
    expect(document.projectionSettings?.allocations).toEqual({});
    expect(document.projectionSettings?.expectedReturns).toEqual({});
  });

  it('rejects a custom expected return without an annual rate', () => {
    expect(() =>
      UserDocumentSchema.parse({
        schemaVersion: 1,
        currency: 'USD',
        assumptions: {
          brokerageAnnualReturn: '0.07',
          fixedDepositAnnualReturn: '0.0475',
          cashAnnualReturn: '0.01',
        },
        snapshots: [],
        projectionSettings: {
          monthlyContribution: '1000.00',
          fiTarget: '1000000.00',
          expectedReturns: { 'brokerage:VOO': { mode: 'custom' } },
        },
      }),
    ).toThrow();
  });

  it('accepts rates above 100 percent and rejects values outside the supported range', () => {
    const base = {
      schemaVersion: 1,
      currency: 'USD',
      assumptions: {
        brokerageAnnualReturn: '0.07',
        fixedDepositAnnualReturn: '0.0475',
        cashAnnualReturn: '0.01',
      },
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            { type: 'Custom', name: 'High Growth', balance: '10000.00', annualRate: '1.5' },
          ],
        },
      ],
      projectionSettings: {
        monthlyContribution: '0.00',
        fiTarget: '0.00',
        expectedReturns: { 'brokerage:VOO': { mode: 'custom', annualRate: '1.5' } },
      },
    };

    expect(
      UserDocumentSchema.parse(base).projectionSettings?.expectedReturns['brokerage:VOO']
        ?.annualRate,
    ).toBe('1.5');
    expect(
      UserDocumentSchema.parse({
        ...base,
        projectionSettings: {
          ...base.projectionSettings,
          expectedReturns: { 'brokerage:VOO': { mode: 'custom', annualRate: '100' } },
        },
      }).projectionSettings?.expectedReturns['brokerage:VOO']?.annualRate,
    ).toBe('100');
    expect(() =>
      UserDocumentSchema.parse({
        ...base,
        projectionSettings: {
          ...base.projectionSettings,
          expectedReturns: { 'brokerage:VOO': { mode: 'custom', annualRate: '100.01' } },
        },
      }),
    ).toThrow();
    expect(() =>
      UserDocumentSchema.parse({
        ...base,
        snapshots: [
          {
            ...base.snapshots[0],
            accounts: [
              { type: 'Custom', name: 'Bad', balance: '1000.00', annualRate: '-1.01' },
            ],
          },
        ],
      }),
    ).toThrow();
  });
});
