# Identidad visual de upchronos

**Nombre de producto:** `upchronos` — siempre en minúscula.  
**Estado:** dirección visual de referencia para diseño e implementación.  
**Referencias:** página de Calendly y tres capturas compartidas por el usuario; lenguaje de marca de Notion, reinterpretado con formas propias.

## Cómo usar esta guía

Esta guía y [07 — Diseño visual exacto](07-diseno-visual.md) definen la dirección vigente. El modo inicial es oscuro: negro mate profundo, superficies carbón y textura grainy fina. El switch de píldora del navbar superior permite elegir el modo claro y conserva la preferencia. El tema claro usa blanco y gris suave con azul `#1B258D` en acciones y selección. Las fichas del horario conservan sus colores sólidos en ambos temas. El logo permanece en blanco y negro.

Cuando se implemente esta dirección, debe conservarse la legibilidad y la estructura funcional de la aplicación. El grano y las transiciones decoran la interfaz; no deben reducir el contraste ni ocultar los límites o el propósito de los controles.

## Lectura de las referencias

### Calendly y capturas compartidas

Las capturas 1 y 2 muestran una fila de botones de icono redondos, con contorno claro para los estados inactivos y una superficie coloreada para el estado activo. upchronos adapta ese patrón a blanco, gris y carbón sobre fondo negro mate. El botón activo puede bajar hacia el panel con una pequeña prolongación orgánica, como si el control y el panel fueran una sola pieza. No se traslada el degradado lila de las capturas como fondo principal.

La captura 3 muestra cuatro tarjetas claras sobre un fondo cálido. En los encuentros, sus bordes se curvan hacia dentro y hacia fuera para formar un puente suave entre tarjetas. La unión parece “derretida” o continua, pero cada tarjeta mantiene un bloque de contenido independiente, con su propio encabezado y espacio interior. En upchronos, esas tarjetas se reinterpretan con superficies oscuras separadas por un borde tenue.

