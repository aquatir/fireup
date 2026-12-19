// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MantineProvider } from '@mantine/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AllocationEntry } from '../domain/allocation';
import type { ExpectedReturnRowInfo } from '../domain/expectedReturns';
import { ProjectionControls, type ProjectionControlsProps } from './ProjectionControls';

const vooTickerEntry: AllocationEntry = {
  kind: 'brokerageTicker',
  key: 'brokerage:VOO',
  label: 'VOO',
  bucket: 'brokerage',
  ticker: 'VOO',
  weight: 10000,
};

const tickerInfo: ExpectedReturnRowInfo = {
  kind: 'ticker',
  ticker: 'VOO',
  latestReturn: {
    ticker: 'VOO',
    priceDate: '2026-12-11',
    returnFullTime: 0.1,
    return30y: 0.09,
    return10y: 0.08,
  },
  mode: '30y',
  effectiveRate: 0.09,
  warning: null,
};

function baseProps(overrides: Partial<ProjectionControlsProps> = {}): ProjectionControlsProps {
  return {
    monthlyContribution: 0,
    onMonthlyContributionChange: vi.fn(),
    fiTarget: 0,
    onFiTargetChange: vi.fn(),
    activeAllocations: [vooTickerEntry],
    allocationPercents: { 'brokerage:VOO': 100 },
    onAllocationPercentsChange: vi.fn(),
    allocationTotal: 100,
    returnInfoByKey: { 'brokerage:VOO': tickerInfo },
    onExpectedReturnChange: vi.fn(),
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root | null = null;

async function renderControls(props: ProjectionControlsProps) {
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MantineProvider defaultColorScheme="light">
        <ProjectionControls {...props} />
      </MantineProvider>,
    );
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function expectedReturnInput(): HTMLInputElement {
  const inputs = container.querySelectorAll('input');
  const last = inputs[inputs.length - 1];
  if (!last) {
    throw new Error('Expected return input was not rendered');
  }
  return last;
}

describe('ProjectionControls', () => {
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
    container = document.createElement('div');
    document.body.appendChild(container);
    root = null;
  });

  afterEach(async () => {
    await act(async () => {
      root?.unmount();
    });
    root = null;
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('does not emit a 0% custom override when typing "-" and restores the value on blur', async () => {
    const onExpectedReturnChange = vi.fn();
    await renderControls(baseProps({ onExpectedReturnChange }));

    const input = expectedReturnInput();
    await act(async () => {
      setInputValue(input, '-');
    });
    expect(onExpectedReturnChange).not.toHaveBeenCalled();

    await act(async () => {
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(onExpectedReturnChange).not.toHaveBeenCalled();
    expect(expectedReturnInput().value).toBe('9%');
  });

  it('emits a custom override when typing a negative return', async () => {
    const onExpectedReturnChange = vi.fn();
    await renderControls(baseProps({ onExpectedReturnChange }));

    const input = expectedReturnInput();
    await act(async () => {
      setInputValue(input, '-5');
    });

    expect(onExpectedReturnChange).toHaveBeenCalledWith('brokerage:VOO', {
      mode: 'custom',
      annualRate: '-0.05',
    });
  });

  it('allows entering an expected return above 100 percent', async () => {
    const onExpectedReturnChange = vi.fn();
    await renderControls(baseProps({ onExpectedReturnChange }));

    const input = expectedReturnInput();
    await act(async () => {
      setInputValue(input, '150');
    });

    expect(onExpectedReturnChange).toHaveBeenCalledWith('brokerage:VOO', {
      mode: 'custom',
      annualRate: '1.5',
    });
  });

  it('calls onExpectedReturnChange when a ticker preset is clicked', async () => {
    const onExpectedReturnChange = vi.fn();
    await renderControls(baseProps({ onExpectedReturnChange }));

    const presetButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.startsWith('10y'),
    );
    expect(presetButton).toBeTruthy();

    await act(async () => {
      presetButton?.click();
    });

    expect(onExpectedReturnChange).toHaveBeenCalledWith('brokerage:VOO', { mode: '10y' });
  });

  it('does not render return controls for readonly allocations', async () => {
    await renderControls(
      baseProps({
        activeAllocations: [
          {
            kind: 'fixedDeposit',
            key: 'fixedDeposit',
            label: 'Fixed Deposit',
            bucket: 'fixedDeposit',
            weight: 5000,
          },
        ],
        allocationPercents: { fixedDeposit: 100 },
        returnInfoByKey: { fixedDeposit: { kind: 'readonly' } },
      }),
    );

    expect(container.querySelectorAll('input')).toHaveLength(3);
    expect(
      Array.from(container.querySelectorAll('button')).some((button) =>
        button.textContent?.includes('30y'),
      ),
    ).toBe(false);
  });
});
