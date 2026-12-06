import type { NavSection } from "../../app/store";
import type { IconName } from "../../components/icons";

export interface GuideStep {
  id: string;
  title: string;
  text: string;
  tip: string;
  target: string;
  view?: NavSection;
}

export interface GuideStage {
  id: string;
  title: string;
  description: string;
  view: NavSection;
  icon: IconName;
  steps: GuideStep[];
}

const anchor = (name: string) => `[data-guide="${name}"]`;

export const ROADMAP: GuideStage[] = [
  {
    id: "orientacion", title: "Inicio e interfaz", description: "Navegación, apariencia y resumen académico.", view: "inicio", icon: "home",
    steps: [
      { id: "navigation", title: "Navegación principal", text: "El lateral organiza Inicio, Datos, Horarios y Archivos. El Manual queda al pie. Crear abre formularios y la generación de horarios.", tip: "Puedes contraer el lateral sin perder los accesos. Los nombres aparecen al pasar el puntero.", target: ".sidebar-nav" },
      { id: "appearance", title: "Tema de la interfaz", text: "La píldora superior alterna entre oscuro y claro. Tu elección se conserva en este equipo.", tip: "Los bloques del calendario conservan sus colores en ambos modos.", target: ".theme-switch" },
      { id: "summary", title: "Resumen de carga académica", text: "Consulta grupos, asignaturas, docentes y encuentros. Cada contador abre su sección.", tip: "Las horas semanales resumen la carga registrada, no las horas ya colocadas en el calendario.", target: anchor("summary") },
      { id: "quality", title: "Indicadores de calidad", text: "Los KPIs muestran bloques de dos horas, huecos, clases sueltas y distancia a la mejor solución conocida.", tip: "Metas de referencia: bloques de 2 h ≥ 85 %, huecos por grupo ≤ 1, por docente ≤ 2 y sueltas evitables = 0. Aparecen al generar una versión.", target: anchor("kpis") },
      { id: "cleanup", title: "Reconoce los controles de borrado", text: "Los botones de eliminar abren una confirmación con la cantidad de registros. El borrado total del Inicio afecta al periodo activo.", tip: "Es irreversible. Para conservar tus datos antes de limpiar, usa el flujo de Archivos: guarda la copia, verifícala y después confirma la limpieza.", target: anchor("bulk-delete") },
    ],
  },
  {
    id: "importacion", title: "Importación de datos", description: "Plantillas, archivo, revisión e importación.", view: "importar", icon: "import",
    steps: [
      { id: "import-kind", title: "Elige qué cargar", text: "Abre Datos y pulsa Importar datos. Carga encuentros, disponibilidad o ambos; las plantillas están en la parte superior.", tip: "En una carga completa, elige la hoja de encuentros y la de disponibilidad dentro del libro.", target: anchor("import-type") },
      { id: "import-file", title: "Abre un archivo", text: "Selecciona o arrastra un CSV o XLSX. La app analiza el contenido antes de guardar.", tip: "Convierte los libros XLS antiguos a XLSX o CSV antes de cargarlos.", target: anchor("import-file") },
      { id: "import-preview", title: "Revisa antes de importar", text: "La vista previa muestra hojas, columnas, filas válidas y errores. Corrige el mapeo y los errores bloqueantes antes de confirmar.", tip: "Esta zona aparece después de elegir un archivo. Reimportar reconoce registros y permite actualizarlos sin duplicarlos; revisa el informe.", target: anchor("import-preview") },
    ],
  },
  {
    id: "grupos", title: "Grupos y encuentros", description: "Identidad, carga y encuentros.", view: "grupos", icon: "groups",
    steps: [
      { id: "group-create", title: "Registra un grupo", text: "Completa programa educativo, periodo y letra. El ID se forma como PE.Periodo.Letra.", tip: "El periodo es un entero entre 1 y 99. La combinación debe ser única; ejemplo: IT2iD.01.A.", target: anchor("create-group") },
      { id: "group-list", title: "Selecciona y filtra", text: "Filtra por periodo y selecciona un grupo para gestionar su carga. Desde cada fila puedes editarlo o eliminarlo.", tip: "La carga semanal del grupo no debe superar 40 horas. Eliminar datos requiere revisar sus relaciones.", target: anchor("catalog-list") },
      { id: "encounter-create", title: "Conecta grupo, materia y docente", text: "En Datos, abre Encuentros. Cada registro asigna una materia y un docente fijo al grupo, con entre 1 y 8 horas semanales.", tip: "Primero registra al menos un grupo, una asignatura y un docente. Consulta todos en Datos → Encuentros o los de un grupo en su panel de detalle.", target: anchor("encounters"), view: "encuentros" },
      { id: "tutoring", title: "Tutorías y acoplamientos", text: "En el formulario de encuentro puedes marcar tutoría grupal o acoplarlo a un grupo anfitrión.", tip: "El generador coloca las tutorías entre otras clases del grupo y los encuentros acoplados en huecos del anfitrión. Revisa también la compatibilidad de periodos.", target: anchor("create-encounter"), view: "encuentros" },
    ],
  },
  {
    id: "asignaturas", title: "Asignaturas", description: "Periodos, colores y disponibilidad.", view: "asignaturas", icon: "subjects",
    steps: [
      { id: "subject-create", title: "Crea una asignatura", text: "Escribe el nombre, selecciona los periodos y elige un color. Ese color identifica sus bloques en el horario.", tip: "Debe tener al menos un periodo. Puedes añadir periodos del 1 al 99 y cambiar el color propuesto.", target: anchor("create-subject") },
      { id: "subject-period", title: "Comprueba el periodo", text: "Las etiquetas de cada materia indican dónde se imparte. El filtro reduce la lista al periodo elegido.", tip: "Si el periodo del encuentro no coincide, la app muestra un aviso. Guardarlo como incompatible no lo habilita para el generador.", target: anchor("catalog-list") },
      { id: "subject-availability", title: "Reserva las horas de la materia", text: "Selecciona una asignatura para habilitar sus horas en la cuadrícula de disponibilidad.", tip: "La cuadrícula tiene lunes a viernes, de 08:00 a 16:00. Una hora debe estar disponible también para el grupo y su docente.", target: anchor("availability") },
    ],
  },
  {
    id: "docentes", title: "Docentes y disponibilidad", description: "Fichas, carga y horas permitidas.", view: "docentes", icon: "teachers",
    steps: [
      { id: "teacher-create", title: "Registra al docente", text: "Indica nombre, contrato PTC o PA y color. Correo y comentarios son opcionales.", tip: "El contrato y las notas son informativos. Para limitar horarios, modifica la disponibilidad.", target: anchor("create-teacher") },
      { id: "teacher-load", title: "Contrasta carga y disponibilidad", text: "La lista muestra horas asignadas y horas disponibles. Una disponibilidad insuficiente puede impedir generar el horario.", tip: "Selecciona un docente para editar su ficha y revisar su cuadrícula.", target: anchor("catalog-list") },
      { id: "availability", title: "Habilita horas y guarda", text: "Activa celdas, días u horas completas. Guarda los cambios antes de generar.", tip: "La disponibilidad factible de un encuentro es la intersección docente ∩ asignatura ∩ grupo. Puedes consultar esa máscara desde los encuentros.", target: anchor("availability") },
    ],
  },
  {
    id: "generacion", title: "Generación de horarios", description: "Límites, preferencias y resultados.", view: "generar", icon: "generate",
    steps: [
      { id: "solver-settings", title: "Configura la búsqueda", text: "En Horarios, abre Generar horario. Pon nombre a la versión y ajusta los tiempos de factibilidad y optimización.", tip: "Los valores iniciales son 30 s y 180 s. Un caso grande puede necesitar varios minutos.", target: '[data-guide="solver-settings"] > div:first-child > div:first-child' },
      { id: "solver-weights", title: "Ajusta las preferencias", text: "Los pesos indican cuánto penalizar horas sueltas, bloques largos, huecos y desequilibrios diarios.", tip: "Son preferencias de optimización. No reemplazan las restricciones de disponibilidad y ausencia de cruces.", target: anchor("solver-weights") },
      { id: "solver-run", title: "Genera un borrador", text: "El botón inicia la búsqueda. Cada generación guarda una versión nueva si encuentra solución.", tip: "La ayuda contextual no ejecuta el generador. Cierra la ayuda para usar el control cuando los datos estén listos.", target: anchor("solver-run") },
      { id: "solver-results", title: "Interpreta el resultado", text: "OPTIMAL prueba la mejor solución; FEASIBLE encuentra una válida; INFEASIBLE indica restricciones incompatibles.", tip: "Con INFEASIBLE revisa los conflictos. Con FEASIBLE puedes ampliar el tiempo para intentar mejorar el resultado. El gap indica margen de mejora.", target: anchor("versions") },
    ],
  },
  {
    id: "calendario", title: "Horario semanal y versiones", description: "Vistas, edición, pins y versiones.", view: "horarios", icon: "schedule",
    steps: [
      { id: "schedule-views", title: "Cambia de perspectiva", text: "En Horarios → Calendario consulta por grupo, docente o asignatura. La edición se realiza por grupo en un borrador.", tip: "Cambiar la vista reagrupa las mismas asignaciones, sin duplicar las clases.", target: ".horario-view-tabs" },
      { id: "schedule-version", title: "Elige una versión", text: "Selecciona el borrador o la versión que quieres consultar. El estado y las horas colocadas aparecen a su lado.", tip: "Una versión publicada o archivada es de solo lectura. Restaurar crea un borrador nuevo.", target: 'select[aria-label="Versión de horario"]' },
      { id: "schedule-grid", title: "Lee los bloques de color", text: "Cada bloque representa una hora asignada e identifica materia y docente. Selecciona una celda para ver sus detalles.", tip: "Los huecos internos se señalan entre la primera y la última clase del día. Los colores ayudan a reconocer las materias; el texto conserva su identidad.", target: '[data-guide="schedule-grid"] tbody tr:first-child' },
      { id: "schedule-palette", title: "Coloca las horas pendientes", text: "Arrastra una ficha al calendario o selecciónala y pulsa una celda destino. La paleta muestra horas colocadas y restantes.", tip: "En un borrador, la app comprueba disponibilidad y choques antes de colocar o mover una clase.", target: anchor("schedule-palette") },
      { id: "schedule-pin", title: "Fija, mueve o bloquea", text: "El panel de detalle permite mover y quitar clases, fijarlas con un pin o prohibir una celda para un encuentro.", tip: "Un pin conserva día y hora al regenerar. Un bloqueo impide usar esa celda. Selecciona una celda para ver las acciones disponibles.", target: anchor("schedule-detail") },
      { id: "schedule-publish", title: "Compara y publica", text: "La barra de acciones reúne borradores, regeneración con pins, comparación, restauración y publicación.", tip: "Comparar requiere al menos dos versiones. Publicar protege la versión contra edición directa; Restaurar / Deshacer crea una copia editable y conserva la historia.", target: anchor("schedule-actions") },
    ],
  },
  {
    id: "exportacion", title: "Exportación", description: "Alcance, formatos y guardado.", view: "exportar", icon: "export",
    steps: [
      { id: "export-scope", title: "Elige qué exportar", text: "En Horarios, abre Exportar. Agrupa por grupo, docente o asignatura, o exporta los encuentros para reimportarlos.", tip: "El ciclo cerrado incluye GRUPO_ASIG y disponibilidad.", target: anchor("export-grouping") },
      { id: "export-version", title: "Acota la salida", text: "Elige versión y una entidad concreta o todas. El catálogo de encuentros usa los datos actuales, sin requerir una versión.", tip: "Confirma que elegiste el borrador o la versión publicada correcta antes de guardar.", target: "#export-version" },
      { id: "export-format", title: "PDF, Excel o CSV", text: "Usa PDF para imprimir, Excel para hojas de cálculo o CSV para intercambiar datos.", tip: "El archivo se guarda en la ruta que selecciones.", target: anchor("export-formats") },
      { id: "export-save", title: "Guarda tu archivo", text: "Revisa el nombre propuesto y pulsa Exportar. La confirmación muestra dónde se guardó.", tip: "Exportar genera una salida; no publica ni modifica el horario.", target: anchor("export-save") },
    ],
  },
  {
    id: "archivo", title: "Archivo y restauración", description: "Copias, consulta y recuperación.", view: "archivos", icon: "archive",
    steps: [
      { id: "archive-create", title: "Archiva antes de limpiar", text: "Guarda una copia del periodo con grupos, docentes, materias, encuentros y versiones.", tip: "El nombre usa año y cuatrimestre, por ejemplo 2026-1. La limpieza se ofrece como segundo paso, después de verificar la copia.", target: anchor("archive-create") },
      { id: "archive-review", title: "Abre una copia", text: "El historial muestra fecha, carga y versión publicada. Abre un archivo para consultar horario e indicadores.", tip: "La consulta es de solo lectura y permite exportar el horario archivado.", target: anchor("archive-list") },
      { id: "archive-restore", title: "Recupera como borrador", text: "Restaurar copia el archivo al periodo activo y crea un borrador. El archivo original se conserva.", tip: "El periodo activo debe estar vacío. Si aún tiene datos, archívalo y límpialo primero desde el flujo de confirmación.", target: anchor("archive-view") },
    ],
  },
];

export const GUIDE_STEPS = ROADMAP.flatMap((stage) =>
  stage.steps.map((step) => ({ ...step, stage })),
);

export const MANUAL_CHAPTERS: Array<{ id: string; title: string; description: string; icon: IconName; stageIds: string[] }> = [
  { id: "inicio", title: "Inicio e interfaz", description: "Navegación, apariencia y resumen académico.", icon: "home", stageIds: ["orientacion"] },
  { id: "datos", title: "Datos", description: "Grupos, asignaturas, docentes, encuentros e importación.", icon: "table", stageIds: ["grupos", "asignaturas", "docentes", "importacion"] },
  { id: "horarios", title: "Horarios", description: "Calendario semanal, generación, versiones y exportación.", icon: "schedule", stageIds: ["calendario", "generacion", "exportacion"] },
  { id: "archivos", title: "Archivos", description: "Archivo de periodos, consulta y restauración.", icon: "archive", stageIds: ["archivo"] },
];
