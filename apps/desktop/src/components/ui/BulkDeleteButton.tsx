import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "./Button";
import { Modal } from "./Modal";

interface BulkDeleteButtonProps {
  label: string;
  itemLabel: string;
  itemLabelSingular: string;
  count: number;
  onConfirm: () => Promise<void>;
  disabled?: boolean;
}

export function BulkDeleteButton({ label, itemLabel, itemLabelSingular, count, onConfirm, disabled = false }: BulkDeleteButtonProps) {
  const [open, setOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const countedItems = `${count} ${count === 1 ? itemLabelSingular : itemLabel}`;

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      setOpen(false);
      setAcknowledged(false);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button variant="danger" onClick={() => { setOpen(true); setAcknowledged(false); setError(null); }} disabled={disabled || busy || count === 0}>
      <Trash2 className="h-3.5 w-3.5" />
      {label}
    </Button>
    <Modal open={open} title={`Confirmar borrado de ${itemLabel}`} subtitle="Esta acción no se puede deshacer." onClose={() => !busy && setOpen(false)}>
      <div className="flex flex-col gap-4 text-xs">
        <p className="text-[var(--text-main)]">Vas a eliminar {countedItems}. Esta acción no se puede deshacer.</p>
        <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800">
          <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} disabled={busy} />
          <span>Confirmo que quiero eliminar {countedItems}.</span>
        </label>
        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{error}</div>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>Cancelar</Button>
          <Button variant="danger" onClick={confirm} disabled={!acknowledged || busy}>
            {busy ? "Eliminando..." : `Sí, eliminar ${countedItems}`}
          </Button>
        </div>
      </div>
    </Modal>
  </>;
}
