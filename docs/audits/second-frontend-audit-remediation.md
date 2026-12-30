# Segunda auditoría frontend: saneamiento R01–R05

Fecha: 26/12/2026. Informe de auditoría de solo lectura recibido para `775dded510cefa0c89c6a02e4177a56e00cfddc7`. Base de implementación verificada: `c3f9f3365f60423c6c7a1dd867120ed2ce8c6d37`. El PR #126 (PO y reasignaciones) queda independiente y sin fusionar; no se modifica su lógica.

| Hallazgo | Corrección |
|---|---|
| R01 – Vigencia | El pie distingue GTFS ferroviario (marcador identificado mientras no se carga el feed y metadatos del feed real después) y GTFS de buses (metadatos del archivo comprimido efectivamente cargado; estado pendiente/no disponible). Las fechas se formatean DD/MM/AAAA desde los datos. Se suprime también el texto fijo de vigencia en la vista de buses. El aviso global de cobertura ferroviaria no afirma cobertura de buses. No agrega peticiones ni modifica la descarga PWA. |
| R02 – Estimaciones L5 | Próximas llegadas y salidas diarias indican «Horarios programados y estimaciones» cuando las filas visibles incluyen el marcador L5. Si se excluyen, se conserva la fuente original. Horas, cálculos, rutas rojas/verdes y advertencias no cambian. |
| R03 – Tablas | Las siete hojas de combinaciones utilizan encabezados con colspan únicamente donde las celdas omitidas están vacías, y una distribución 44/28/28 % móvil. Se conservan todos los valores, orden, colores, asociaciones headers/th, búsqueda y 13 px. No se alteran las hojas de líneas ni RED. |
| R04 – Redacción | Introducciones de Metro y RED indican la acción siguiente. El texto de llegadas explica las diferencias de fuentes sin repetir la consulta. Se mantienen las advertencias de seguridad operacional. |
| R05 – Composición | text-wrap: pretty en prosa; fallback natural en navegadores sin soporte. Sin saltos manuales ni cambios de Arial, colores, contenedores o diseño de navegación. |

## Evidencia

Medición de Combinaciones L1 a 320 px en Chromium, mismo archivo Excel y mismo viewport:

| Métrica | Base | Candidata |
|---|---:|---:|
| Ancho de encabezado | 97 px | 292 px |
| Altura de encabezado | 45 px | 29 px |
| Fragmentos de la primera palabra del título | 2 | 1 |
| Altura de metadata (dirección Estación Central) | 116 px | 46 px |
| Ancho de tabla | 294 px | 294 px |
| Desbordamiento horizontal local | 0 px | 0 px |
| Tamaño de texto | 13 px | 13 px |

[Antes](evidence/second-audit/combination-before-320.png) · [Después](evidence/second-audit/combination-after-320.png). Capturas locales; no son evidencia de una publicación en producción.

Impeccable 4.13.20 (versión disponible localmente, distinta de la 4.13.21 del informe recibido), mismo motor, ambas copias y peticiones externas bloqueadas: escritorio 2 hallazgos principales +1 aviso → 2+0; móvil 2+0 → 2+0. Persisten solo Arial y contenedores anidados, justificados. La comparación local no atribuye a esta corrección una reducción de avisos móviles que no se reprodujeron.

## Pruebas y límites

- `frontend-audit2-browser.test.js`: marcador declarado distinto del archivo real, carga diferida, fuentes independientes incluso cuando no coinciden, fallo posterior de carga no borra información válida, L5 con filtro expreso activado/desactivado, 7 hojas × 6 anchos (42), encabezados y composición. 
- `excel-table-semantics-browser.test.js`: 15 hojas × 3 anchos, valores lógicos reconstruidos desde las columnas originales, asociaciones y búsquedas, tabla RED 211.
- `current-gtfs-browser.test.js` y `l5-express-browser.test.js`: fechas, horarios y planificador V173, primera/última salida, días laborales/festivos y adaptación L5; resultados offline iguales.
- `offline-download-browser.test.js`: 25 archivos, 8 modos, fallo inicial/actualización, cobertura de ambos feeds al reabrir sin conexión. Suite Chromium local aprobada; los tres motores se ejecutan en CI.
- Pruebas de lógica, fuente/arranque GTFS, contrato de transporte, ajuste L5, caché, búsqueda TS, ventana de horarios, agrupación y destinos, planificador: aprobadas localmente.
- No hay modificaciones de GTFS, PO, Excel, EFE, backend ni workflows de actualización. El cambio de versión de recursos asegura que la PWA reciba los nuevos JavaScript/CSS.

La aprobación local no acredita NVDA/VoiceOver/TalkBack ni teléfono real; quedan como validación complementaria. El CI de GitHub debe finalizar y se necesita autorización explícita de merge. El PR #126 queda pendiente por decisión del usuario.


## EFE: fecha propia en Fuentes y vigencia (27/12/2026)

El pie identifica ahora la fecha de servicio de `efe-trips.json` y, si está disponible, la fecha y hora de la consulta de su timetable (`fetchedAt`, zona Santiago). No toma la fecha del dispositivo ni el intervalo de vigencia del GTFS. Al abrir o recargar la web/PWA se comprueba el fichero actualizado diariamente; el mismo timetable validado se reutiliza para las consultas ferroviarias. Sin conexión se muestra la fecha real del fichero disponible en caché; un error sin datos válidos se indica expresamente. No se altera el workflow de actualización EFE ni los horarios originales.

## GTFS de buses: vigencia al iniciar (27/12/2026)

El marcador ligero `gtfs-source.json` ya identifica el GTFS publicado para ambos conjuntos. Se consulta una vez al abrir la aplicación, también en PWA, y el pie muestra la vigencia declarada de buses con la etiqueta «(metadatos)» antes de solicitar `bus-data.json.gz`. Al cargar el archivo real se sustituye por su propia versión y vigencia; un marcador tardío no sobrescribe datos cargados. Si falta el marcador, se indica que la vigencia no está disponible hasta consultar la fuente. Las pruebas cubren la prioridad de la fuente real, fallo de lectura, carga diferida y la PWA offline. No se cambian horarios, datos ni workflows de publicación.
