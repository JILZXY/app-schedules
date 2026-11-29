interface GrupoBadgeProps {
  id: string;
  cargaTotal?: number;
}

export function GrupoBadge({ id, cargaTotal }: GrupoBadgeProps) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-soft)] bg-[#faf9f6] px-2.5 py-1 text-xs font-semibold text-[var(--text-main)]">
      <span className="h-2 w-2 rounded-full bg-[var(--navy-primary)]" />
      <span>{id}</span>
      {typeof cargaTotal === "number" && (
        <span className="font-normal text-[var(--text-muted)]">
          {cargaTotal}/40 h
        </span>
      )}
    </span>
  );
}
