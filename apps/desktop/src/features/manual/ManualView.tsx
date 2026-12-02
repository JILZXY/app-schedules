import {
  BookOpen,
  CalendarDays,
  FileSpreadsheet,
  GraduationCap,
  Users,
} from "lucide-react";

const sections = [
  {
    id: "inicio",
    title: "Inicio",
    icon: BookOpen,
    paragraphs: [
      "Los indicadores KPI resumen la calidad de una versión del horario. Si todavía no hay una versión generada, este panel muestra que faltan los datos y el cálculo.",
      "% en bloques de 2 h mide cuántas clases quedaron en bloques consecutivos de dos horas. La meta de referencia es al menos 85 %. Huecos por grupo-semana y por docente-semana cuentan espacios entre clases; sus metas son como máximo 1 y 2. Sueltas evitables cuenta clases aisladas que podrían agruparse. El gap de optimalidad indica cuánto puede mejorar la solución frente al mejor límite conocido; menor es mejor y 0 % corresponde a OPTIMAL.",
      "Como referencia, el proyecto documenta una carga de ejemplo con 20 grupos, 28 asignaturas, 19 docentes y 75 encuentros. En la lista también aparecen los totales actuales de grupos, asignaturas, docentes, encuentros y horas semanales.",
    ],
  },
  {
    id: "grupos",
    title: "Grupos",
    icon: GraduationCap,
    paragraphs: [
      "Registra el programa (PE), el periodo y la letra del grupo. Los tres campos son obligatorios. El periodo representa el grado o cuatrimestre, por ejemplo 01, 04 o 07.",
      "La app forma el identificador PE.Periodo.Letra. En los datos de referencia aparece IT2iD.01.A. No registres dos grupos con la misma combinación de programa, periodo y letra.",
    ],
  },
  {
    id: "asignaturas",
    title: "Asignaturas",
    icon: BookOpen,
    paragraphs: [
      "El nombre y al menos un periodo donde se imparte son obligatorios. El color se propone automáticamente y puedes cambiarlo. Los periodos permiten filtrar y comprobar compatibilidad con los grupos.",
      "En el ejemplo del proyecto, Física corresponde al periodo 01; Seguridad Informática y Fundamentos de Inteligencia Artificial corresponden al periodo 07. Una asignatura puede tener más de un periodo si así aparece en los datos de origen.",
    ],
  },
  {
    id: "docentes",
    title: "Docentes",
    icon: Users,
    paragraphs: [
      "El nombre es obligatorio. Selecciona el tipo de contrato PTC o PA; el contrato es informativo para el solver. Correo y comentarios son opcionales. El color se asigna automáticamente y la interfaz identifica a la persona con sus iniciales.",
      "El proyecto usa nombres normalizados para reconocer a la misma persona al reimportar. Por ejemplo, MARÍA DEL CARMEN MIJANGOS CÓRDOVA y María del Carmen Mijangos Córdova se emparejan aunque cambien mayúsculas o acentos.",
    ],
  },
  {
    id: "encuentros",
    title: "Encuentros",
    icon: CalendarDays,
    paragraphs: [
      "Un encuentro es una clase concreta: grupo, asignatura, docente fijo y horas por semana. Los cuatro datos son obligatorios; las horas deben estar entre 1 y 8 en el formulario. En la carga de referencia, un grupo como IT2iD.01.A suma 35 horas semanales entre sus asignaturas.",
      "La app compara el periodo del grupo con los periodos de la asignatura. Si no coinciden, muestra el aviso No corresponde al periodo. Puedes guardar el encuentro confirmando el aviso, pero el solver lo excluye del horario hasta que sea compatible.",
    ],
  },
  {
    id: "disponibilidad",
    title: "Disponibilidad",
    icon: CalendarDays,
    paragraphs: [
      "La cuadrícula tiene cinco días (lunes a viernes) y ocho horas (08:00 a 16:00). Marca las celdas en las que la entidad sí está disponible y guarda los cambios. También puedes alternar un día o una hora completa desde sus encabezados.",
      "Para cada encuentro, F_e es la intersección de la disponibilidad del docente, la asignatura y el grupo. El horario solo puede colocar el encuentro en una celda que esté habilitada en las tres cuadrículas. La máscara del encuentro muestra el resultado de esa intersección.",
    ],
  },
  {
    id: "importar",
    title: "Importar",
    icon: FileSpreadsheet,
    paragraphs: [
      "Importa libros .xlsx o archivos .csv. El libro de referencia usa la hoja GRUPO_ASIG para encuentros y Copia de Respuestas de formular para docentes y disponibilidad. En una carga completa selecciona la hoja de encuentros y la hoja de disponibilidad; también puedes importar cada tipo por separado. La pantalla incluye plantillas .xlsx y .csv.",
      "Para encuentros se esperan columnas como PE, PERIODO, GRUPO, ASIGNATURA, NOMBRE COMPLETO (docente), # HS y DOCENTE.CONTRATO. La vista previa detecta encabezados y permite corregir el mapeo. En CSV detecta coma o punto y coma.",
      "Revisa filas leídas, válidas y errores antes de importar. Cada error indica la fila y el motivo. Los errores bloqueantes impiden aplicar esa carga; no se guarda parcialmente. La importación comienza solo al pulsar Importar.",
      "Puedes reimportar el mismo origen: se reconocen docentes por nombre normalizado y encuentros por grupo, periodo y asignatura. Los datos existentes se actualizan en lugar de duplicarse; revisa el informe de cambios antes de continuar.",
    ],
  },
  {
    id: "generar",
    title: "Generar",
    icon: Users,
    paragraphs: [
      "El solver local OR-Tools CP-SAT busca una asignación de los encuentros a días y horas. Respeta cobertura, evita choques de grupo y docente, considera F_e y los pins, y mantiene cada encuentro en un único bloque consecutivo por día. También intenta mejorar los bloques y reducir huecos.",
      "El tiempo depende del tamaño y dificultad del horario. La app usa por defecto hasta 30 segundos para la fase de factibilidad y hasta 180 segundos para optimizar; puedes ajustar esos límites. Una generación puede tardar varios minutos con el límite predeterminado.",
      "OPTIMAL significa que encontró y probó una solución óptima. FEASIBLE significa que encontró un horario válido, pero no probó que sea el mejor antes del límite. INFEASIBLE significa que no existe una solución con las restricciones actuales; consulta los conflictos y revisa encuentros, disponibilidad y pins. El gap estima la distancia de la solución hallada al mejor límite conocido: cuanto menor, mejor; con OPTIMAL es 0 %.",
    ],
  },
  {
    id: "horarios",
    title: "Horarios",
    icon: CalendarDays,
    paragraphs: [
      "Elige la vista Por grupo, Por docente o Por asignatura. En un borrador editable, arrastra una ficha a una celda o selecciónala en la paleta y pulsa la celda destino. Para mover una clase ya colocada, arrástrala o inicia el movimiento desde su panel de detalle.",
      "Un pin fija una clase a su día y hora al volver a generar. Un bloqueo marca una celda no permitida para ese encuentro. Retira el pin o el bloqueo desde el panel de detalle si necesitas cambiarlo.",
      "Publicar marca la versión como publicada y la deja protegida contra cambios directos. Para seguir editando una versión publicada o archivada, usa Restaurar / Deshacer: se crea una copia nueva en borrador y la versión original se conserva.",
    ],
  },
  {
    id: "exportar",
    title: "Exportar",
    icon: FileSpreadsheet,
    paragraphs: [
      "Selecciona una versión y el tipo de salida. PDF genera matrices legibles para imprimir; Excel (.xlsx) crea hojas por entidad o un libro completo; CSV genera tablas planas para hojas de cálculo y otros sistemas.",
      "Los horarios se pueden agrupar por grupo, docente o asignatura. La exportación de ciclo cerrado incluye GRUPO_ASIG y la hoja de disponibilidad para volver a importar los datos. Elige la ruta local donde guardar el archivo.",
    ],
  },
  {
    id: "archivos",
    title: "Archivos",
    icon: FileSpreadsheet,
    paragraphs: [
      "Un año escolar se organiza en tres cuatrimestres. En Archivos, el nombre combina año y número, por ejemplo 2026-1. La copia local conserva grupos, asignaturas, docentes, encuentros, disponibilidad, versiones y horarios. La lista muestra fecha, cantidad de grupos y encuentros, horas semanales, y la versión publicada con sus KPIs.",
      "Para archivar, pulsa Archivar periodo y limpiar, elige el año y cuatrimestre, y confirma guardar la copia. La app verifica el archivo antes de mostrar el segundo paso. Solo si confirmas la limpieza se vacía el periodo activo; si falla el guardado o la verificación, la limpieza no se ejecuta.",
      "Pulsa Abrir para consultar la versión publicada y sus KPIs en modo de solo lectura. Desde esa vista puedes exportar el horario a PDF, Excel (.xlsx) o CSV. Si no había una versión publicada, se abre la versión más reciente disponible.",
      "Restaurar como borrador copia los datos al periodo activo y crea un borrador nuevo basado en el horario publicado o, si no existe, en la versión más reciente. Para evitar mezclar registros con identificadores repetidos, el periodo activo debe estar vacío; si tiene datos, archívalo y límpialo primero. El archivo original permanece en la lista.",
    ],
  },
];

export function ManualView() {
  return (
    <section className="flex flex-col gap-4">
      <header className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
        <h1 className="text-lg font-semibold text-[var(--text-main)]">Manual</h1>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Guía de uso disponible dentro de la app, sin conexión a internet.
        </p>
        <nav aria-label="Temas del manual" className="mt-3 flex flex-wrap gap-2">
          {sections.map(({ id, title }) => (
            <a key={id} href={`#manual-${id}`} className="rounded-lg border border-[var(--border-soft)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--navy-primary)] hover:bg-[#faf9f6]">
              {title}
            </a>
          ))}
        </nav>
      </header>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {sections.map(({ id, title, icon: Icon, paragraphs }) => (
          <article id={`manual-${id}`} key={id} className="scroll-mt-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-main)]">
              <Icon aria-hidden="true" className="h-4 w-4 text-[var(--navy-primary)]" />
              {title}
            </h2>
            <div className="mt-3 flex flex-col gap-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
              {paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
