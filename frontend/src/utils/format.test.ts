import { describe, expect, it } from 'vitest';
import { escapeHtml, formatCompactMoney, formatMoney, formatRatePercent } from './format';

describe('formatMoney', () => {
  it('formats numeric and decimal-string amounts with two decimals', () => {
    expect(formatMoney('125000.00', 'USD')).toBe('$125,000.00');
    expect(formatMoney(86500, 'USD')).toBe('$86,500.00');
  });
});

describe('formatCompactMoney', () => {
  it('formats large amounts compactly for axis labels', () => {
    expect(formatCompactMoney(778097.67, 'USD')).toBe('$778.1K');
    expect(formatCompactMoney(1_500_000, 'USD')).toBe('$1.5M');
  });
});

describe('formatRatePercent', () => {
  it('converts decimal rate strings to percentages', () => {
    expect(formatRatePercent('0.07')).toBe('7%');
    expect(formatRatePercent('0.0475')).toBe('4.75%');
    expect(formatRatePercent('0.01')).toBe('1%');
  });
});

describe('escapeHtml', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml(`<img src=x onerror="alert('x')"> & more`)).toBe(
      '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt; &amp; more',
    );
  });
});
