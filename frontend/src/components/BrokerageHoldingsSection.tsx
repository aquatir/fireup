import { Button, Group, NumberInput, Select, Stack, Text, TextInput, Title } from '@mantine/core';
import type { Currency } from '../api/userDocumentSchema';
import type { HoldingRow, HoldingValuation } from '../domain/snapshotDraft';
import { formatMoney } from '../utils/format';

export interface BrokerageHoldingsSectionProps {
  brokerageName: string;
  onBrokerageNameChange: (name: string) => void;
  holdings: HoldingRow[];
  tickerOptions: Array<{ value: string; label: string }>;
  valuationById: Map<string, HoldingValuation>;
  priceErrors: Record<string, string>;
  date: string;
  brokerageBalance: number;
  hasHoldingsWithTicker: boolean;
  currency: Currency;
  onUpdateHolding: (id: string, patch: Partial<HoldingRow>) => void;
  onRemoveHolding: (id: string) => void;
  onAddHolding: () => void;
}

export function BrokerageHoldingsSection({
  brokerageName,
  onBrokerageNameChange,
  holdings,
  tickerOptions,
  valuationById,
  priceErrors,
  date,
  brokerageBalance,
  hasHoldingsWithTicker,
  currency,
  onUpdateHolding,
  onRemoveHolding,
  onAddHolding,
}: BrokerageHoldingsSectionProps) {
  return (
    <div>
      <Title order={5} mb="xs">
        Brokerage Holdings
      </Title>
      <TextInput
        label="Brokerage account name"
        value={brokerageName}
        onChange={(event) => {
          onBrokerageNameChange(event.currentTarget.value);
        }}
        mb="sm"
      />
      {holdings.length === 0 && (
        <Text size="sm" c="dimmed">
          No holdings yet. Add a ticker and specify the number of shares.
        </Text>
      )}
      <Stack gap="sm">
        {holdings.map((holding) => {
          const valuation = valuationById.get(holding.id);
          const priceKey = holding.ticker ? `${holding.ticker}:${date}` : null;
          return (
            <Group key={holding.id} align="flex-end" gap="sm" wrap="wrap">
              <Select
                label="Ticker"
                placeholder="Type to search"
                searchable
                nothingFoundMessage="No matching ticker"
                data={tickerOptions}
                value={holding.ticker}
                onChange={(value) => onUpdateHolding(holding.id, { ticker: value })}
                w={170}
              />
              <NumberInput
                label="Shares"
                min={0}
                decimalScale={6}
                value={holding.shares}
                onChange={(value) => onUpdateHolding(holding.id, { shares: value })}
                w={130}
              />
              <div style={{ minWidth: 210 }}>
                {valuation?.state === 'priced' && valuation.price && (
                  <Text size="xs" c="dimmed">
                    {formatMoney(valuation.price.closePrice, valuation.price.currency)} as of{' '}
                    {valuation.price.priceDate}
                  </Text>
                )}
                {valuation?.state === 'loading' && (
                  <Text size="xs" c="dimmed">
                    Loading price...
                  </Text>
                )}
                {valuation?.state === 'missing' && (
                  <Text size="xs" c="orange">
                    No price available on or before {date}
                  </Text>
                )}
                {valuation?.state === 'error' && priceKey && (
                  <Text size="xs" c="red">
                    {priceErrors[priceKey] ?? 'Unable to load price'}
                  </Text>
                )}
                {valuation?.state === 'priced' && valuation.price && (
                  <Text size="sm" fw={600}>
                    {formatMoney(valuation.value, valuation.price.currency)}
                  </Text>
                )}
              </div>
              <Button
                size="xs"
                color="red"
                variant="subtle"
                onClick={() => onRemoveHolding(holding.id)}
              >
                Remove
              </Button>
            </Group>
          );
        })}
      </Stack>
      <Group justify="space-between" align="center" mt="sm">
        <Button size="xs" variant="light" onClick={onAddHolding}>
          + Add Holding
        </Button>
        {hasHoldingsWithTicker && (
          <Text size="sm" fw={600}>
            Brokerage value: {formatMoney(brokerageBalance, currency)}
          </Text>
        )}
      </Group>
    </div>
  );
}
