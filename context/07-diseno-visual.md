# 07 — Diseño visual exacto (corrección del prototipo)

## Por qué la app no se ve como el prototipo

El prototipo que aprobó Jeshua NO está en el repo. Es un artefacto web
de Muse, slug `prototipo-interfaz-horarios`, que vive en la barra lateral
de Muse, no como código en `apps/desktop/`.

La IA de su IDE nunca vio ese código. Solo tenía `04-interfaz.md`,
que describe estructura y funciones (qué va en cada zona, qué hace
cada botón), pero no los valores exactos de color, radio, sombra,
tipografía ni espaciado. Con esa descripción, la IA inventó los
suyos: azul Tailwind `#2563eb` como acento, bordes y radios
genéricos, y una barra lateral con texto bajo cada icono.

Por eso la app de las capturas se parece en estructura
(barra superior oscura, barra lateral, tarjetas blancas,
cuadrícula 5×8, panel de detalle a la derecha) pero no en
acabado. Y con 0 datos cargados tampoco se ven los colores
pastel de las celdas, porque la cuadrícula está vacía y con
trama rayada.

## Tokens exactos a aplicar (sustituyen cualquier color por defecto)

- Fondo de la app: `#FAF7F2` (crema cálido, no blanco ni gris frío)
- Tarjetas / superficie: blanco `#FFFFFF`, radio `16px` (tarjetas
  grandes `20px`), sombra suave `0 1px 3px rgba(16,30,60,0.08)`,
  borde `1px solid #EDE8DF`
- Barra superior: `#101E3C` (azul marino oscuro), texto blanco,
  altura `56px`. Solo la barra superior y los botones primarios
  usan este color.
- Botón primario (Generar / Publicar / Exportar): fondo `#101E3C`,
  texto blanco. Nada de azul `#2563eb` ni de azul Tailwind por
  defecto. El azul `#2563eb` queda PROHIBIDO en toda la app.
- Texto principal: `#1A202C`; texto secundario: `#6B7280`
- Barra lateral: blanca, `64px` de ancho, SOLO iconos (sin texto
  bajo el icono), icono activo con fondo `#101E3C` y texto blanco.
  Items en orden: Inicio, Horarios, Grupos, Asignaturas, Docentes,
  Generar, Importar, Exportar.
- Celdas de la cuadrícula 5×8: fondo pastel según color del
  docente/asignatura, texto oscuro, radio `8px`. Celda vacía /
  fuera de horario: fondo con trama rayada gris clara, guion `—`.
- Paleta pastel (asignación en orden de registro, cambiable en
  la ficha): `#F2C6C6`, `#F5D9A8`, `#C8E6C9`, `#B3D9F2`, `#D9C8F2`,
  `#F2E6B3`, `#BFE8E0`, `#F2B8D0`, `#C6D6F2`, `#E8D5B5`.
  Un color = una asignatura en la vista por grupo, y un color =
  un docente en la vista por docente. No mezclar los dos códigos.
- Docentes sin foto: iniciales en un círculo con su color.
- Tipografía: fuente del sistema (sin Google Fonts ni CDN),
  títulos `600`, cuerpo `400`.
- Sin peticiones externas: ni fuentes, ni librerías por CDN.

## Checklist visual de aceptación

1. Fondo crema `#FAF7F2` visible detrás de las tarjetas blancas.
2. Barra superior y botón Generar en `#101E3C`, no en azul.
3. Barra lateral de solo iconos, `64px`.
4. Con datos cargados, las celdas tienen color pastel, no blanco
   ni azul. Con la cuadrícula vacía, solo se ve la trama rayada.
5. Tarjetas con esquinas muy redondeadas (`16–20px`) y sombra suave.
6. Ningún elemento azul Tailwind en ninguna pantalla.

## Prompt para pegar a tu IA (copiar tal cual)

```text
Corrige solo el diseño visual de la app, sin tocar el modelo,
el solver, la base de datos ni ninguna funcionalidad.

Lee el archivo 07-diseno-visual.md que te adjunto (en tu proyecto
puede estar en ide-context/ o en context/, usa la ruta donde lo
guardaste) y aplica EXACTAMENTE sus tokens: fondo #FAF7F2,
tarjetas blancas con radio 16-20px y sombra
suave, barra superior y botón primario en #101E3C, barra lateral
blanca de solo iconos de 64px, celdas pastel de la paleta indicada,
docentes con iniciales en círculo de color, tipografía del sistema
sin CDN.

Prohibido el azul Tailwind #2563eb en toda la app. Busca y
reemplaza cada aparición de ese color y de cualquier azul por
defecto por #101E3C (primarios) o por el pastel que corresponda
(celdas).

No cambies la estructura de pantallas ni el orden de la barra
lateral. No añadas ni quites funciones.

Criterio de aceptación: abre la app con los datos dummy
(Horarios-dummy-completo.xlsx importado y horario generado) y
compara con el checklist de 07-diseno-visual.md: los 6 puntos
deben cumplirse. Haz commit con el mensaje
`style: aplicar diseño visual del prototipo (tokens 07)`.
```