La página de Calendly y su ayuda describen personalización de marca y color en ciertas experiencias de reserva; eso respalda la idea de una interfaz que puede adaptarse cromáticamente. Las uniones fluidas, el grano y los estados concretos de estas capturas se toman de las imágenes aportadas aquí, no se presentan como tokens oficiales de Calendly. [Personalización oficial de embeds de Calendly](https://calendly.com/help/how-to-customize-your-embed) · [Experiencia actual de Calendly](https://calendly.com/help/meet-the-new-calendly)

### Notion: lenguaje de marca, no réplica

La referencia útil es la claridad de un sistema con símbolo compacto y palabra legible, alto contraste y buena lectura a tamaños pequeños. El logotipo conocido de Notion usa un emblema monocromo distintivo; su guía de marcas prohíbe copiar su apariencia o crear algo confundible. Por eso, `upchronos` no debe usar el cubo, la letra N, una página/libro enmarcado ni una silueta que evoque ese emblema. Tampoco se deben copiar su wordmark o proporciones. [Guía oficial de marca de Notion](https://notion.notion.site/Notion-s-brand-usage-guidelines-How-to-use-Notion-s-brand-in-your-marketing-689045e1761348f887a3c5c80295e00f) · [Uso de marcas registradas de Notion](https://notion.notion.site/Notion-Trademark-Usage-Guidelines-9826313c686a4f6e9d8a48347162714b)

La paleta reconocible del logo de Notion es esencialmente blanco, negro y neutros. No conviene atribuirle una paleta oficial de colores vivos. Para `upchronos`, el blanco y negro definen el logo; la interfaz usa una base negra y acentos neutros para selección y foco.

## Personalidad visual

- **Organizada y amable:** componentes ordenados, curvas generosas y superficie negra mate sin dureza excesiva.
- **Precisa y humana:** tipografía y controles sobrios para leer datos; contraste y movimiento solo en momentos de avance o selección.
- **Conectada:** los cambios de etapa y las tarjetas relacionadas pueden tocarse mediante un puente visual breve, como partes de un mismo flujo.
- **Lúdica con moderación:** textura grainy en áreas pequeñas y bordes del símbolo, nunca ruido detrás de párrafos o datos densos.

## Tipografía

Bree Serif da carácter a los títulos. Montserrat organiza la lectura de la zona
principal y contrasta con la serif; DM Sans queda en el sidebar.

## Paleta de referencia

Los valores son una guía de negro mate y grises neutros. No son tokens oficiales de Calendly ni de ChatGPT.

Las clases del horario usan esta paleta de rellenos sólidos: `#05B2DC`, `#E8AA14`,
`#9FD356`, `#F07167`, `#B69AF4`, `#62C8A5`, `#F28A4B`, `#E974A6`, `#7FA7F5` y
`#C9C85D`. El texto se elige por luminancia para mantener contraste sobre cada color.

| Token | Valor inicial | Uso |
|---|---:|---|
| `background` | `#0B0B0B` | Fondo mate profundo |
| `surface` | `#121212` | Tarjetas, paneles y superficies principales |
| `surface-subtle` | `#181818` | Superficies secundarias |
| `surface-raised` | `#242424` | Hover y controles elevados |
| `line` | `#2A2A2A` | Bordes discretos entre superficies oscuras |
| `text-main` | `#F1F1F1` | Texto principal e iconos |
| `text-muted` | `#A0A0A0` | Texto secundario y ayudas |
| `white` | `#F1F1F1` | Botón primario y variante clara del logo |
| `active` | `#E5E5E5` | Selección y foco destacados |
| `surface-selected` | `#242424` | Fondo de selección activa |

```json
{
  "brand": {
    "name": "upchronos",
    "case": "lowercase",
    "background": "#0B0B0B",
    "surface": "#121212",
    "surfaceSubtle": "#181818",
    "surfaceRaised": "#242424",
    "line": "#2A2A2A",
    "textMain": "#F1F1F1",
    "textMuted": "#A0A0A0",
    "logoMonochrome": ["#000000", "#FFFFFF"]
  },
  "interactionAccents": {
    "active": "#E5E5E5",
    "surfaceSelected": "#242424"
  },
  "backgroundGradient": ["#0A0A0A", "#101010"]
}
```

## Componentes e interacciones

### Botones de icono y navegación por pasos

- Usar botones circulares o cápsulas redondeadas, de aproximadamente `64–72px` en controles grandes. Para controles pequeños, reducir el tamaño sin perder un área táctil cómoda.
- El estado inactivo usa superficie transparente o carbón, borde gris oscuro y un icono Plumpy gris claro. No necesita fondo degradado.
- El activo se diferencia con una superficie grafito y un icono blanco. La selección también lleva una etiqueta accesible (`aria-current`, `aria-pressed` o equivalente), según la función.
- Bajo el botón activo, añadir un pequeño cuello/puente centrado que se una al borde superior del panel. Debe parecer una prolongación de la forma, con extremos redondeados; evitar una flecha triangular o un triángulo de tooltip.
- Mantener una sola escala de grises para los estados activos; no añadir acentos azules a la navegación.
- La aplicación usa iconos PNG de la familia Plumpy de Icons8, recoloreados a blanco y grises para mantener el tema oscuro. Se muestran estáticos y el Manual incluye el enlace de atribución requerido para apps de escritorio.

### Uniones fluidas entre tarjetas

- Las tarjetas son superficies carbón `#121212`, separadas por bordes sutiles, de esquinas amplias (`20–28px` como punto de partida), sobre el fondo mate `#0B0B0B`.
- En puntos elegidos, sus bordes pueden formar una unión cóncava/convexa: el espacio entre tarjetas se estrecha hasta un puente redondeado y vuelve a abrirse. Debe leerse como una transición deliberada, no como un defecto de recorte.
- Conservar un margen interior generoso. La unión solo modifica el contorno exterior; nunca invade el título, los controles ni el área táctil.
- Construir la unión como parte del contorno o mediante una forma auxiliar del mismo color que la tarjeta. Mantener el área de interacción y el foco independientes para cada tarjeta.
- En ventanas estrechas, apilar las tarjetas y quitar las uniones laterales. Una unión debe conectar visualmente contenido relacionado, no todas las tarjetas indiscriminadamente.

### Degradado con grano

- La base de la app es negra mate. Se permite una variación casi imperceptible entre `#0A0A0A` y `#101010` para dar profundidad; no usar una gran mancha de color como fondo.
- Aplicar textura grainy fina en zonas pequeñas, bordes o transiciones; mantener la superficie principal oscura y limpia. En UI, el grano es casi imperceptible.
- En el logo, el grano puede marcar sutilmente el borde exterior del símbolo, como impresión granulada. El centro del trazo debe quedar nítido y la silueta reconocible a tamaño pequeño.
- Si se implementa con textura SVG/CSS, usar opacidad baja y comprobar contraste y nitidez. El grano no debe parecer suciedad, blur o baja resolución.
- No usar textura o degradado para comunicar errores, confirmaciones o disponibilidad. Reservar esos significados a los estados semánticos del producto.

### Movimiento

- Al cambiar de etapa, animar el color del botón y la unión con el panel; duración inicial `220–360ms`, curva suave de entrada/salida.
- El puente puede crecer brevemente desde el botón hasta el borde del panel. La tarjeta puede revelar contenido con una pequeña transición de opacidad, sin desplazar el texto de forma brusca.
- Evitar rebotes, deformaciones prolongadas, parpadeos y movimiento continuo. Respetar `prefers-reduced-motion` y mostrar el estado final sin animación cuando corresponda.
- El foco de teclado debe ser visible y no depender de la animación. No comunicar selección únicamente con el cambio cromático.

## Dirección del logo

Crear un identificador original que combine un símbolo conceptual y el wordmark `upchronos` en minúscula. La referencia a Notion se limita a la claridad de lectura y el contraste monocromático; la forma debe ser independiente. Explorar una metáfora abstracta de tiempo, continuidad y coordinación: un recorrido que conecta dos momentos, una secuencia que se pliega y avanza, o dos trazos que se enlazan. Debe comunicar la idea sin dibujar literalmente un reloj.

El logo debe funcionar en blanco y negro puros, en positivo y negativo. El nombre también va en monocromo. El símbolo es plano, pero puede tener una textura grainy controlada en los bordes: baja intensidad, sin halo, sombra o ruido interior. Debe seguir legible como favicon e icono de aplicación. Los acentos de interfaz no se incorporan al logo principal.

**No usar:** cubos o bloques isométricos; una N; páginas, libros o documentos encerrados en un marco; el símbolo de Notion o variaciones confundibles; destellos como elemento principal; agujas de reloj genéricas; letras con volumen 3D; acentos de color en el logo principal; grano excesivo que borre el contorno; capitalización `UpChronos` o `Upchronos`.

## Prompt por rondas para ChatGPT Images

Pega el prompt maestro en ChatGPT web. El proceso comienza con exploración del símbolo; luego se elige una dirección, se refina el grano y se incorpora el wordmark. Si adjuntas referencias, usa las capturas de interfaz únicamente para el nivel de abstracción o la suavidad de los contornos; la identidad del logo debe ser monocromática y no copiar esas interfaces. No adjuntes el logo de Notion.

### Primera ronda: explorar conceptos

```text
Quiero diseñar por iteraciones el logo de una aplicación para organizar horarios llamada exactamente “upchronos”, siempre en minúscula. En esta primera ronda explora el símbolo; todavía no cierres el diseño final ni añadas el nombre.

Genera una lámina de exploración con tres conceptos de símbolo claramente diferentes, separados y fáciles de comparar. Deben ser conceptuales y representativos de continuidad, coordinación y tiempo que avanza, sin recurrir a un reloj literal. Explora formas abstractas propias: por ejemplo, un recorrido que conecta dos momentos, una curva que vuelve y sigue avanzando, o dos trazos que se enlazan. No uses una “u” obvia como única idea; busca una silueta memorable que pueda funcionar como icono de aplicación.

Estilo: blanco y negro puros, formas planas, alto contraste, geometría sencilla y equilibrada. Añade una textura grainy muy fina solo en los bordes exteriores del símbolo, como tinta granulada o impresión con desgaste controlado. El interior debe permanecer limpio y la silueta debe seguir leyéndose nítida a tamaño pequeño. Evita que el grano parezca ruido, suciedad, sombra o baja resolución.

No uses cubos, bloques isométricos, la letra N, páginas, libros, documentos enmarcados, destellos genéricos, agujas de reloj ni símbolos confundibles con Notion. No imites marcas existentes. Sin color, degradados, volumen, efecto 3D, mockups, eslogan ni wordmark en esta ronda. Fondo negro mate; muestra cada símbolo con suficiente espacio y también en una pequeña inversión blanco sobre negro / negro sobre blanco para comprobar legibilidad.

Trata esta imagen como ronda 1 de un proceso. No declares un concepto ganador. En las siguientes rondas conservarás solo el concepto que yo elija y cambiarás únicamente los detalles que te pida, manteniendo su silueta reconocible.
```

### Segunda ronda: refinar el elegido

Después de revisar la lámina, responde en el mismo chat diciendo qué concepto prefieres (izquierda, centro o derecha) y qué quieres ajustar. Puedes partir de esta instrucción:

```text
Continúa desde la ronda anterior. Refina únicamente el concepto [izquierda / centro / derecha]. Conserva su idea y su silueta principal; no vuelvas a proponer los otros conceptos ni cambies a una metáfora distinta. Ajusta solo esto: [describe aquí el cambio]. Mantén blanco y negro, el acabado plano y el grano muy fino en los bordes. Muestra dos intensidades de grano para comparar, con los contornos legibles en tamaño pequeño.
```

### Tercera ronda: añadir nombre y cerrar la composición

Cuando la forma del símbolo ya esté elegida, pide el lockup con el nombre:

```text
Usa el símbolo refinado de la ronda anterior sin cambiar su silueta. Añade a su lado el wordmark exacto “upchronos”, todo en minúscula, con una tipografía sans serif sobria, distintiva y legible. Presenta dos composiciones: símbolo a la izquierda del nombre y símbolo encima del nombre. Mantén la identidad en blanco y negro, el grano solo en los bordes del símbolo y el texto completamente limpio. No añadas eslogan, adornos ni otros textos. Asegúrate de escribir exactamente: upchronos.
```

### Ronda final opcional: preparar variantes

```text
Sin rediseñar el logo aprobado, prepara variantes de uso: negro sobre fondo transparente o blanco, blanco sobre negro mate y símbolo solo. Conserva exactamente la silueta, las proporciones y el nivel de grano del diseño elegido. Deja márgenes limpios. No añadas mockups.
```

### Cómo generarlo en ChatGPT web

1. Abre [ChatGPT](https://chatgpt.com/) e inicia un chat, o abre **Images / Imágenes** desde la barra lateral (si no aparece, busca esa sección en **Explore / Explorar**).
2. Pega la **Primera ronda**. Si quieres, adjunta capturas solo como referencia de contornos; no adjuntes marcas de terceros.
3. Elige una dirección y contesta en el mismo chat con el prompt de la **Segunda ronda**, especificando ajustes concretos. Repite esa ronda hasta que la forma y la cantidad de grano se sientan correctas.
4. Cuando el símbolo esté definido, usa la **Tercera ronda** para incorporar `upchronos`. La **Ronda final** sirve para pedir variantes de uso sin alterar el concepto.
5. Descarga el resultado. Para producción, solicita después un SVG editable y revisa el wordmark, ya que la generación de imagen puede no reproducir texto con exactitud perfecta.

La interfaz oficial permite describir la imagen en un chat o abrir Images y escribir el prompt; también admite adjuntar imágenes de referencia cuando esa opción está disponible. [Instrucciones de OpenAI para crear y editar imágenes en ChatGPT](https://help.openai.com/en/articles/11084440-images-in-chatgpt)

## Criterios para evaluar futuras pantallas

- La marca se escribe `upchronos` en minúscula.
- Se mantienen los tokens base y las reglas funcionales de `07-diseno-visual.md`.
- Los fondos degradados y el grano se limitan a zonas decorativas, sin perjudicar la lectura.
- Los controles activos destacan por superficie, contorno e icono, y las uniones conducen visualmente al contenido correspondiente.
- Las tarjetas conservan límites y áreas de interacción claras aunque sus bordes se unan visualmente.
- El movimiento es breve, opcional con movimiento reducido y nunca la única señal de estado.
- El emblema es original, conceptual y legible en blanco y negro; el grano de sus bordes es sutil y no contiene cubo ni recursos confundibles con Notion.

## Fuentes

- [Calendly — página principal](https://calendly.com/)
- [Calendly — personalizar los colores y el aspecto de un embed](https://calendly.com/help/how-to-customize-your-embed)
- [Calendly — experiencia actual](https://calendly.com/help/meet-the-new-calendly)
- [Notion — guía de uso de marca](https://notion.notion.site/Notion-s-brand-usage-guidelines-How-to-use-Notion-s-brand-in-your-marketing-689045e1761348f887a3c5c80295e00f)
- [Notion — guía de marcas registradas](https://notion.notion.site/Notion-Trademark-Usage-Guidelines-9826313c686a4f6e9d8a48347162714b)
- [OpenAI — crear y editar imágenes en ChatGPT](https://help.openai.com/en/articles/11084440-images-in-chatgpt)
