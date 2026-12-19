import { describe, expect, it } from 'vitest';
import sampleDocumentJson from '../../../fixtures/sample-user-document.json';
import { UserDocumentSchema } from '../api/userDocumentSchema';
import {
  DEFAULT_FI_TARGET,
  DEFAULT_PROJECTION_YEARS,
  ZERO_MONTHLY_CONTRIBUTIONS,
  getLatestSnapshotOrNull,
  projectNetWorth,
  summarizeFiTarget,
} from './projection';

const document = UserDocumentSchema.parse(sampleDocumentJson);

describe('projectNetWorth', () => {
  it('reproduces the user-entered snapshots as actual points', () => {
    const projection = projectNetWorth(document);

    const actual = projection.points.filter((point) => !point.isProjected);
    expect(actual).toHaveLength(3);

    expect(actual[0]).toEqual({
      date: '2024-06-01',
      isProjected: false,
      brokerage: 58000,
      fixedDeposit: 20000,
      cash: 8500,
      custom: 0,
      customByName: {},
      totalNetWorth: 86500,
    });
    expect(actual[1]?.totalNetWorth).toBe(105500);
    expect(actual[2]).toEqual({
      date: '2026-12-15',
      isProjected: false,
      brokerage: 84500,
      fixedDeposit: 30000,
      cash: 10500,
      custom: 0,
      customByName: {},
      totalNetWorth: 125000,
    });
    expect(projection.projectionStartDate).toBe('2026-12-15');
  });

  it('projects 30 annual points by default', () => {
    const projection = projectNetWorth(document);

    expect(projection.years).toBe(DEFAULT_PROJECTION_YEARS);
    expect(projection.fiTarget).toBe(DEFAULT_FI_TARGET);
    expect(projection.points).toHaveLength(33);

    const projected = projection.points.filter((point) => point.isProjected);
    expect(projected).toHaveLength(30);
    expect(projected[0]?.date).toBe('2027-12-15');
    expect(projected[29]?.date).toBe('2056-12-15');
  });

  it('equals exact annual compounding when the monthly contribution is zero', () => {
    const projection = projectNetWorth(document);

    const firstProjected = projection.points[3];
    expect(firstProjected).toMatchObject({
      date: '2027-12-15',
      isProjected: true,
      brokerage: 90415,
      fixedDeposit: 31425,
      cash: 10605,
      totalNetWorth: 132445,
    });

    const lastProjected = projection.points[32];
    expect(lastProjected).toMatchObject({
      date: '2056-12-15',
      brokerage: 643235.55,
      fixedDeposit: 120709.71,
      cash: 14152.41,
      totalNetWorth: 778097.67,
    });
  });

  it('routes direct monthly contributions to brokerage, fixed deposit, and cash buckets', () => {
    const projection = projectNetWorth(document, {
      monthlyContributions: {
        brokerage: 1750,
        fixedDeposit: 500,
        cash: 250,
        custom: 0,
      },
    });

    expect(projection.points[3]).toMatchObject({
      date: '2027-12-15',
      brokerage: 112080.52,
      fixedDeposit: 37554.53,
      cash: 13618.73,
      totalNetWorth: 163253.78,
    });

    const last = projection.points[projection.points.length - 1];
    expect(last).toMatchObject({
      date: '2056-12-15',
      brokerage: 2689777.61,
      fixedDeposit: 510890.72,
      cash: 118984.52,
      totalNetWorth: 3319652.85,
    });

    const without = projectNetWorth(document);
    const lastWithout = without.points[without.points.length - 1];
    expect(last?.totalNetWorth ?? 0).toBeGreaterThan(lastWithout?.totalNetWorth ?? 0);
  });

  it('routes contributions to a single bucket when others receive none', () => {
    const projection = projectNetWorth(document, {
      monthlyContributions: {
        brokerage: 0,
        fixedDeposit: 0,
        cash: 2500,
        custom: 0,
      },
    });

    // Everything goes to cash: the other buckets only grow at their assumed rates.
    expect(projection.points[3]).toMatchObject({
      brokerage: 90415,
      fixedDeposit: 31425,
      cash: 40742.25,
    });
  });

  it('keeps totalNetWorth equal to the sum of the rounded buckets on every point', () => {
    const projection = projectNetWorth(document, {
      monthlyContributions: {
        brokerage: 1750,
        fixedDeposit: 500,
        cash: 250,
        custom: 0,
      },
      years: 10,
    });

    for (const point of projection.points) {
      expect(point.totalNetWorth).toBeCloseTo(
        Math.round((point.brokerage + point.fixedDeposit + point.cash + point.custom) * 100) / 100,
        10,
      );
    }
  });

  it('projects Custom accounts at their own annual growth rate', () => {
    const customDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            { type: 'Custom', name: 'Private Equity', balance: '10000.00', annualRate: '0.09' },
          ],
        },
      ],
    });

    const projection = projectNetWorth(customDocument, { years: 1 });

    expect(projection.points[0]).toMatchObject({
      custom: 10000,
      customByName: { 'Private Equity': 10000 },
      totalNetWorth: 10000,
    });
    expect(projection.points[1]).toMatchObject({
      date: '2027-12-15',
      custom: 10900,
      customByName: { 'Private Equity': 10900 },
      totalNetWorth: 10900,
    });
  });

  it('projects each named Custom account separately', () => {
    const customDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            { type: 'Custom', name: 'Private Equity', balance: '10000.00', annualRate: '0.09' },
            { type: 'Custom', name: 'Real Estate', balance: '5000.00', annualRate: '0.05' },
          ],
        },
      ],
    });

    const projection = projectNetWorth(customDocument, {
      monthlyContributions: {
        brokerage: 0,
        fixedDeposit: 0,
        cash: 0,
        custom: 0,
        customMonthlyContributions: { 'Private Equity': 100, 'Real Estate': 50 },
      },
      years: 1,
    });

    const firstProjected = projection.points[1];
    expect(firstProjected?.customByName['Private Equity'] ?? 0).toBeGreaterThan(11000);
    expect(firstProjected?.customByName['Real Estate'] ?? 0).toBeGreaterThan(5800);
    expect(firstProjected?.custom ?? 0).toBeCloseTo(
      (firstProjected?.customByName['Private Equity'] ?? 0) +
        (firstProjected?.customByName['Real Estate'] ?? 0),
      1,
    );
    expect(firstProjected?.customByName['Private Equity'] ?? 0).not.toBe(
      firstProjected?.customByName['Real Estate'] ?? 0,
    );
  });

  it('compounds each FixedDeposit at its own annualRate', () => {
    const depositDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            { type: 'FixedDeposit', name: 'Low Yield', principal: '10000.00', annualRate: '0.04' },
            { type: 'FixedDeposit', name: 'High Yield', principal: '10000.00', annualRate: '0.06' },
          ],
        },
      ],
    });

    const projection = projectNetWorth(depositDocument, { years: 1 });

    // 10,000 * 1.04 + 10,000 * 1.06 = 21,000
    expect(projection.points[1]?.fixedDeposit).toBe(21000);
  });

  it('uses a Cash account annualRate when provided instead of the document assumption', () => {
    const cashDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [{ type: 'Cash', name: 'HYSA', balance: '10000.00', annualRate: '0.05' }],
        },
      ],
    });

    const projection = projectNetWorth(cashDocument, { years: 1 });

    expect(projection.points[1]?.cash).toBe(10500);
  });

  it('reports the FI target hit date, including when the current portfolio already exceeds it', () => {
    const hitSoon = projectNetWorth(document, {
      fiTarget: 130000,
    });
    expect(hitSoon.fiTargetHitDate).toBe('2027-12-15');

    const alreadyHit = projectNetWorth(document, {
      fiTarget: 100000,
    });
    expect(alreadyHit.fiTargetHitDate).toBe('2025-06-01');

    const neverHit = projectNetWorth(document, {
      fiTarget: 1_000_000_000,
    });
    expect(neverHit.fiTargetHitDate).toBeNull();
  });

  it('rejects an invalid horizon', () => {
    expect(() => projectNetWorth(document, { years: 0 })).toThrow(RangeError);
    expect(() => projectNetWorth(document, { years: 101 })).toThrow(RangeError);
  });

  it('routes direct monthly dollar contributions to each bucket, including custom', () => {
    const customDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            {
              type: 'Brokerage',
              name: 'Brokerage',
              balance: '10000.00',
              holdings: [{ ticker: 'VOO', shares: '10' }],
            },
            {
              type: 'Custom',
              name: 'Private Equity',
              balance: '1000.00',
              annualRate: '0.09',
            },
          ],
        },
      ],
    });

    const projection = projectNetWorth(customDocument, {
      years: 1,
      monthlyContributions: {
        brokerage: 100,
        fixedDeposit: 200,
        cash: 300,
        custom: 400,
      },
    });

    const firstProjected = projection.points[1];
    expect(firstProjected?.date).toBe('2027-12-15');
    expect(firstProjected?.custom ?? 0).toBeGreaterThan(5800);
    expect(firstProjected?.fixedDeposit ?? 0).toBeGreaterThan(2400);
    expect(firstProjected?.cash ?? 0).toBeGreaterThan(3600);
  });

  it('keeps buckets at zero when there are no holdings and no contributions', () => {
    const emptyBucketDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [{ type: 'Cash', name: 'Cash', balance: '1000.00' }],
        },
      ],
    });

    const projection = projectNetWorth(emptyBucketDocument, {
      years: 1,
      monthlyContributions: ZERO_MONTHLY_CONTRIBUTIONS,
    });

    const firstProjected = projection.points[1];
    expect(firstProjected).toMatchObject({
      brokerage: 0,
      fixedDeposit: 0,
      custom: 0,
    });
    expect(firstProjected?.cash).toBeGreaterThan(1000);
  });

  it('clamps leap-day snapshot dates when projecting annual points', () => {
    const leapDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2024-02-29',
          accounts: [{ type: 'Cash', name: 'Cash', balance: '1000.00' }],
        },
      ],
    });

    const projection = projectNetWorth(leapDocument, { years: 1 });

    expect(projection.points[1]?.date).toBe('2025-02-28');
  });

  it('handles a -100% annual return without producing NaN', () => {
    const totalLossDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            { type: 'Cash', name: 'Cash', balance: '1000.00', annualRate: '-1' },
          ],
        },
      ],
    });

    const projection = projectNetWorth(totalLossDocument, { years: 1 });
    const projected = projection.points[1];

    expect(Number.isFinite(projected?.cash)).toBe(true);
    expect(projected?.cash).toBe(0);
  });

  it('projects each brokerage ticker at its expected return and sums them into brokerage', () => {
    const tickerDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            {
              type: 'Brokerage',
              name: 'Brokerage',
              balance: '20000.00',
              holdings: [
                { ticker: 'AAA', shares: '10' },
                { ticker: 'BBB', shares: '10' },
              ],
            },
          ],
        },
      ],
    });

    const projection = projectNetWorth(tickerDocument, {
      years: 1,
      expectedReturns: { 'brokerage:AAA': 0.1, 'brokerage:BBB': 0.05 },
    });

    // 10,000 * 1.10 + 10,000 * 1.05 = 21,500
    expect(projection.points[1]?.brokerage).toBe(21500);
  });

  it('routes explicit per-ticker monthly contributions to each ticker position', () => {
    const tickerDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            {
              type: 'Brokerage',
              name: 'Brokerage',
              balance: '20000.00',
              holdings: [
                { ticker: 'AAA', shares: '10' },
                { ticker: 'BBB', shares: '10' },
              ],
            },
          ],
        },
      ],
    });

    const projectMonths = (
      balance: number,
      annualRate: number,
      monthlyContribution: number,
      months: number,
    ): number => {
      const monthlyRate = Math.pow(1 + annualRate, 1 / 12) - 1;
      let result = balance;
      for (let month = 0; month < months; month += 1) {
        result = result * (1 + monthlyRate) + monthlyContribution;
      }
      return result;
    };
    const round2 = (value: number) => Math.round(value * 100) / 100;

    const forward = projectNetWorth(tickerDocument, {
      years: 1,
      expectedReturns: { 'brokerage:AAA': 0.1, 'brokerage:BBB': 0.05 },
      monthlyContributions: {
        brokerage: 1200,
        fixedDeposit: 0,
        cash: 0,
        custom: 0,
        brokerageMonthlyContributions: { AAA: 1200, BBB: 0 },
      },
    });
    expect(forward.points[1]?.brokerage).toBe(
      round2(projectMonths(10000, 0.1, 1200, 12) + projectMonths(10000, 0.05, 0, 12)),
    );

    const reversed = projectNetWorth(tickerDocument, {
      years: 1,
      expectedReturns: { 'brokerage:AAA': 0.1, 'brokerage:BBB': 0.05 },
      monthlyContributions: {
        brokerage: 1200,
        fixedDeposit: 0,
        cash: 0,
        custom: 0,
        brokerageMonthlyContributions: { AAA: 0, BBB: 1200 },
      },
    });
    expect(reversed.points[1]?.brokerage).toBe(
      round2(projectMonths(10000, 0.1, 0, 12) + projectMonths(10000, 0.05, 1200, 12)),
    );
  });

  it('routes residual explicit brokerage contributions to untickered brokerage balance', () => {
    const mixedDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            {
              type: 'Brokerage',
              name: 'Vanguard Brokerage',
              balance: '10000.00',
              holdings: [{ ticker: 'VOO', shares: '10' }],
            },
            {
              type: 'Brokerage',
              name: 'Settlement Cash',
              balance: '5000.00',
              holdings: [],
            },
          ],
        },
      ],
    });

    const projection = projectNetWorth(mixedDocument, {
      years: 1,
      expectedReturns: { 'brokerage:VOO': 0.1, brokerage: 0.05 },
      monthlyContributions: {
        brokerage: 1500,
        fixedDeposit: 0,
        cash: 0,
        custom: 0,
        brokerageMonthlyContributions: { VOO: 1000 },
      },
    });

    const projectMonths = (
      balance: number,
      annualRate: number,
      monthlyContribution: number,
      months: number,
    ): number => {
      const monthlyRate = Math.pow(1 + annualRate, 1 / 12) - 1;
      let result = balance;
      for (let month = 0; month < months; month += 1) {
        result = result * (1 + monthlyRate) + monthlyContribution;
      }
      return result;
    };
    const expected = Math.round(
      (projectMonths(10000, 0.1, 1000, 12) + projectMonths(5000, 0.05, 500, 12)) * 100,
    ) / 100;

    expect(projection.points[1]?.brokerage).toBe(expected);
  });

  it('overrides Custom account annualRate with an expected return setting', () => {
    const customDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            {
              type: 'Custom',
              name: 'Private Equity',
              balance: '10000.00',
              annualRate: '0.09',
            },
          ],
        },
      ],
    });

    const projection = projectNetWorth(customDocument, {
      years: 1,
      expectedReturns: { 'custom:Private Equity': 0.12 },
    });

    expect(projection.points[1]?.custom).toBe(11200);
  });

  it('supports expected returns above 100 percent', () => {
    const highGrowthDocument = UserDocumentSchema.parse({
      schemaVersion: 1,
      currency: 'USD',
      assumptions: document.assumptions,
      snapshots: [
        {
          date: '2026-12-15',
          accounts: [
            {
              type: 'Brokerage',
              name: 'Brokerage',
              balance: '10000.00',
              holdings: [{ ticker: 'AAA', shares: '10' }],
            },
          ],
        },
      ],
    });

    const projection = projectNetWorth(highGrowthDocument, {
      years: 1,
      expectedReturns: { 'brokerage:AAA': 1.5 },
    });

    // 10,000 * (1 + 1.5) = 25,000 after one year
    expect(projection.points[1]?.brokerage).toBe(25000);
  });

  it('rejects expected returns outside the supported range', () => {
    expect(() =>
      projectNetWorth(document, { expectedReturns: { 'brokerage:VOO': -1.01 } }),
    ).toThrow(RangeError);
    expect(() =>
      projectNetWorth(document, { expectedReturns: { 'brokerage:VOO': 100.01 } }),
    ).toThrow(RangeError);
  });

  it('rejects negative direct monthly contributions', () => {
    expect(() =>
      projectNetWorth(document, {
        monthlyContributions: { brokerage: -1, fixedDeposit: 0, cash: 0, custom: 0 },
      }),
    ).toThrow(RangeError);

    expect(() =>
      projectNetWorth(document, {
        monthlyContributions: {
          brokerage: 0,
          fixedDeposit: 0,
          cash: 0,
          custom: 0,
          customMonthlyContributions: { 'Private Equity': -1 },
        },
      }),
    ).toThrow(RangeError);
  });
});

