# 07 — Sistema visual de upchronos

## Referencia aprobada

La referencia de interfaz vigente es Calendly en tema oscuro, observada en la
cuenta del usuario desde Brave en las vistas Scheduling, Calendar, Notetaker y
Contacts. Se conserva el contenido y el comportamiento propio de upchronos; se
replican la carcasa, la jerarquía, los controles, los estados y el tratamiento
de los iconos.

La identidad y el prompt del logo siguen documentados por separado en
[10 — Identidad visual de upchronos](10-identidad-visual-upchronos.md).

## Paleta de interfaz

La base combina el tema oscuro de ChatGPT con la preferencia de upchronos por un
negro mate más profundo. OpenAI describe el tema oscuro como fondo oscuro y texto
claro; no publica sus valores hexadecimales. Los siguientes tokens son la
interpretación visual aprobada para upchronos, no valores oficiales de ChatGPT.
La referencia de Calendly incluye su navegación renovada y los iconos ilustrados
de las capturas aportadas.

| Uso | Color |
| --- | --- |
| Fondo del área de trabajo | `#0B0B0B` |
| Fondo de navegación | `#050505` |
| Superficie de tarjeta | `#121212` |
| Superficie elevada y hover | `#181818` / `#242424` |
| Borde discreto | `#2A2A2A` |
| Texto principal | `#F1F1F1` |
| Texto secundario | `#A0A0A0` |
| Acento activo monocromático | `#E5E5E5` |
| Fondo de navegación activa | `#242424` |
| Borde de controles | `#424242` |
| Botón primario | `#F1F1F1`, con texto casi negro |
| Pestaña seleccionada | `#F3F3F3`, con texto oscuro |
| Bloques de horario | `#05B2DC`, `#E8AA14`, `#9FD356`, `#F07167`, `#B69AF4`, `#62C8A5`, `#F28A4B`, `#E974A6`, `#7FA7F5`, `#C9C85D` |

