import { Check } from "lucide-react";
import { COLOR_PALETTE, getContrastTextColor } from "../lib/colors";

interface ColorPickerProps {
  value: string;
  onChange: (color: string) => void;
  label?: string;
}

export function ColorPicker({
  value,
  onChange,
  label = "Color",
}: ColorPickerProps) {
  const normalized = value.trim().toUpperCase();

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--text-main)]">{label}</span>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          {normalized}
        </span>
      </div>
      <div className="grid grid-cols-8 gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-2">
        {COLOR_PALETTE.map((hex) => {
          const selected = hex === normalized;
          return (
            <button
              key={hex}
              type="button"
              onClick={() => onChange(hex)}
              title={hex}
              aria-label={`Elegir color ${hex}`}
              aria-pressed={selected}
              style={{
                backgroundColor: hex,
                color: getContrastTextColor(hex),
              }}
              className={`flex h-7 w-full cursor-pointer items-center justify-center rounded-lg border transition-transform ${
                selected
                  ? "scale-105 border-[var(--navy-primary)] ring-2 ring-[var(--navy-primary)]/30"
                  : "border-black/10 hover:scale-105"
              }`}
            >
              {selected && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
