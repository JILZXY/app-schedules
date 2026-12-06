import { useEffect, useState } from "react";
import { AppRouter } from "./app/router";
import { useAppStore, type NavSection } from "./app/store";
import { getMainSection, MAIN_LABELS, type MainSection } from "./app/navigation";
import { UpchronosIcon, type IconName } from "./components/icons";
import logoHorizontal from "../../../resources/logo_horizontal.png";
import { GuideOverlay } from "./features/manual/GuideOverlay";
import { GenerationProgress } from "./features/generar/GenerationProgress";

const NAV_ITEMS: ReadonlyArray<{
  id: MainSection;
  label: string;
  icon: IconName;
}> = [
  { id: "inicio", label: "Inicio", icon: "home" },
  { id: "datos", label: "Datos", icon: "table" },
  { id: "horarios", label: "Horarios", icon: "schedule" },
  { id: "archivos", label: "Archivos", icon: "archive" },
];

const CREATE_ITEMS: ReadonlyArray<{
  section: NavSection;
  label: string;
  icon: IconName;
}> = [
  { section: "generar", label: "Generar horario", icon: "generate" },
  { section: "grupos", label: "Registrar grupo", icon: "groups" },
  { section: "asignaturas", label: "Registrar asignatura", icon: "subjects" },
  { section: "docentes", label: "Registrar docente", icon: "teachers" },
];

export function App() {
  const activeView = useAppStore((state) => state.activeView);
  const setActiveView = useAppStore((state) => state.setActiveView);
  const motionPaused = useAppStore((state) => state.motionPauses.length > 0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [lightTheme, setLightTheme] = useState(
    () => document.documentElement.dataset.theme === "light",
  );

  useEffect(() => {
    const theme = lightTheme ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content",
      lightTheme ? "#F6F7FB" : "#0B0B0B",
    );
    try {
      localStorage.setItem("upchronos-theme", theme);
    } catch {
      // The switch remains usable when storage is unavailable.
    }
  }, [lightTheme]);
  const activeSection = getMainSection(activeView);

  const goToSection = (section: NavSection) => {
    setActiveView(section);
    setCreateMenuOpen(false);
  };

  const createItem = (section: NavSection) => {
    if (section === "grupos" || section === "asignaturas" || section === "docentes") {
      useAppStore.getState().openCreate(section);
      setCreateMenuOpen(false);
    } else goToSection(section);
  };

  useEffect(() => {
    if (!createMenuOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest(".sidebar-create-wrap")) setCreateMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCreateMenuOpen(false);
        document.querySelector<HTMLButtonElement>(".sidebar-create-button")?.focus();
      }
    };
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("pointerdown", dismiss); window.removeEventListener("keydown", escape); };
  }, [createMenuOpen]);

  return (
    <div
      data-motion-paused={motionPaused}
      className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}
    >
      <aside className="app-sidebar" aria-label="Navegación principal">
        <div className="sidebar-account">
          <img className="sidebar-brand-mark" src={logoHorizontal} alt="upchronos" />
          <button
            type="button"
            className="sidebar-collapse-button"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? "Expandir navegación" : "Contraer navegación"}
            title={sidebarCollapsed ? "Expandir navegación" : "Contraer navegación"}
          >
            <UpchronosIcon name={sidebarCollapsed ? "expand" : "collapse"} />
          </button>
        </div>

        <div className="sidebar-actions">
          <div className="sidebar-create-wrap">
            <button
              type="button"
              className="sidebar-create-button"
              onClick={() => setCreateMenuOpen((open) => !open)}
              aria-expanded={createMenuOpen}
              aria-label="Crear"
              aria-haspopup="menu"
              aria-controls={createMenuOpen ? "sidebar-create-menu" : undefined}
              title="Crear"
            >
              <UpchronosIcon name="plus" />
              <span>Crear</span>
              <UpchronosIcon name="chevron-down" className="sidebar-create-chevron" />
            </button>
            {createMenuOpen && (
              <div id="sidebar-create-menu" className="sidebar-create-menu" role="menu" aria-label="Crear" onKeyDown={(event) => {
                const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
                const index = items.indexOf(document.activeElement as HTMLButtonElement);
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
                }
              }}>
                {CREATE_ITEMS.map(({ section, label, icon }) => (
                  <button
                    key={section}
                    type="button"
                    role="menuitem"
                    onClick={() => createItem(section)}
                  >
                    <UpchronosIcon name={icon} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

        </div>

        <div className="sidebar-scroll">
          <nav className="sidebar-nav" aria-label="Secciones principales">
            {NAV_ITEMS.map(({ id, label, icon }) => {
              const isActive = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => goToSection(id)}
                  title={label}
                  aria-label={label}
                  aria-current={isActive ? "page" : undefined}
                  className={`sidebar-nav-item ${isActive ? "is-active" : ""}`}
                >
                  <span className="sidebar-icon-bubble">
                    <UpchronosIcon name={icon} />
                  </span>
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>
        <div className="sidebar-footer">
          <button type="button" onClick={() => goToSection("manual")} title="Manual" aria-label="Manual" aria-current={activeSection === "manual" ? "page" : undefined} className={`sidebar-nav-item ${activeSection === "manual" ? "is-active" : ""}`}>
            <span className="sidebar-icon-bubble"><UpchronosIcon name="manual" /></span>
            <span>Manual</span>
          </button>
        </div>
      </aside>

      <main className="app-main">
        <div className="page-heading">
          <h1>{MAIN_LABELS[activeSection]}</h1>
          <button
            type="button"
            role="switch"
            aria-checked={lightTheme}
            aria-label="Modo claro"
            title={lightTheme ? "Cambiar a modo oscuro" : "Cambiar a modo claro"}
            className="theme-switch"
            onClick={() => setLightTheme((value) => !value)}
          >
            <span aria-hidden="true">Oscuro</span>
            <span aria-hidden="true">Claro</span>
          </button>
        </div>

        <GenerationProgress />

        <div className="page-content">
          <div key={activeView} data-guide-view={activeView} className="screen-enter min-h-full">
            <AppRouter />
          </div>
        </div>
      </main>
      <GuideOverlay />
    </div>
  );
}

export default App;
