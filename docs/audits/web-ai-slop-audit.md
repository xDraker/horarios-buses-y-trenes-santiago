# Auditoría Web AI Slop | Horarios de Buses y Trenes en Santiago

**Fase 0 · Diagnóstico inicial, sin cambios al proyecto**  
Fecha: 23 de diciembre de 2026, Santiago (sesión iniciada 22:51).  
Repositorio: [xDraker/horarios-buses-y-trenes-santiago](https://github.com/xDraker/horarios-buses-y-trenes-santiago).  
Commit auditado: [cc7bcd8760c40b0a3d889164ea03d935867494b9](https://github.com/xDraker/horarios-buses-y-trenes-santiago/commit/cc7bcd8760c40b0a3d889164ea03d935867494b9), `main`, merge #105 (ajuste móvil de tabla de buses).  
Versión publicada: `20261223-mobile-bus-table-fit`.  
Estado de la Fase 0 al entregarla: diagnóstico sin cambios en el repositorio. Aprobado por el usuario el 23 dic. 2026; la primera implementación se detalla en el registro PR 1 al final.

## 1. Diagnóstico ejecutivo

La aplicación es una herramienta especializada y ya tiene decisiones acertadas: consulta inicial de llegadas, fuentes distintas para horario y predicción, colores por línea y unidad, reglas de transbordo, advertencias operacionales, búsqueda por parada/TS, tablas compactas y controles de ubicación. No necesita un rediseño cosmético ni una plantilla nueva. El problema principal es la distancia entre el acceso al servicio y la información útil, especialmente en teléfonos pequeños.

Se verifican tres hallazgos de prioridad alta:

1. Las predicciones RED conservadas tras un fallo siguen encabezadas como «EN VIVO · RED», aunque el aviso superior explica que son anteriores.
2. En móvil, la cabecera, el título repetido, ocho botones extensos y el encabezado del panel desplazan la consulta fuera del primer viewport.
3. Contrastes insuficientes en texto auxiliar y encabezados de tablas, confirmados por colores calculados y axe-core.

No se identificó una regresión crítica de cálculo ni un bloqueo total en las pruebas aprobadas. La demora en consultar, la legibilidad y la certeza sobre la actualidad de un dato tienen más importancia que eliminar todos los bordes redondeados.

## 2. Alcance, método, versión y PR abiertos

- Se obtuvo el estado de GitHub antes de intervenir y se clonó `main` en un directorio de auditoría independiente. `git status --porcelain`: vacío. El PR abierto [#71](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/71), «Preparar auditoría y salida v1.0.0», está en borrador; no se modificó. #105 ya está en main. Se consultó la lista REST de PR abiertos para no confundir issues.
- Se consultó la web publicada en Chrome de navegador remoto; se observó la portada real a 1363 × 936 CSS px. El contador de visitas no fue objeto de pruebas repetitivas.
- Se descargaron los recursos públicos y se compararon byte a byte con el checkout: `index.html`, `styles.css`, `app.js`, `manifest.json`, `service-worker.js` **idénticos**. La captura de la versión local es, por tanto, una representación de los mismos archivos, no una afirmación de prueba física.
- Los estados de transporte se probaron contra la copia local, datos existentes y respuestas RED sintéticas. No se sometió al proveedor a consultas masivas. Los fixtures de regresión fijan la fecha; no son horarios en vivo.
- Se aplicaron los skills instalados [Web AI Slop](https://github.com/sahilkargutkar/web-ai-slop) en check (checklist de 13 secciones y contraste con la tarea), y [No AI Slop](https://github.com/petergyang/no-ai-slop/blob/000650b156983f5159695b441477f4e63b25dc85/skills/no-ai-slop/SKILL.md) en detect (lectura de UI y documentación, búsqueda de patrones, evaluación contextual; sin reescritura). Son instrucciones de auditoría, no ejecutables instalados que produzcan un puntaje; no se inventó un score ni se atribuyó autoría a IA.
- Inspección de `index.html` (224 líneas), `styles.css` (211 líneas, una regla masiva en la primera), `app.js` (renderizado y estados), README, DISCLAIMER, aviso legal y 12 documentos de `docs/`. Inventario CSS con análisis por tinycss2; pruebas ESLint, Node, Python, Playwright y contraste calculado WCAG/axe-core. Se conserva la lista de patrones detectados, incluidos falsos positivos, en `no-ai-slop-detect.json`.

### Capturas de línea base

![Escritorio, 1440 px](evidence/local-arrivals-1440.png)

![Móvil, 390 px](evidence/local-arrivals-390.png)

Estas dos capturas son Chromium local del commit exacto, con fecha de prueba y tráfico externo bloqueado. La visita directa en Chrome remoto confirmó nombre, estructura y versión CSS de producción.

## 3. Hallazgos verificables

Severidad: **crítico** = resultado esencial incorrecto o imposible; **alto** = afecta consulta, accesibilidad o interpretación de datos; **medio** = claridad o mantenimiento con impacto real; **bajo** = ajuste localizado; **justificado** = patrón que aporta función o identidad. Una categoría no implica que el patrón fue creado por IA.

| ID | Nivel | Archivo y líneas | Evidencia/impacto | Solución propuesta (no aplicada) | Riesgo de regresión y aceptación |
|---|---|---|---|---|---|
| H01 | Alto | `app.js:1273–1288, 2081–2088, 2108–2110` | Fixture 103/PC7: respuesta válida «En menos de 4 min», luego HTTP 503. El estado advierte predicciones guardadas y el icono se atenúa, pero la tabla sigue diciendo «EN VIVO · RED» y conserva el ETA verde. [Captura](evidence/fixture-red-stale-390.png), [JSON](evidence/stale-results.json). Al volver a mirar solo la tabla, se puede interpretar un ETA anterior como reciente. | Usar estado `stale` ya existente para rótulo explícito «Última predicción guardada» y fecha/hora de esa respuesta; estampa visible junto a las filas. No cambiar lógica de matching, caducidad, ni backend. | Medio: preservar datos en fallos y recuperación, estado combinado PO, minuto y fecha reales; prueba válida → 503 → válida, cambio de paradero y sin conexión. Etiqueta de actualidad legible incluso sin color. PR 2/4. |
| H02 | Alto | `index.html:19–56`; `styles.css:1,18–25,34,46` | Portada a 390×844: nav aproximadamente 241 px de alto; primer botón Consultar llegadas empieza en y=934. A 320: y=1054. A 1440: y=463. La consulta rápida exige scroll antes de escribir/consultar. Ocho funciones siguen accesibles. [Móvil](evidence/local-arrivals-390.png) [Escritorio](evidence/local-arrivals-1440.png). | PR 1: compactar intro, quitar redundancia de eyebrow/título secundario con semántica h1 intacta, priorizar formulario; PR 5: comparar navegación actual vs Llegadas/Horarios/Planificador/Tablas antes de aprobar. | Alto: no esconder funciones ni mover identificación/aviso de vencimiento. Meta verificable: consulta de llegadas visible sin scroll en viewport 390×844 normal; a 320 reducir altura y revisar accesibilidad sin recortar. Mantener 8 vistas, estados, foco y navegación por teclado. |
| H03 | Alto | `styles.css:1,6,203–211` | Contraste calculado (texto normal): encabezado fuente 4,26:1; status de planificador 4,02:1; textos de método 3,97:1; vacío 4,35:1; etiquetas de hojas 4,37:1. axe-core confirma contraste insuficiente en la tarjeta de alternativas, ayuda, encabezados de tablas y otros nodos; ver §5 y [JSON](evidence/focused-results.json). | Tokens de texto secundarios/estados que cumplan 4,5:1; no alterar colores oficiales de fondo de insignias, elegir foreground legible si corresponde. | Medio: no perder jerarquía de hora/destino ni aviso operativo. WCAG 2.2 AA aplicable: 4,5:1 para normal y 3:1 para texto grande; medir combinaciones reales en las ocho vistas y estados. PR 3/7. |
| H04 | Medio | `styles.css:79–92,94–103,110`; `app.js:829` | En 320 px, primera/última salida de 506 muestra 5 columnas sin overflow del documento, pero horas y notas quedan a 9–11 px; nombres de paraderos largos se quiebran en varias líneas e incluso dentro de una palabra («Gandarilla s»). [Captura](evidence/query-bus-320.png). Los horarios de Metro en 390 conservan líneas y horas visibles, pero a 10–12 px. [Diario](evidence/query-rail-daily-390.png). | Presentar dato esencial (servicio, dirección, hora) con jerarquía de panel de pasajeros y texto de parada legible; comparar diseño de columnas/agrupación sin eliminar datos. | Alto: no revertir #105 ni esconder columnas/scroll sin justificación. Comparar mismo servicio/fecha, tasas de recorte, legibilidad, encabezados y número de filas. Excel debe conservar estilos y contenido. PR 4/8. |
| H05 | Medio | `index.html:28–30,44–57,61–70,73,155,173`; `app.js:1045–1056,1524` | Título global repetido, etiqueta «CONSULTA DE LLEGADAS», pregunta y explicación, chip con lista de operadores y otra instrucción. Estado inicial RED muestra «Código de parada · Ej.: PA1» pero el vacío pide «ingresa una estación». Capturas de portada; texto comprobado en web activa. | Un título directo por panel («Próximas llegadas»), selector + una instrucción contextual y conservar explicación de fuentes de forma accesible. PA1 estándar; no sustituir términos técnicos necesarios. | Medio: no reducir claridad de datos GTFS/PO/EFE ni perder etiqueta accesible. Cambiar modo RED/Metro/Nos/Rancagua/Combinaciones: el texto visible y el placeholder siempre coinciden, sin duplicación. PR 1/2. |
| H06 | Medio | `styles.css:1,28–29,38–39,52,144–150,172–185`; `app.js:1972–1974,2110–2113` | 92 literales de color distintos en CSS, sin declaraciones de variables de diseño en stylesheet; 33 declaraciones de radios, 12 `!important`, selectores repetidos `.arrivals-toolbar`, `.refresh-arrivals`, `.leg-copy`, `.last-table td:first-child`, `#arrivalNearby:not([hidden])`. Estilos en JS y duplicación de `.express-filter[hidden]`. No todos son defectos: hay reglas de compatibilidad y scroll y variables funcionales en insignias. El override de main a 100% anula el límite 1180 inicial. | Consolidar tokens semánticos neutros, especificidad y breakpoints con diff pequeño. Separar variantes de tabla y no reordenar todas las reglas a la vez. | Alto: la cascada protege móviles, Excel, foco, columnas sticky y datos largos. Comparar computed styles/geométricas y capturas por estado; cero regress de #85/#101/#105. PR 3. |
| H07 | Medio | `index.html:33–40,53,95,159`; `app.js:2081–2082` | Mezcla emojis de colores, caracteres de texto ◷, ↔, ▦, ⇅, y SVG propios por función. En el planificador la flecha de transbordo aparece como un cuadradito en el navegador de laboratorio; puede depender de fuentes instaladas. | Unificar iconos funcionales en SVG pequeños o texto, con tamaño/alineación consistente y alt/aria cuando corresponde; no reemplazar símbolos propios ni etiquetas de ruta. | Medio: probar nombre accesible sin icono y representación en Windows/Android/Safari; mantener símbolos de operadores. PR 6. |
| H08 | Medio | `styles.css:1,4,6,29,110,175–177`; `app.js:405–410,1192,2086` | Hay números tabulares para `.route-times`, `.leg-time`, `.last-time`, `.bus-time` (4 reglas), pero no para todos los minutos y pasos estimados; en el planificador etiquetas de espera/salida son pequeñas frente a la tarjeta. No se detectó una fuente externa. [Planificador](evidence/query-planner-390.png). | Alinear horas a la derecha, aplicar tabular-nums al ETA/horarios cuando sea pertinente; destacar número, destino y fuente sin crear nuevos contenedores. | Medio: conservar todas horas, dirección, sentido, alternativa y leyenda. Verificar cifras iguales antes/después, saltos de línea y 200% zoom. PR 4. |
| H09 | Medio | `index.html:197–200`; `visitor-counter.js:21–24,42–43`; `README.md:47`; `docs/contador-visitas.md:5` | El pie dice «Visitas hoy (UTC)» y el script usa `toISOString().slice(0,10)`; README afirma que el día se calcula en Santiago. Inconsistencia factual documental, no un defecto de GoatCounter ni una autorización de alterar la fórmula. | Ajustar documentación al cálculo vigente UTC; revisar si se quiere posteriormente cambiar semántica de la métrica mediante PR específico. | Bajo para texto, medio para cambios de lógica no incluidos. Prueba documental y contrato actual del contador: no contar previews, sin cambios de consulta. PR 2. |
| H10 | Bajo | `app.js:392,405`; `index.html:44,87,120,137` | «itinerario(s) encontrado(s)», «2 transbordo(s)», «3 tramo(s)» mecanizan el español. Captura del planificador confirma. Las preguntas del panel sí pueden ayudar a un pasajero, no son prueba de escritura artificial; se proponen títulos directos por economía de espacio. | Singular/plural correcto, títulos compactos y nomenclatura coherente (salida, llegada, paradero, recorrido). | Bajo: adaptar pruebas de texto a la semántica, sin alterar números, rutas ni condiciones. PR 2. |
| H11 | Medio | `app.js:1226–1228,1239–1242,1253–1259,1278–1288` | Mensaje de edición/entrada inválida se escribe tanto en status como en results, ambos con aria-live; en carga se muestra status «Consultando RED…» y área de resultados «Buscando próximas llegadas…». [Loading](evidence/fixture-red-loading-390.png) [Sin resultados](evidence/fixture-red-empty-390.png). Duplicación visual y riesgo de dos anuncios; no se afirma que se oyó un lector físico. | Status conciso y resultados con contenido útil/respaldo; anuncio único para cada cambio semántico. Mantener timeout de 30 s y distinción vacío vs error vs offline. | Medio: foco y actualización cada 60 s; probar dos consultas simultáneas, error, cancelación, tab oculta, reintento y ARIA. PR 2/7. |
| H12 | Bajo | `index.html:2,6,12`; `manifest.json:6–11` | HTML lang es, manifest es-CL; theme de header #c62828, manifest #142846. No se detectó tema oscuro implementado ni un switch existente. No afirmar que Safari físico se ve mal: es una inconsistencia a verificar en PWA. | Revisar intención del color splash/tema y normalizar solo si se justifica; no introducir dark mode nuevo como parte de saneamiento. | Bajo/medio: probar PWA instalada, página normal y orientación; mantener marca. PR 3/8. |
| H13 | Medio | `app.js` inicialización de PO/GTFS; `docs/gtfs-startup-performance.md:3` | 3 muestras locales sin throttling ni telemetría: 1.978.601 bytes transferidos en primeros 2,3 s de carga de portada; incluye `po-data.json` (~1,62 MB), no el GTFS ferroviario pesado. No es LCP móvil real ni Lighthouse de producción. | Mantener carga GTFS diferida; medir necesidad de descarga temprana PO antes de decidir si se optimiza, sin eliminar respaldo/funciones. | Alto si se cambia inicialización, offline o restauración de consulta. PR 8 monitoriza presupuesto y regresión; optimización en PR independiente si hace falta y el usuario autoriza. |

## 4. Patrones descartados / decisiones justificadas

| Patrón / aspecto | Evidencia y juicio |
|---|---|
| Gradientes, blobs, glassmorphism, bento SaaS, marketing hero de pantalla completa | **0** gradientes, 0 backdrop-filter y 0 transition:all en CSS principal. No hay esas decoraciones. El menú compacto de ocho funciones no es bento decorativo: el problema es su altura, no su existencia. |
| Sombras | 4 box-shadow, dos suaves para panel/tablas y uno para modo activo; la sombra de columna RED fija comunica que se puede desplazar. No eliminar la sombra funcional sin comprobación. |
| Redondeados | 33 declaraciones. Radios pequeños 7–12 px permiten distinguir controles y tarjetas; las insignias redondeadas tienen significado. Evaluar consolidación, no ordenar plano todo por principio. |
| Tarjetas y contenedores | Panel blanco delimita consulta y resultados. Route-card separa alternativas verdaderas; no fusionarlas ni ocultar transbordos. Puede compactarse jerarquía visual sin cambiar algoritmos. |
| Motion | Spinners de carga y señal de RED (CSS 154–159, JS 1974) indican actividad, con `prefers-reduced-motion`. Transición de fondo/borde de refresh localizada, no transition:all. En H01 la señal visual por sí sola es insuficiente. |
| Scroll de tabla combinada | En 320: 264→390 px (+126 internos), 390: 334→390 (+56), 1440: 1352→1352. Primera columna fija, aviso de deslizamiento y soporte de teclado; live-only desborde 0. Decisión aprobada previamente. No introducir scroll en consulta en vivo sin PO. |
| Colores | Preservar `app.js:283–302` RED unidades 2 azul #0951BC, 3 turquesa #00A77E, 4 naranja #F58220, 5 azul petróleo #00929E; fallback #AF2B1E. Las insignias Metro/EFE vienen de metadatos de rutas y `expressBadge` (307–311) rojo #c8102e, verde #00843d; identidad textual independiente del color. Los colores de organizaciones se congelan para la comparación; no se certifica su equivalencia con un manual externo. |
| Avisos y precisión | Conservar los avisos de último tren, restricciones de Navidad, frecuencia estimada, calendario, margen y no operación real, así como la atribución al operador. Ejemplo de aviso en [captura planificador](evidence/query-planner-390.png). El texto divulgativo no es sobrante por contener advertencias. |
| Excel y licencia | Mantener las 15 hojas, RED-TS, filtros, búsqueda, estilos y valores del Excel. No reemplazar tablas por tarjetas indiscriminadamente. Conservar la atribución AI Label y la firma/licencia del usuario: transparencia no es slop. |
| Identidad técnica | HTML/CSS/JS sin framework; no hay motivo para incorporar una librería de diseño. Los badges README son informativos y elegidos por el usuario. Los documentos operativos son específicos de fuentes, rutas y pruebas. |
| Tipografía | Arial/Helvetica de sistema rápida y reconocible; no es por sí misma un defecto. Ajustar escala y números tabulares antes de introducir fuentes. |

## 5. Revisión de redacción (No AI Slop, detect)

Se revisó el texto de interfaz estática y mensajes del JS, README, documentos técnicos y aviso legal. Las búsquedas de muletillas/hipérboles de marketing en español no encontraron los clichés previstos en README y docs (no es una certificación de estilo ni detector de autoría). Se clasificaron por su función las coincidencias reales: H05 (redundancia/contexto incorrecto), H09 (contradicción UTC), H10 (plural mecánico), H11 (instrucción duplicada). Las preguntas son títulos de tareas legítimas, pero podrían sustituirse por títulos de consulta que ahorren espacio. `no solo` en un comentario JS sobre calendario no es texto visible, se descarta.

Ejemplos de redacción eventual, exclusivamente propuestas:
- «¿Qué viene ahora?» + «CONSULTA DE LLEGADAS» → «Próximas llegadas».
- Para RED, «Ingresa un código de parada (ej.: PA1)»; tren/Metro, «Ingresa una estación».
- «2 itinerario(s) encontrado(s)» → «2 itinerarios»; «1 transbordo(s)» → «1 transbordo».
- Etiquetas explícitas «Predicción RED», «Programado/estimado PO + GTFS», «Horario programado EFE/GTFS»; última respuesta guardada marcada como anterior, nunca como tiempo real.
- Mantener en el resultado el criterio de vigencia y fuente, además del aviso de operación nocturna; no sustituir «paradero», «sentido» o «expreso» por jerga de software.

### Accesibilidad comprobada

Se calculó el ratio con los colores efectivos del elemento y su ancestro opaco. En 390 y 1440, axe-core evaluó etiquetas WCAG 2/2.1/2.2 AA en las vistas de llegadas, planner y diario. `focused-results.json` enumera selectores y resumen de fallos. Resultados de axe-core por vista/ancho (solo los elementos señalados en cada ejecución, no sumarlos como defectos únicos):

| Vista | 390 px | 1440 px |
|---|---:|---:|
| Llegadas inicial | 0 | 1 |
| Planificador con resultados | 20 | 21 |
| Salidas programadas diarias | 5 | 6 |

Todos los señalamientos fueron de contraste. Ejemplos medidos: ayuda del último viaje 3,84:1, textos de resultados 4,02:1 y encabezados de tabla 4,31:1. No se considera certificado WCAG completo. Axe no sustituye VoiceOver/TalkBack, teclado completo ni revisión manual de iPhone. 

## 6. Línea base funcional y visual

| Ancho CSS | Altura de viewport | Llegadas: y del CTA | Ancho nav | Paneles navegados | Overflow doc | Errores JS no capturados |
|---:|---:|---:|---:|---:|---:|---:|
| 320 | 844 | 1054 | 296 | 8/8 | 0 | 0 |
| 375 | 844 | 1016 | 351 | 8/8 | 0 | 0 |
| 390 | 844 | 934 | 366 | 8/8 | 0 | 0 |
| 430 | 844 | 902 | 406 | 8/8 | 0 | 0 |
| 768 | 900 | 610 | 724 | 8/8 | 0 | 0 |
| 1024 | 900 | 506 | 980 | 8/8 | 0 | 0 |
| 1440 | 900 | 463 | 1396 | 8/8 | 0 | 0 |

**56 configuraciones vista/ancho** de Chromium local, y otras **56/56 en Firefox 144.0.2**: ocho funciones visibles de manera exclusiva al seleccionarlas, todos los anchos, 0 overflow del documento y 0 excepciones JavaScript capturadas en esa matriz (total 112 configuraciones). No equivale a 56 consultas completas; cada modo fue abierto e inspeccionado. `overflow-x:hidden` en body puede ocultar recortes, de modo que scrollWidth cero no demuestra legibilidad. La matriz adicional incluye resultados reales del dataset para bus 506, rail diario, primeras/últimas salidas, alternativas planner y PO PC467 a 320/390/1440. El PO usa disclosure nativo cerrado por defecto; el intento de esperar una tabla visible sin abrirlo expiró, y se corrigió la secuencia de prueba: se abrió el primer grupo antes de capturar. Se obtuvieron 371 filas en el conjunto de grupos para PC467 con la consulta visual sin filtro de hora y un grupo visible. La regresión separada de PO verifica 242 filas esperadas en su propio caso/fixture; no se comparan conteos de escenarios distintos. El fixture de RED cubre normal, combinado, destino largo, carga, vacío, error y dato anterior. La ubicación/permisos se simularon exclusivamente en tests.

![Resultado RED combinado 390](evidence/fixture-red-combined-390.png)

![Predicción guardada con error, 390](evidence/fixture-red-stale-390.png)

![Primeras salidas bus 506, 320](evidence/query-bus-320.png)

![Alternativas planner y aviso, 390](evidence/query-planner-390.png)

### Pruebas existentes

- GitHub CI de exacto main: [Validate application code #320](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51450460218) **success**, incluye JS, lint, regresiones, Chromium, contratos backend local, validación de workflows y Python. Comparación de arranque GTFS contra eager omitida por condición push, como corresponde.
- Se ejecutó sintaxis de los cuatro scripts principales y ESLint, OK (Node 24 local frente a Node 20 del workflow).
- 29 archivos `tests/*.test.js`: 16 no navegador + 13 navegador (incluidas fiestas), OK tras arranque del navegador correcto. El intento inicial de las dos suites de fiesta falló por ejecutable inexistente; después pasaron realmente con Chromium. Browser smoke incluida. No modificar tests para que pasen. Los logs preservan el fallo de entorno y la repetición exitosa.
- 37 pruebas Python (3 assets, 2 contrato HTTP backend, 31 herramientas y 1 contrato Excel), **37 aprobadas**, compilación Python OK. La prueba backend es local; no certifica RED en vivo ni el backend productivo.
- Validaciones confirmadas: calendarios Metro/bus, Navidad, horarios después de medianoche, filtro próxima hora, destinos PO/TS y prefijo T, geolocalización simulada y permiso, grupos RED 103/117/501/504, refresh/foco, GTFS diferido y cambio de día, EFE de fecha y respaldo, alternativas y transbordos con margen, Metro/Tren Nos, Excel, PWA/cache y contador. Son los contratos cubiertos por suites, no una auditoría de exhaustividad de cada recorrido del proveedor.
- Firefox: suite de llegadas accesibles/aliases, checkbox PO, foco/teclado y scroll en 320/390/768/1280 aprobada; matriz 7 anchos × 8 vistas aprobada. El primer arranque de Firefox falló por caché de fuentes y perfil de solo lectura; se usó un perfil temporal escribible, luego ambas ejecuciones fueron satisfactorias. [Captura Firefox 390](evidence/firefox-arrivals-390.png).
- WebKit 26: binario descargado, lanzamiento bloqueado por bibliotecas del sistema ausentes (libgtk-4, libgraphene, libwoff2dec); no se ejecutaron pruebas WebKit ni se certifica Safari/iOS. Intento y error documentados; completar en runner Playwright Linux con dependencias o Safari/iPhone real autorizado. Tampoco se probó físicamente Android. Se probaron ventanas CSS, no terminales reales.
- En matrices se registraron excepciones `pageerror`; no equivalen a una auditoría absoluta de mensajes informativos/warnings o fallos de red en consola. Se abortaron orígenes externos deliberadamente para aislar datos.
- No se ejecutaron workflows de importación reales ni se alteró un archivo GTFS/PO/EFE/Excel. Feed auditado V171.20261114 con fin 31 dic 2026. La vigencia futura es seguimiento separado, no cambiar horarios ni suponer sucesor.

### Rendimiento

Laboratorio local, navegador Chromium 158 con origin localhost, sin throttling, con datos exactos y tráfico de terceros bloqueado. Tres muestras por ancho; LCP mediano 36 ms (390) / 40 ms (1440), DCL 46,1 / 44,5 ms, 1.978.601 B transferidos. Estas cifras solo sirven como línea base reproducible en esta máquina y no son tiempos de usuario real. No son Lighthouse ni INP de campo. La anterior medición publicada en otras revisiones no se reetiqueta como resultado de este commit.

## 7. Plan y orden recomendados (nada implementado)

| PR del plan | Rama | Alcance de aceptación |
|---|---|---|
| 1 | refactor/ui-information-hierarchy | H02/H05: compactar repetición, conservar h1 semántico y 8 botones; medir y/altura y captura antes/después a 7 anchos. No cambiar navegación aún. |
| 2 | refactor/ui-microcopy | H01/H05/H09/H10/H11: mensajes contextualizados con PA1, plural, fuente y estado temporal; no suprimir avisos. Solo usar flag stale existente y dato de actualización; cualquier modificación lógica mayor requiere autorización. |
| 3 | refactor/ui-design-tokens | H03/H06/H12: tokens neutros, contraste, simplificar cascada de forma incremental sin tocar colores oficiales. Prueba de regresión computada y visual. |
| 4 | refactor/ui-transport-results | H04/H08/H01: hora, minutos, destino, servicio, transbordo y fuente; fechas y resultados idénticos. Comparar captura 320/390/1440, mantener encabezados y scroll necesario. |
| 5 | refactor/ui-navigation | Presentar prototipos y comparar navegación actual con cuatro grupos (Llegadas/Horarios/Planificador/Tablas). Requiere aprobación del diseño antes de codificar. Mantener enlaces/teclado/8 funciones. |
| 6 | refactor/ui-iconography | H07: SVG nativo ligero, etiquetas, identidad de transporte intacta. |
| 7 | fix/ui-accessibility | H03/H11: WCAG y pruebas axe por estado, teclado y zoom, movimiento reducido, etiquetas, contraste; probar lectores reales cuando disponibles. |
| 8 | test/ui-visual-regression | Capturas reproducibles de los 7 anchos, Chromium/Firefox/WebKit con CI, estados de carga/error/vacío/normal/extenso, comprobación de consola, overflow y rendimiento. Sin afirmar iPhone físico por WebKit. |

Cada etapa parte de main actualizado y del informe/evidencias de la anterior. Se debe revisar el diff y probar interfaces con mismos datos, comprobar CI y esperar autorización de merge. No se abren todos los PR de una vez. Actualizar referencias de caché únicamente en un candidato real, preservando la actualización de PWA. Mantener #71 como borrador y tareas de vigencia separadas.

### Criterios de paso y pendientes

- Comparación en el mismo conjunto de fuentes y fecha; tablas conservan filas/orden, algoritmos y avisos.
- Cero errores críticos o regresiones conocidas; CI aprobado y evidencia exacta del candidato sobre el commit de base actual.
- Contraste AA aplicable, respuesta a teclado/lector, número de funciones intacto, y mejora demostrable en la ubicación de CTA y legibilidad.
- Cualquier modificación del backend, rendimiento que afecte carga/caché, o navegación agrupada aprobada separadamente. No publicar release sin autorización.
- No hay capturas «después» porque la Fase 0 no modifica código. Se entregan capturas reales de la línea base y registros de ejecución.
- El archivo tiene destino propuesto `docs/audits/web-ai-slop-audit.md`; esta copia se entrega fuera del repositorio. Incorporarlo en el PR 1 únicamente después de la aprobación del diagnóstico.


## 8. PR 1: Jerarquía de información (candidato)

Autorización de implementación: 23/12/2026, 23:01 Santiago. Rama `refactor/ui-information-hierarchy`, parte de `cc7bcd8760c40b0a3d889164ea03d935867494b9`. PR pendiente de CI y autorización de merge. Sin lanzamiento.

**Cambios:** el título de marca ahora es el único h1; elimina la intro repetida y los ocho eyebrows redundantes. Títulos de panel más directos; retiro únicamente del chip duplicado de Llegadas, manteniendo la explicación RED/GTFS/EFE, notas y avisos de fuente. Compacta márgenes móviles y alinea origen/destino del planificador (apila destino a ≤375 px para que no se recorten campos), sin reordenar las ocho consultas. El botón PO ocupa ancho completo en móvil. No se cambian `app.js`, lógica, códigos TS, colores de líneas/unidades, datos, backend ni workflows. Se renueva solo la versión de los recursos y service worker para coherencia de caché.

### Comparación A/B con mismos datos y reloj

| Ancho | Inicio CTA original | Inicio CTA candidato | Final CTA candidato | Viewport |
|---:|---:|---:|---:|---:|
| 320 | 1054 | 798 | 842 | 844 |
| 375 | 1016 | 781 | 825 | 844 |
| 390 | 934 | 699 | 743 | 844 |
| 430 | 902 | 678 | 722 | 844 |
| 768 | 610 | 452 | 494 | 900 |
| 1024 | 506 | 366 | 408 | 900 |
| 1440 | 463 | 302 | 344 | 900 |

A 390 px el CTA sube 235 px (25,2% de la distancia original desde arriba). En 320 px queda completo a 842 de 844 px, con la fecha válida de fixture y sin aviso de expiración; no se debe ocultar un aviso real para replicar esta posición. Se mantuvieron exactamente los ocho nombres/orden de navegación, IDs de controles de todos los formularios y texto de la nota de fuentes de llegadas; desbordamiento global 0. A 320/375 el planificador apila el destino para evitar truncado del campo; a 390/430 los inputs quedan alineados.

![Antes 390](evidence/pr1-before-arrivals-390.png)
![Después 390](evidence/pr1-after-arrivals-390.png)

[Comparación 320 antes](evidence/pr1-before-arrivals-320.png) · [después](evidence/pr1-after-arrivals-320.png) · [1440 antes](evidence/pr1-before-arrivals-1440.png) · [después](evidence/pr1-after-arrivals-1440.png). [Planificador 320 antes](evidence/pr1-before-planner-320.png) · [después](evidence/pr1-after-planner-320.png). [Datos medidos](evidence/pr1-ab-results.json).

### Validación

- Línea base: CI 51450460218 verde. Candidato: 29 suites JavaScript (incluye smoke ampliada a siete anchos, h1, CTA, fuente, 8 modos, desbordamiento, layout del planner) y 37 pruebas Python aprobadas en laboratorio. La prueba inicialmente falló al buscar el chip retirado; se verificó la nota de fuentes intacta y se mantuvo la comprobación de ajuste de todos los chips restantes. Smoke repetida y aprobada. El ajuste final de ≤375 px se comprobó en A/B y smoke; CI del PR pendiente. Firefox también aprobó la suite de llegadas a 320/390/768/1280 px, incluido el scroll de la tabla combinada.
- Riesgos controlados: conservar selector y modo inicial, origen/destino, permiso geolocalización, fecha/hora, actualizaciones, footer, PWA, avisos y todos los datos. No se corrigen en este PR otras prioridades H01/H03 de estado/contraste, que pertenecen a PR 2/3/4/7.
- No se presenta WebKit como aprobado; sigue pendiente su dependencia del entorno y prueba física. No hay cambios a servicios externos.

### Estado posterior

PR 1 #106 fue fusionado y desplegado, CI main 51489692929 y Pages 51489690035 aprobados; se verificaron los cinco recursos publicados. Véase [seguimiento consolidado de las dos auditorías](frontend-audit-consolidated.md) para el nuevo orden autorizado y hallazgos H01–H11 del informe complementario. Los identificadores A/H01–A/H13 de este informe permanecen históricos.

## Validación final

El saneamiento posterior completó H01–H11 del informe B. Consulte [el seguimiento consolidado](frontend-audit-consolidated.md) y [la repetición integral de los detectores, pruebas y resultados](frontend-audit-final.md), que preservan los hallazgos adicionales A/H12–H13 y los detalles residuales de esta auditoría.
