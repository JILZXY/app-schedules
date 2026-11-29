import {
  AsignaturasView,
  DocentesView,
  GruposView,
} from "../features/datos";
import {
  DisponibilidadEditor,
  MascaraEncuentroModal,
} from "../features/disponibilidad";
import { ImportarView } from "../features/importar";
import { useAppStore, type NavSection } from "./store";

const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"] as const;

const HORAS = [
  { hora: 1, rango: "08:00–09:00" },
  { hora: 2, rango: "09:00–10:00" },
  { hora: 3, rango: "10:00–11:00" },
  { hora: 4, rango: "11:00–12:00" },
  { hora: 5, rango: "12:00–13:00" },
  { hora: 6, rango: "13:00–14:00" },
  { hora: 7, rango: "14:00–15:00" },
  { hora: 8, rango: "15:00–16:00" },
] as const;

const PLACEHOLDER_COPY: Record<
  Extract<NavSection, "inicio" | "generar">,
  { titulo: string; detalle: string }
> = {
  inicio: {
    titulo: "Inicio",
    detalle:
      "Panel de KPIs de calidad (% en bloques de 2 h, huecos internos, horas sueltas) disponible en Fase 4.",
  },
  generar: {
    titulo: "Generar horario",
    detalle:
      "Ejecución local del solver OR-Tools CP-SAT disponible en Fase 3.",
  },
};

function HorariosEmptyView() {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-main)]">
            Horario semanal
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Vista primaria por grupo · Sin datos cargados todavía
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-app)] px-3 py-1 font-medium text-[var(--text-muted)]">
            Borrador · 0/0 horas colocadas
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border-soft)] bg-[#faf9f6]">
                <th className="w-32 px-4 py-3 text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                  Hora
                </th>
                {DIAS.map((dia) => (
                  <th
                    key={dia}
                    className="min-w-36 border-l border-[var(--border-soft)] px-4 py-3 text-center text-xs font-semibold tracking-wide text-[var(--text-main)] uppercase"
                  >
                    {dia}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {HORAS.map(({ hora, rango }) => (
                <tr
                  key={hora}
                  className="border-b border-[var(--border-soft)] last:border-b-0"
                >
                  <td className="bg-[#faf9f6] px-4 py-3 align-middle">
                    <div className="text-xs font-semibold text-[var(--text-main)]">
                      Hora {hora}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {rango}
                    </div>
                  </td>
                  {DIAS.map((dia) => (
                    <td
                      key={`${dia}-${hora}`}
                      className="empty-slot-pattern h-14 border-l border-[var(--border-soft)] p-1.5 align-middle"
                    >
                      <div className="flex h-full w-full items-center justify-center rounded-lg border border-dashed border-transparent text-[11px] text-[var(--text-muted)]/60">
                        —
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function AppRouter() {
  const activeView = useAppStore((state) => state.activeView);

  if (activeView === "horarios") {
    return <HorariosEmptyView />;
  }

  if (activeView === "grupos") {
    return (
      <GruposView
        renderDisponibilidad={(props) => <DisponibilidadEditor {...props} />}
        renderMascaraEncuentro={(props) => <MascaraEncuentroModal {...props} />}
      />
    );
  }

  if (activeView === "asignaturas") {
    return (
      <AsignaturasView
        renderDisponibilidad={(props) => <DisponibilidadEditor {...props} />}
      />
    );
  }

  if (activeView === "docentes") {
    return (
      <DocentesView
        renderDisponibilidad={(props) => <DisponibilidadEditor {...props} />}
      />
    );
  }

  if (activeView === "importar") {
    return <ImportarView />;
  }

  const copy = PLACEHOLDER_COPY[activeView];

  return (
    <section className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 shadow-xs">
      <h1 className="text-lg font-semibold text-[var(--text-main)]">
        {copy.titulo}
      </h1>
      <p className="mt-2 text-sm text-[var(--text-muted)]">{copy.detalle}</p>
    </section>
  );
}
