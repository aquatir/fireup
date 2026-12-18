import {
  Alert,
  Button,
  Divider,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import type { Currency, PortfolioSnapshot } from '../api/userDocumentSchema';
import { useSnapshotDraftForm } from '../hooks/useSnapshotDraftForm';
import { AccountRowsSection } from './AccountRowsSection';
import { BrokerageHoldingsSection } from './BrokerageHoldingsSection';

interface SnapshotEditorModalProps {
  opened: boolean;
  onClose: () => void;
  initialSnapshot?: PortfolioSnapshot | null;
  onSave: (snapshot: PortfolioSnapshot) => void;
  currency: Currency;
}

export function SnapshotEditorModal({
  opened,
  onClose,
  initialSnapshot,
  onSave,
  currency,
}: SnapshotEditorModalProps) {
  const {
    date,
    setDate,
    brokerageName,
    setBrokerageName,
    holdings,
    fixedDeposits,
    cashAccounts,
    customAccounts,
    tickerOptions,
    tickerLoadError,
    valuationById,
    priceErrors,
    brokerageBalance,
    hasHoldingsWithTicker,
    hasUnpricedHolding,
    saveError,
    restoredDraft,
    updateHolding,
    removeHolding,
    addHolding,
    updateFixedDeposit,
    removeFixedDeposit,
    addFixedDeposit,
    updateCashAccount,
    removeCashAccount,
    addCashAccount,
    updateCustomAccount,
    removeCustomAccount,
    addCustomAccount,
    handleSave,
  } = useSnapshotDraftForm({ opened, onClose, initialSnapshot, onSave });

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={initialSnapshot ? 'Edit Portfolio Snapshot' : 'Add Portfolio Snapshot'}
      size="xl"
    >
      <Stack gap="lg">
        {restoredDraft && (
          <Alert color="blue" variant="light" title="Draft restored">
            Restored your unsaved draft for this snapshot from local storage.
          </Alert>
        )}
        {tickerLoadError && (
          <Alert color="yellow" variant="light" title="Ticker list unavailable">
            {tickerLoadError}
          </Alert>
        )}
        {saveError && (
          <Alert color="red" variant="light" title="Cannot save snapshot">
            {saveError}
          </Alert>
        )}

        <TextInput
          label="Snapshot date"
          type="date"
          value={date}
          onChange={(event) => {
            setDate(event.currentTarget.value);
          }}
          w={200}
        />

        <BrokerageHoldingsSection
          brokerageName={brokerageName}
          onBrokerageNameChange={setBrokerageName}
          holdings={holdings}
          tickerOptions={tickerOptions}
          valuationById={valuationById}
          priceErrors={priceErrors}
          date={date}
          brokerageBalance={brokerageBalance}
          hasHoldingsWithTicker={hasHoldingsWithTicker}
          onUpdateHolding={updateHolding}
          onRemoveHolding={removeHolding}
          onAddHolding={addHolding}
          currency={currency}
        />

        <Divider />

        <AccountRowsSection
          title="Fixed Deposits"
          amountLabel="Principal"
          rateLabel="Annual yield"
          namePlaceholder="e.g. 12-Month Treasury CD"
          addLabel="+ Add Fixed Deposit"
          rows={fixedDeposits}
          getAmount={(row) => row.principal}
          onNameChange={(row, nextName) =>
            updateFixedDeposit(row.id, { name: nextName })
          }
          onAmountChange={(row, value) =>
            updateFixedDeposit(row.id, { principal: value })
          }
          onRateChange={(row, value) =>
            updateFixedDeposit(row.id, { annualRatePercent: value })
          }
          onRemove={removeFixedDeposit}
          onAdd={addFixedDeposit}
        />

        <Divider />

        <AccountRowsSection
          title="Cash"
          amountLabel="Balance"
          rateLabel="Annual yield"
          namePlaceholder="e.g. Emergency Reserve"
          addLabel="+ Add Cash"
          rows={cashAccounts}
          getAmount={(row) => row.balance}
          onNameChange={(row, nextName) =>
            updateCashAccount(row.id, { name: nextName })
          }
          onAmountChange={(row, value) =>
            updateCashAccount(row.id, { balance: value })
          }
          onRateChange={(row, value) =>
            updateCashAccount(row.id, { annualRatePercent: value })
          }
          onRemove={removeCashAccount}
          onAdd={addCashAccount}
        />

        <Divider />

        <AccountRowsSection
          title="Custom Instruments"
          amountLabel="Current value"
          rateLabel="Annual growth"
          namePlaceholder="e.g. Private Equity"
          addLabel="+ Add Custom Instrument"
          rows={customAccounts}
          getAmount={(row) => row.balance}
          onNameChange={(row, nextName) =>
            updateCustomAccount(row.id, { name: nextName })
          }
          onAmountChange={(row, value) =>
            updateCustomAccount(row.id, { balance: value })
          }
          onRateChange={(row, value) =>
            updateCustomAccount(row.id, { annualRatePercent: value })
          }
          onRemove={removeCustomAccount}
          onAdd={addCustomAccount}
        />

        <Text size="xs" c="dimmed">
          Your in-progress edits are auto-saved as a local draft until the snapshot is saved.
        </Text>

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={hasUnpricedHolding}>
            Save Snapshot
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