Referencias: [apariencia oscura de ChatGPT](https://help.openai.com/en/articles/11958281-updating-your-visual-experience-on-chatgpt) y [navegación renovada de Calendly](https://calendly.com/help/meet-the-new-calendly).

La interfaz inicia en tema oscuro y permite activar un tema claro desde el
switch de píldora en el extremo derecho de la barra superior. La preferencia se
guarda localmente. El modo claro usa fondo `#F6F7FB`, tarjetas blancas, texto
`#20243C` y azul `#1B258D` para acciones, selección y foco.

En el tema oscuro, las superficies son negras y neutras; el
color se concentra en las fichas del horario y en los estados de éxito,
advertencia o error. El grano es fino y de baja opacidad. Las fichas usan relleno
sólido y texto oscuro; no se limitan a un borde.

## Carcasa y jerarquía

- La captura de Brave usa escalado del sistema al `125%`. En CSS, la navegación
  expandida ocupa `276px` (unos `345px` en la captura), con fondo `#050505` y
  divisor fino.
- Cabecera lateral de `74px` CSS (unos `93px` en la captura) con `logo_horizontal.png`
  y un control para contraer o expandir el panel. En el estado contraído, el logo
  horizontal se oculta completo y el control queda centrado dentro de la barra.
- Botón `Crear` de `44px` CSS y ancho completo: blanco suave en modo oscuro y
  azul `#1B258D` en modo claro, con texto e iconos en contraste. Abre los formularios
  de registro o la vista de generación; el menú queda fuera del contenedor con scroll.
- El sidebar contiene Inicio, Datos, Horarios y Archivos. Manual aparece en una
  zona secundaria al pie, visible también con el sidebar contraído.
- Datos agrupa las pestañas Grupos, Asignaturas, Docentes y Encuentros, con una
  acción Importar datos. Horarios agrupa Calendario, Generar horario y Exportar.
  La selección del sidebar y el título superior identifican el área principal.
- Elementos de navegación de `45px` CSS, con iconos dentro de botones circulares
  delineados de `38px`. El activo usa fondo grafito, icono blanco y una marca
  vertical gris clara.
- Franja superior con el título de la vista alineado a la izquierda. No muestra
  el indicador de conexión local.
- Contenido con margen lateral de `36px` CSS y scroll propio. Ajustar los paneles
  y las tablas al ancho restante cuando la navegación esté expandida.
- Mantener un único título de página en la franja superior. Los encabezados de
  cada vista pueden aportar descripción y acciones, sin duplicar ese título.
- La tabla semanal reparte el ancho entre la columna de hora y los cinco días;
  solo activa scroll horizontal cuando la ventana no deja un mínimo legible.
- En ventanas estrechas la navegación se contrae a iconos, conservando tooltips y
  el indicador activo.
- Los títulos y encabezados destacados usan Bree Serif; DM Sans se usa para el
  resto de la interfaz y Montserrat se reserva como contraste tipográfico en la
  zona principal.

## Iconos y controles

- La escala raíz es `17px` (6% por encima de la base CSS), con tamaños de
  tipografía y espaciado apenas mayores en controles y títulos.
- Una capa grainy muy fina cubre la ventana; el gradiente del área de trabajo
  varía de negro a grafito de manera casi imperceptible.
- Toda la app usa iconos Plumpy de Icons8 mediante el adaptador local
  `components/icons`. Los PNG de `96px` se empaquetan con la app para que también
  funcionen sin conexión; se muestran en blanco y grises sobre el fondo oscuro.
- En modo claro, los iconos usan azul tinta en las acciones y azul grisáceo en
  la navegación inactiva. El activo muestra el icono blanco sobre un círculo
  azul `#1B258D`; los avisos y acciones destructivas usan su color de estado.
- Los iconos de navegación se presentan a `25px` dentro de botones circulares
  delineados de `38px`. Los inactivos usan gris claro; los activos, blanco. No
  añadir efectos 3D, rellenos ornamentales o sombras de neón.
- Campos de búsqueda y botones secundarios usan fondo transparente, borde gris
  neutro de `1px` y radio de `9–11px`.
- Los botones primarios usan blanco suave con texto negro. Las alturas
  habituales son `48–50px`.
- Las pestañas horizontales marcan el activo con una línea gris clara. Los
  grupos segmentados usan una superficie grafito para la opción activa.
- Tarjetas y estados vacíos usan superficies planas, borde de bajo contraste y
  radio moderado. Evitar sombras grandes, gradientes granulados y conectores
  decorativos entre tarjetas.
- Los estados vacíos conservan una jerarquía clara: título, explicación breve,
  enlace de ayuda, acción principal e ilustración cuando sea útil.

## Movimiento y accesibilidad

En el navegador se presenta la interfaz vacía: no incluye catálogos, versiones,
horarios ni indicadores de ejemplo. Las lecturas sin backend devuelven listas
vacías y las acciones que requieren el runtime de escritorio están deshabilitadas.
No se muestran etiquetas offline ni avisos de configuración del solver como
contenido inicial. La app de escritorio sigue consultando sus datos reales.

El Manual se organiza en Inicio e interfaz, Datos, Horarios y Archivos, siguiendo
la navegación principal. Datos reúne grupos, asignaturas, docentes e importación;
Horarios reúne calendario, generación y exportación.
Es una referencia por funcionalidad, con secciones desplegables y
explicaciones directas. No incluye introducción promocional, buscador, progreso,
porcentajes, logros ni estados de completado. Cada tema ofrece "Ver en la
aplicación" para abrir ayuda contextual sobre el control real, con desenfoque
alrededor y una tarjeta explicativa. Anterior y Siguiente consultan los temas de
la misma sección; al terminar se vuelve al Manual. Escape cierra la ayuda y Tab
mantiene el foco en la tarjeta. La ayuda no ejecuta operaciones sobre los datos.
Debe funcionar en ambos temas y con movimiento reducido.

- Mantener transiciones cortas para abrir vistas, menús y cambios de estado.
- Evitar que botones o tarjetas salten al pasar el puntero.
- Respetar `prefers-reduced-motion` y mantener foco visible gris claro.
- Garantizar que el texto y los iconos mantengan contraste suficiente sobre los
  fondos oscuros.

## Límite de la réplica

Recrear el lenguaje visual y los patrones de interacción de Calendly sin copiar
su logotipo, ilustraciones, textos comerciales ni datos de cuenta. El nombre,
las vistas, los flujos y la información siguen siendo propios de upchronos.
