import { describe, expect, it } from 'vitest';
import sampleDocumentJson from '../../../fixtures/sample-user-document.json';
import { UserDocumentSchema } from './userDocumentSchema';

describe('sample-user-document fixture contract', () => {
  it('validates against the current frontend document schema', () => {
    const document = UserDocumentSchema.parse(sampleDocumentJson);

    expect(document.schemaVersion).toBe(1);
    expect(document.currency).toBe('USD');
    expect(document.snapshots).toHaveLength(3);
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
});
