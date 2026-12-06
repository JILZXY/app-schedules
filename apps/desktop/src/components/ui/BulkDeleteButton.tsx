import { ConfirmDeleteButton } from "./ConfirmDeleteButton";

interface BulkDeleteButtonProps {
  label: string;
  itemLabel: string;
  itemLabelSingular: string;
  count: number;
  onConfirm: () => Promise<void>;
  disabled?: boolean;
}

export function BulkDeleteButton({
  label,
  itemLabel,
  itemLabelSingular,
  count,
  onConfirm,
  disabled = false,
}: BulkDeleteButtonProps) {
  const countedItems = `${count} ${count === 1 ? itemLabelSingular : itemLabel}`;

  return (
    <ConfirmDeleteButton
      dataGuide="bulk-delete"
      targetLabel={countedItems}
      buttonLabel={label}
      showButtonLabel
      buttonSize="md"
      confirmLabel={`Sí, eliminar ${countedItems}`}
      confirmationMessage={`Se eliminarán ${countedItems}. Esta acción no se puede deshacer.`}
      disabled={disabled || count === 0}
      onConfirm={onConfirm}
    />
  );
}
