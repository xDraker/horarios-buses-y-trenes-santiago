# Cierre de la tercera auditoría frontend

Fecha de comprobación: 29/12/2026, hora de Santiago. Base del informe recibido: `cb05eee64c4d01b2f91704d9a3838c50f0729209`. Versión evaluada: `2f0c82971b5c45e9e1a42536d563fcf7a16a697d` (#147, recursos `20261229-nav-po-details`).

Se verificó la correspondencia byte a byte de seis archivos publicados (index.html, app.js, avisos.js, styles.css, service-worker.js y manifest.json) con el commit. El [CI de main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/52660903617) terminó correctamente: 24 pasos aprobados y uno omitido por alcance del evento push (comparación eager de arranque). No se modificaron datos, horarios ni backend para la validación.

## Hallazgos de la tercera auditoría

| ID | Verificación | Resultado |
|---|---|---|
| A01 | #146: EFE con Finalizados explica la falta de historial verificado; Vigentes distingue estado general de Nos informado por RED; Todos separa las dos capacidades. Metro/RED mantienen sus filtros. | Corregido. Los casos se prueban con respuestas de fuente y caché controladas, no con un historial real de EFE. |
| A02 | #147: 12 px entre 376 y 700 px con columnas proporcionadas. Se conservan cinco categorías, nueve vistas y controles de al menos 44 px. | Corregido. Matriz a 320, 375, 376, 390, 412, 430, 600, 601, 768, 1024, 1280 y 1440 px, sin desbordamiento y sin ocultar texto. |
| A03 | #147: resumen del PO aplicable y advertencias visibles; hoja, anexo y descargas ampliables por teclado con Mostrar/Ocultar. El día distinto muestra explícitamente ordinario y la fecha final devuelve al PO ordinario. | Corregido. Prueba con F03 (23:30 especial / 23:40 ordinario), F05, 410, 211, códigos TS y colores restaurados. Contraste de los nuevos elementos PO: 13 px, 5,60:1 claro, 10,72:1 oscuro, sin desbordamiento a 320/390/1280. |
| A04 | #146: selectores nativos Avisos con los mismos fondos, texto, borde y foco de los formularios, también en tema oscuro. | Corregido. Prueba de colores de formulario, foco por teclado y altura mínima de 44 px en los selectores. |

[#143–#145](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/145) mantienen el aviso de las 22:00, las advertencias de Año Nuevo y la vigencia con controles plegables. Los avisos urgentes se abren inicialmente, con rojo para urgentes y amarillo para información operativa; orden Metro, EFE, RED Movilidad. Los mensajes no recalculan horarios.

## Comparación Impeccable en condiciones equivalentes

Se contrastaron los metadatos npm del paquete oficial de Paul Bakaus con su repositorio y ejecutable. Se intentó el comando de URL pública con versiones fijadas 4.13.22 y 4.13.20. El navegador del entorno no abrió el dominio (ERR_EMPTY_RESPONSE, código 1); el ejecutable Chromium del sistema tampoco estaba completo. Para no inventar detecciones se usó Chromium 143.0.7499.0 temporal (`IMPECCABLE_BROWSER`), sirviendo copias del commit publicado y de las dos bases históricas por HTTP local. Comandos: `npx --yes impeccable@VERSION detect --viewport 1280x800 URL_LOCAL` e idéntico con 390x844. Las ocho ejecuciones locales terminaron con código 2, análisis completado con hallazgos.

| Versión detector | Base del análisis | Escritorio principales + avisos | Móvil principales + avisos |
|---|---|---:|---:|
| 4.13.20 | 24/12, cc7bcd8 | 11 + 2 | 13 + 3 |
| 4.13.20 | cierre, 2f0c829 | 3 + 0 | 3 + 0 |
| 4.13.22 | 29/12, cb05eee | 3 + 0 | 3 + 0 |
| 4.13.22 | cierre, 2f0c829 | 3 + 0 | 3 + 0 |

El informe original móvil registró 14 detecciones principales, una más que la reproducción local: el texto de GoatCounter de 9,17 px no se reprodujo en esta ejecución. No se compara esa diferencia como una mejora atribuible al código. La repetición local de la tercera auditoría coincide con su resultado. Las tres reglas actuales son `side-tab` (aviso operativo lateral), `nested-cards` (contenedores funcionales) y `overused-font` (Arial). No hay avisos adicionales. Se preservan las tres decisiones por su contexto, no se silencian reglas. [Registro de detecciones](evidence/third-audit/impeccable-comparison.json).

## Revisión visual y editorial (Web AI Slop / No AI Slop)

Capturas locales a 390 × 844, fecha de referencia congelada al 29/12. [Portada](evidence/third-audit/home-390.png), [EFE Finalizados oscuro](evidence/third-audit/efe-ended-dark-390.png), [PO contraído](evidence/third-audit/po-compact-dark-390.png), [PO expandido](evidence/third-audit/po-expanded-dark-390.png). La respuesta de avisos de la captura EFE es una fixture, no un estado operacional observado.

- La navegación muestra los cinco nombres completos con iconos, sin introducir elementos decorativos ni perder el botón de consulta.
- Los colores de operadores, incluidos los distintivos expresos, siguen transmitiendo significado. El rojo/amarillo diferencia urgencia; no es un recurso decorativo.
- «No hay un historial verificado de avisos finalizados de EFE» responde al filtro temporal sin inducir a interpretar estado actual como histórico. Los enlaces oficiales permanecen disponibles.
- El detalle del PO ya no bloquea el acceso a la tabla. Persiste una frase técnica («Las variantes TS no confirmadas conservan su registro ordinario identificado»), necesaria para no ocultar la incertidumbre de los horarios. La ampliación conserva las fechas y la advertencia de vigencia.
- «Descargar offline» mezcla idiomas; es una oportunidad editorial opcional, no una corrección funcional pendiente. No se cambia el control ni sus dimensiones dentro de este PR de pruebas.
- Los contenedores y Arial tienen función concreta. No se añade rediseño, fuentes externas, nuevas dependencias ni un indicador de calidad sintético.

## Regresiones históricas y actuales

La batería existente ejecutada por CI en main cubrió H01–H11 y R01–R05 en los casos de prueba, sin certificar cumplimiento WCAG completo:

- RED 211 parcial/exacto/variante, sin coincidencias horarias, columnas reordenadas y encabezados ambiguos; Metro Los Héroes con semántica y datos de 15 hojas; legibilidad/contraste y textos.
- Último tren y avisos temporales antes/después de 22:00, caducidad, separación de horarios GTFS/Excel; calendarios Navidad y Año Nuevo, G37 09:00–23:00, G15 sin pasos inventados.
- Vigencias GTFS de bus/tren y EFE, fuentes diferidas y preservación de metadatos; estimaciones L5 limitadas a los registros ajustados; planificador y alternativas, colores, semántica y tipografía.
- Avisos de Metro/EFE/RED, filtro de estados, caché, fuentes guardadas, orden, tema, teclado y fallos: seis anchos por cada uno de Chromium 143, Firefox 144 y WebKit 26.
- PWA: 28 recursos (22.963.768 bytes) en cada motor, descarga inicial/actualización segura, ocho modos horarios offline, vigencia y fallo de red; Avisos no inventa información actual estando sin conexión. Nueve modos accesibles en la navegación. Se mantiene la limitación de las predicciones en vivo.
- El test ampliado en este PR (`frontend-audit-regression.test.js`) comprueba 12 anchos, todas las categorías, etiquetas de al menos 12 px, y muestra/oculta la fuente RED por teclado al alternar tema; compara las filas antes/después y repite consulta en caché real. Chromium local completó toda la matriz y la prueba offline, sin errores; CI repetirá en tres motores.

No se realizaron pruebas físicas nuevas con Android/iOS, lectores de pantalla ni certificación de horarios efectivos. El offline del iPhone fue confirmado anteriormente por el propietario; no se sustituye una validación física por WebKit. Las mediciones locales son de la copia del commit, no del navegador de producción. No se persigue cero detecciones del detector.

## Puerta de lanzamiento v1.0.0

Este cierre frontend no autoriza publicar la versión. El [PR #71](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/71) continúa como borrador. El PO ordinario integrado al cierre, descargado el 29/12, mantiene 436 registros: 146 declaran vigencia hasta 31/12 (59 + 56 + 31), 290 hasta 12/11/2027. Se verifica independientemente del GTFS V173 (26/12–31/01) y de los PO especiales fechados. La caducidad documental no implica que un servicio deje de circular; es necesario comprobar el sucesor ordinario de enero y las sustituciones parciales oficiales antes de cerrar esta puerta.

## Mejora posterior solicitada (30/12/2026)

Las cuatro explicaciones metodológicas de Llegadas, Salidas de trenes, Primer y último tren y Planificador son ahora detalles nativos inicialmente contraídos. Mostrar/Ocultar conserva sus textos íntegros e independientes de los avisos operativos. La matriz de navegación verifica título, contenido visible al abrir, teclado y funcionamiento offline.
