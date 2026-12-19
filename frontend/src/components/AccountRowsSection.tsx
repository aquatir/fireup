import { Button, Group, NumberInput, Stack, TextInput, Title } from '@mantine/core';
import { MAX_ANNUAL_RATE_PERCENT, MIN_ANNUAL_RATE_PERCENT } from '../api/userDocumentSchema';

export interface EditableAccountRow {
  id: string;
  name: string;
  annualRatePercent: number | string;
}

export interface AccountRowsSectionProps<T extends EditableAccountRow> {
  title: string;
  amountLabel: string;
  rateLabel: string;
  namePlaceholder: string;
  addLabel: string;
  rows: T[];
  getAmount: (row: T) => number | string;
  onNameChange: (row: T, value: string) => void;
  onAmountChange: (row: T, value: number | string) => void;
  onRateChange: (row: T, value: number | string) => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
}

export function AccountRowsSection<T extends EditableAccountRow>({
  title,
  amountLabel,
  rateLabel,
  namePlaceholder,
  addLabel,
  rows,
  getAmount,
  onNameChange,
  onAmountChange,
  onRateChange,
  onRemove,
  onAdd,
}: AccountRowsSectionProps<T>) {
  return (
    <div>
      <Title order={5} mb="xs">
        {title}
      </Title>
      <Stack gap="sm">
        {rows.map((row) => (
          <Group key={row.id} align="flex-end" gap="sm" wrap="wrap">
            <TextInput
              label="Name"
              placeholder={namePlaceholder}
              value={row.name}
              onChange={(event) => onNameChange(row, event.currentTarget.value)}
              w={220}
            />
            <NumberInput
              label={amountLabel}
              prefix="$"
              thousandSeparator=","
              min={0}
              decimalScale={2}
              value={getAmount(row)}
              onChange={(value) => onAmountChange(row, value)}
              w={170}
            />
            <NumberInput
              label={rateLabel}
              suffix="%"
              min={MIN_ANNUAL_RATE_PERCENT}
              max={MAX_ANNUAL_RATE_PERCENT}
              decimalScale={2}
              value={row.annualRatePercent}
              onChange={(value) => onRateChange(row, value)}
              w={140}
            />
            <Button
              size="xs"
              color="red"
              variant="subtle"
              onClick={() => onRemove(row.id)}
            >
              Remove
            </Button>
          </Group>
        ))}
      </Stack>
      <Group mt="sm">
        <Button size="xs" variant="light" onClick={onAdd}>
          {addLabel}
        </Button>
      </Group>
    </div>
  );
}
