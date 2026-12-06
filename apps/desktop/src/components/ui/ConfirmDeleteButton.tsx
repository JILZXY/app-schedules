import { useState } from "react";
import { Trash2 } from "../icons";
import { Button } from "./Button";
import { Modal } from "./Modal";

interface ConfirmDeleteButtonProps {
  targetLabel: string;
  onConfirm: () => Promise<void>;
  buttonLabel?: string;
  showButtonLabel?: boolean;
  buttonSize?: "sm" | "md";
  confirmLabel?: string;
  processingLabel?: string;
  dialogTitle?: string;
  modalSubtitle?: string;
  confirmationMessage?: string;
  disabled?: boolean;
  dataGuide?: string;
}

export function ConfirmDeleteButton({
  targetLabel,
  onConfirm,
  buttonLabel = "Eliminar",
  showButtonLabel = false,
  buttonSize = "sm",
  confirmLabel = "Eliminar",
  processingLabel = "Eliminando...",
  dialogTitle = "Confirmar eliminación",
  modalSubtitle = "Esta acción no se puede deshacer.",
  confirmationMessage = `Se eliminará ${targetLabel}. Esta acción no se puede deshacer.`,
  disabled = false,
  dataGuide,
}: ConfirmDeleteButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        data-guide={dataGuide}
        variant="danger"
        size={buttonSize}
        className={showButtonLabel ? "" : "!h-9 !w-9 !p-0"}
        onClick={() => {
          setOpen(true);
          setError(null);
        }}
        disabled={disabled || busy}
        title={buttonLabel}
        aria-label={buttonLabel}
      >
        <Trash2 className="h-4 w-4" />
        {showButtonLabel && buttonLabel}
      </Button>

      <Modal
        open={open}
        title={dialogTitle}
        subtitle={modalSubtitle}
        onClose={() => !busy && setOpen(false)}
      >
        <div className="flex flex-col gap-4 text-sm">
          <p className="text-[var(--text-main)]">{confirmationMessage}</p>
          {error && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={() => void confirm()} disabled={busy}>
              {busy ? processingLabel : confirmLabel}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
