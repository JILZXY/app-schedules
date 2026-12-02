import type { ComponentType } from "react";
import {
  BookOpen,
  CalendarDays,
  Download,
  GraduationCap,
  Home,
  BookMarked,
  Archive,
  Play,
  Upload,
  Users,
} from "lucide-react";
import { AppRouter } from "./app/router";
import { useAppStore, type NavSection } from "./app/store";

const NAV_ITEMS: ReadonlyArray<{
  id: NavSection;
  label: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { id: "inicio", label: "Inicio", icon: Home },
  { id: "horarios", label: "Horarios", icon: CalendarDays },
  { id: "grupos", label: "Grupos", icon: GraduationCap },
  { id: "asignaturas", label: "Asignaturas", icon: BookOpen },
  { id: "docentes", label: "Docentes", icon: Users },
  { id: "importar", label: "Importar", icon: Upload },
  { id: "generar", label: "Generar", icon: Play },
  { id: "exportar", label: "Exportar", icon: Download },
  { id: "manual", label: "Manual", icon: BookMarked },
  { id: "archivos", label: "Archivos", icon: Archive },
];

export function App() {
  const activeView = useAppStore((state) => state.activeView);
  const setActiveView = useAppStore((state) => state.setActiveView);
  const motionPaused = useAppStore((state) => state.motionPauses.length > 0);
  const activeIndex = NAV_ITEMS.findIndex((item) => item.id === activeView);

  return (
    <div data-motion-paused={motionPaused} className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-main)]">
      <header className="flex h-14 shrink-0 items-center justify-between bg-[var(--navy-primary)] px-4 text-white shadow-xs">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold tracking-tight">Horarios</span>
          <span className="rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-medium text-white/90">
            Local · Sin conexión
          </span>
        </div>
        <div className="text-xs text-white/80">Borrador · 0/0 h</div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Navegación principal"
          className="relative flex w-16 shrink-0 flex-col items-center gap-1.5 border-r border-[var(--border-soft)] bg-[var(--bg-card)] px-1 py-3"
        >
          <span
            className="nav-indicator"
            style={{ transform: `translateY(${activeIndex * 38}px)` }}
            aria-hidden="true"
          />
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                title={label}
                aria-label={label}
                aria-current={isActive ? "page" : undefined}
                className={`relative z-10 flex w-full cursor-pointer flex-col items-center gap-1 rounded-xl px-1.5 py-2 text-[11px] font-medium transition-colors ${
                  isActive
                    ? "text-white"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-app)] hover:text-[var(--text-main)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
              </button>
            );
          })}
        </aside>

        <main className="min-w-0 flex-1 overflow-auto p-5">
          <div key={activeView} className="screen-enter min-h-full">
            <AppRouter />
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