describe('getLatestSnapshotOrNull', () => {
  it('returns the most recent snapshot regardless of storage order', () => {
    const unsorted = {
      ...document,
      snapshots: [document.snapshots[2]!, document.snapshots[0]!, document.snapshots[1]!],
    };

    expect(getLatestSnapshotOrNull(unsorted)?.date).toBe('2026-12-15');
  });

  it('returns null when the document has no snapshots', () => {
    expect(getLatestSnapshotOrNull({ ...document, snapshots: [] })).toBeNull();
    expect(getLatestSnapshotOrNull(document)?.date).toBe('2026-12-15');
  });
});

describe('summarizeFiTarget', () => {
  it('reports the hit year, years from now, and bucket values at that point', () => {
    const projection = projectNetWorth(document, { fiTarget: 130000 });

    const summary = summarizeFiTarget(projection, '2026-12-15');

    expect(summary).toEqual({
      fiTarget: 130000,
      reached: true,
      hitDate: '2027-12-15',
      hitYear: 2027,
      yearsFromNow: 1,
      balances: {
        brokerage: 90415,
        fixedDeposit: 31425,
        cash: 10605,
        custom: 0,
        customByName: {},
        totalNetWorth: 132445,
      },
    });
  });

  it('reports a target that is already met as reached today', () => {
    const projection = projectNetWorth(document, { fiTarget: 100000 });

    const summary = summarizeFiTarget(projection, '2026-12-15');

    expect(summary.reached).toBe(true);
    expect(summary.hitDate).toBe('2025-06-01');
    expect(summary.hitYear).toBe(2025);
    expect(summary.yearsFromNow).toBe(0);
    expect(summary.balances?.totalNetWorth).toBe(105500);
  });

  it('reports an unreachable target with no balances', () => {
    const projection = projectNetWorth(document, {
      fiTarget: 1_000_000_000,
    });

    const summary = summarizeFiTarget(projection, '2026-12-15');

    expect(summary.reached).toBe(false);
    expect(summary.hitDate).toBeNull();
    expect(summary.hitYear).toBeNull();
    expect(summary.yearsFromNow).toBeNull();
    expect(summary.balances).toBeNull();
  });
});
