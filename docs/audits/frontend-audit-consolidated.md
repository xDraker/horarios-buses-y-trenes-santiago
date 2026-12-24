# Saneamiento frontend: auditorías consolidadas y seguimiento

- Auditoría A: [Web AI Slop / No AI Slop de Fase 0](web-ai-slop-audit.md), realizada el 23/12/2026 hora de Santiago, commit `cc7bcd8760c40b0a3d889164ea03d935867494b9`. Evidencia de navegador, código, pruebas, contrastes y capturas en el documento original.
- Auditoría B: informe final del 24/12/2026 aportado por el propietario del repositorio, mismo commit auditado, con Impeccable 4.13.20, Web AI Slop, No AI Slop, inspección de código y navegador. El informe aportado registró 11 detecciones principales + 2 avisos en escritorio, 14 + 3 en móvil y consolidó 11 hallazgos (3 altos, 6 medios, 2 bajos). Estos son sus recuentos originales, **no** una nueva ejecución de Impeccable ni una puntuación general.
- PR 1 de la auditoría A, [#106](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/106), fusionado (main `70fa78c6782f9f8460e3ad91ffc0ab6d23f684e7`), [CI main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51489692929) y [Pages](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51489690035) aprobados. Producción: índice, CSS, manifest, service worker y app.js coinciden byte a byte con el candidato publicado. Mejora CTA 390 px: y934→699. Se conservan los ocho modos.
- El propietario autorizó el 23/12/2026 23:15 el orden B y pidió combinar las dos auditorías, sin duplicar hallazgos. Los IDs H01-H11 corresponden a la auditoría B; las referencias A/Hxx corresponden al informe A, donde los IDs tienen significados diferentes. Las observaciones adicionales conservan su identificación para no perderlas.

## Orden de saneamiento autorizado

| Etapa | Rama | Hallazgos de B y correspondencias de A | Estado |
|---:|---|---|---|
| 1 | `fix/red-service-search` | H01: búsqueda de servicios de tabla Excel RED. Hallazgo nuevo funcional. | Completado: [#107](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/107), CI y producción verificados. |
| 2 | `fix/excel-table-semantics` | H02: Metro pierde encabezados al filtrar; H04: semántica de tablas Excel. Potenciar A/H04, legibilidad sin eliminar columnas. | Completado: [#108](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/108), CI y producción verificados (51500839080 y 51500837491). |
| 3 | `fix/metro-last-train-consistency` | H03: contradicción entre aviso general, GTFS de estación y tabla Excel; conservar advertencias A/§4. | Completado: [#109](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/109), CI 51524757326 / 51524761002; main 51525485720 y Pages 51525484200 aprobados. |
| 4 | `fix/transport-microcopy` | H08: ayuda inicial RED solicita estación (A/H05, A/H11); H09: denominaciones, metadatos y fecha (A/H05, A/H10). Incorporar como alcance a revisar la marca de predicciones guardadas A/H01 y los estados duplicados A/H11. | Completado: [#110](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/110), CI 51621173181 / 51621173183; main 51622240144 y Pages 51622238960 aprobados. |
| 5 | `fix/ui-contrast-legibility` | H05/H06: contraste, jerarquía y lectura (A/H03, A/H04, A/H08; A/H06 tokens y estilos repetidos con alcance acotado). | Completado: [#111](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/111), CI 51659312008 / 51659311968; main 51660421303 y Pages 51660419641 aprobados. |
| 6 | `refactor/mobile-navigation` | H07/H10: compactar navegación e iconografía (A/H02, A/H06, A/H07); #106 ya eliminó redundancias y mejoró CTA. | Completado: [#112](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/112), CI 51669343026; main 51678455623 y Pages 51678453789 aprobados. |
| 7 | `fix/visitor-counter-fallback` | H11: distinguir datos indisponibles de cero real (A/H09, discrepancia README UTC vs UI). | Completado: [#113](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/113), CI main 51682186160 y Pages 51682184459 aprobados. |
| 8 | `test/frontend-audit-regression` | Validación integral de B + A/H12 (tema PWA/manifest como verificación, no agregar modo oscuro) + A/H13 (rendimiento, no optimización especulativa). | Validación autorizada; [informe final y evidencia](frontend-audit-final.md). CI del PR y autorización de merge por verificar; dispositivos físicos no certificados. |

### Hallazgo adicional de A que no debe perderse

**A/H01, alto – estado de actualidad de RED:** cuando el proveedor falla tras devolver «En menos de 4 min», la tabla conserva el ETA anterior y el encabezado «EN VIVO · RED» aunque el status advierte que son predicciones guardadas. La señal se atenúa pero la etiqueta no cambia. [Evidencia original](evidence/fixture-red-stale-390.png). Se propone resolverlo dentro de etapa 4 (o PR dedicado si se autoriza adelantar), usando flag de actualidad y hora de la respuesta. Deben permanecer diferenciados datos reales, guardados y programados/estimados. Sin modificar el algoritmo de grupo ni backend.

Los problemas de contraste, etiquetas, iconos, densidad y tablas aparecen en ambas fuentes; no se contabilizan dos veces. La alerta de GTFS del 31/12/2026 y vigencia de PO, EFE y otros archivos permanecen en seguimiento separado. No certificar como obsoleta una fuente a partir de su nombre o de su fecha de descarga. No se incorpora rediseño completo, fuentes externas, ni dependencias de producción.

## Etapa 1 H01: búsqueda de servicio RED

### Estado inicial y causa reproducida

Base actual `70fa78c6782f9f8460e3ad91ffc0ab6d23f684e7` (después del PR 1 A). Datos del fixture idénticos a la revisión auditada: SHA-256 de redts-data.json.gz.b64 `d4d02fbac68d77291b41bf16ce768d33aca02f2d177c883d3f9b3c3c6dabff6e`.

La hoja contiene 1.984 filas físicas: una fila de metadatos, una de encabezados, **1.982 registros de servicio**. En la versión anterior, configureRedtsColumns buscaba encabezados que contenían «codigo», «usuario» o «servicio»; así incluía Unidad de Servicio, Hora Inicio Servicio y Hora Término Servicio. La función redtsNorm retiraba puntuación de la hora, convirtiendo 21:15 en 2115. El resultado original para 211 fue **29 de 1.983 filas**, con 21 registros ajenos al código. Reproducido a 390 y 1440 CSS px.

### Solución

- Reconocer explícitamente encabezados de código mediante aliases conocidos; se prioriza Código Usuario Servicio sobre encabezados menos específicos y se detecta contexto de la fila. Mismos campos al reordenar columnas; si hay ambigüedad o encabezado desconocido, no buscar horas ni elegir al azar.
- Usar la celda original por índice identificado, no buscar en todas las columnas renderizadas. Normalizar espacios y capitalización; permitir alfanuméricos; no convertir signos de puntuación a caracteres de un código.
- Coincidencia parcial por defecto. Opción «Coincidencia exacta del código» sin modificar la entrada. Limpiar sigue limpiando el término de búsqueda; conservar día seleccionado y los sentidos de las filas. Actualmente la tabla Excel tiene selector por día, no un filtro separado por sentido; no se añade uno sin necesidad ni se alteran filtros de los otros paneles.
- Encabezados visibles; metadatos conservados en hoja completa y excluidos de búsqueda/conteo de registros. Los datos fuente, colores, estilos de celdas, horas, formatos y hojas no cambian. El contador informa registros, no todas las filas físicas.
- 211 parcial: 8 registros (6 código 211, 2 variante 211c); exacta: 6; 211c: 2. Códigos que contienen horas como 313e eliminados de esa búsqueda. Sin coincidencias, consulta vacía, G09, mayúsculas, espacios y tipos de día probados. Fixture sintético reordena columnas, cambia encabezado, prueba metadatos y falla de forma cerrada si falta la columna de código.

### Evidencia antes / después

![Antes, 29 filas y servicios ajenos](evidence/h01-before-partial-390.png)

![Después, 8 coincidencias de código](evidence/h01-after-partial-390.png)

![Exacta, 6 registros](evidence/h01-after-exact-390.png)

[Variante 211c](evidence/h01-after-variant-390.png). [Antes, escritorio](evidence/h01-before-partial-1440.png) · [después](evidence/h01-after-partial-1440.png). [Recuento y filas antes](evidence/h01-before-partial-390.json) · [parcial después](evidence/h01-after-partial-390.json) · [exacta después](evidence/h01-after-exact-390.json).

### Pruebas, alcance y riesgos

- Nueva suite browser RED: Playwright con Chromium, fuente real exacta y fixtures aislados; activa desde el workflow de validación. Prueba 320/390/1280; código parcial/exacto, variante, espacios, mayúsculas, G09, hora inválida, cero, vacío/limpiar, filtros combinados de día y conservación del sentido, columnas reordenadas, encabezados desconocidos o ambiguos y restauración de coincidencia exacta/día tras recarga.
- Local: 30 suites JavaScript (incluida la nueva suite con fuente real y fixture reordenado), 37 pruebas Python, ESLint y sintaxis aprobados. CI de GitHub pendiente en el candidato.
- Cambio acotado a código de búsqueda Excel RED, control de coincidencia, prueba y activación de CI, versión de caché y documentación. Sin cambios backend, GTFS, PO, EFE, Excel ni otros algoritmos; no rediseño ni eliminación de funciones.
- Riesgo medio: alias de encabezado futuro no previsto, casos de columnas duplicadas y estado al recargar. Se protege contra falso positivo y se preserva hoja si no se puede identificar la columna; probar futuros formatos antes de ampliar aliases; no inventar datos.
- El PR #107 fue autorizado y fusionado en `eb04d86ae38a0ea1d0db97e43da194b180297841`. Ambos CI del PR y [CI main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51493804994) + [Pages](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51493803186) aprobados. Producción: seis recursos coinciden byte por byte; 211 parcial 8, exacto 6, 211c 2, 21:15 cero, laboral parcial 4. H01 completado.

## Etapa 2 H02 / H04: encabezados y semántica Excel

**Base comprobada:** `eb04d86ae38a0ea1d0db97e43da194b180297841` (H01 publicado). El propietario autorizó exclusivamente esta etapa el 23/12/2026 a las 23:59 de Santiago.

### Causa y alcance

`renderSheet` construía todas las celdas como td y `applySearch` ocultaba cualquier fila que no coincidiera con el texto, incluyendo las cabeceras. La búsqueda de Héroes en Línea 1 mostraba exclusivamente las cuatro horas y estación, sin indicar qué hora correspondía a cada sentido. En las combinaciones la misma búsqueda ocultaba los encabezados diferentes de cada línea.

Los archivos originales son idénticos a la base: `data.json` SHA-256 `477c1a04acc8e55574c2e0aefefd75467350825f4861ef4a6ff44eb02c5dfb0c` (15 hojas, 462 filas físicas, 225 registros de horarios) y `redts-data.json.gz.b64` SHA-256 `d4d02fbac68d77291b41bf16ce768d33aca02f2d177c883d3f9b3c3c6dabff6e` (1.984 filas físicas, 1.982 registros).

### Solución

- Identificar encabezados por contenido de cada hoja, no por índices fijos; separar información general, filas de datos y bloques de combinación. Filtrar los registros de horarios y mantener encabezados de estación/dirección y el título de la combinación pertinente. Sin coincidencias se informa cero registros; si no se reconoce el esquema, se conserva la hoja completa.
- Crear grupos tbody separados para conservar el orden y la geometría original. No se antepone thead a los metadatos porque invertiría su orden, ni se usa un thead único para las combinaciones con múltiples cabeceras intercaladas. Se utiliza th con scope e identificadores y headers explícitos para asociar estación, dirección, cierre, combinación y cada hora. En RED, el código es el encabezado de fila y cada columna tiene su encabezado.
- Mantener todas las filas, celdas, texto, colores, dimensiones y estilos de Excel en la vista sin filtro. Conservar los filtros RED de H01. No modificar importadores, backend, GTFS, PO, EFE, navegación ni algoritmos; solo actualizar versión de caché y el estado accesible del recuento Metro.
- Reproducción A/B: Línea 1 Los Héroes conserva 23:00 y 23:00 (cierres), San Pablo 23:23 y Los Dominicos 23:13. Combinaciones L1: dos filas Los Héroes con sus respectivos destinos L1/L2 intactos.

### Evidencias comparativas (390 px)

Antes:

![Los Héroes sin encabezados](evidence/h0204-before-heroes-390.png)

Después:

![Los Héroes con sus encabezados](evidence/h0204-after-heroes-390.png)

[Combinación Los Héroes antes](evidence/h0204-before-combination-390.png) · [después con ambas direcciones](evidence/h0204-after-combination-390.png).

[Escritorio antes](evidence/h0204-before-heroes-1280.png) · [después](evidence/h0204-after-heroes-1280.png) · [combinación antes](evidence/h0204-before-combination-1280.png) · [después](evidence/h0204-after-combination-1280.png).

### Pruebas y limitaciones

- Nueva suite Chromium a 320/390/1280 px: 45 vistas de las 15 hojas (7 líneas Metro, Tren Nos, 7 hojas combinaciones). Comprueba valores completos originales, 225 registros, búsqueda, ausencia de resultado, limpieza, asociación de cada hora con encabezados existentes y visibles, no desbordamiento; RED conserva 1.984 filas físicas, búsqueda 211 parcial/exacta y día. [Resultados reproducibles](evidence/h0204-regression-results.jsonl).
- A/B local con el mismo fixture y Chromium en 390/1280: se compararon los valores y nueve propiedades de estilo calculadas (fondo, color, tipografía, peso, cursiva, alineaciones, padding y whitespace) de todas las celdas Metro y RED sin filtro. Coincidencia exacta. Reproducir con `node tools/compare_excel_tables.cjs URL_BASE URL_CANDIDATO DIRECTORIO` tras servir ambos commits localmente e instalar Playwright.
- Local: 31 suites JavaScript, 37 pruebas Python, ESLint y sintaxis aprobados. La instalación de dependencias Python inicialmente demoró; la ejecución final con las versiones del CI pasó. CI del PR pendiente.
- El marcado y relaciones se verifican por DOM; no equivale a certificación de lectores de pantalla físicos. Safari/iPhone aún pendiente. Riesgo: futuras hojas con encabezados de otra forma deben revisarse con fixture; no se debe identificar una dirección por su posición arbitraria. No fusionar ni comenzar H03 sin autorización.

## Validación final

En la última etapa, con aprobación de merge de todas las anteriores y el nuevo dominio servido, repetir sin correcciones automáticas:

```sh
npx --yes impeccable@4.13.20 detect https://horariosbustrenmetrostgo.runs-on.dev/
npx --yes impeccable@4.13.20 detect --viewport 390x844 https://horariosbustrenmetrostgo.runs-on.dev/
```

Comparar principales/avisos por regla con 11/2 y 14/3 del informe B, sin atribuir defectos automáticamente. Repetir Web AI Slop y No AI Slop; comparar matriz, datos, accesibilidad y funciones con la primera auditoría A. No perseguir cero detecciones sacrificando utilidad. Mantener ambos informes originales como evidencia histórica.


## Etapa 3 · H03 · Último tren de Metro

Base: `a8c080cea2f6342e7e3efacab7d2c466f486707d` (PR #108 publicado). Sin cambios en datos, calendarios, PWA fuera de la versión de caché, algoritmo de salidas o planificador, ni backend/importadores.

### Hallazgo reproducido

Con V171, el 23/12/2026 a las 23:01 de Santiago, Los Héroes no tiene más salidas programadas GTFS. El listado de últimos trenes muestra como última salida programada 22:59 (L2, Hospital El Pino); Excel L1 contiene 23:23 y 23:13 para San Pablo y Los Dominicos respectivamente, además de las horas de cierre 23:00. El aviso anterior prometía tomar el último tren al ingresar a las 23:00. Las fuentes no prueban el paso real ni la vigencia operativa de la tabla para esa fecha. No corresponde reemplazar o extender el GTFS por Excel.

### Corrección

- El aviso de 23:00 es información general de ingreso de RED, no hora de paso ni garantía de abordar; conserva enlaces RED y Metro y la advertencia sobre combinaciones/horarios especiales.
- Próximas llegadas prioriza estación, fecha, fuente y resultado. Si no quedan salidas Metro en el GTFS de la consulta, aclara que eso no confirma el término de la operación. El aviso orienta a Tablas Excel Metro como referencia independiente, no como predicción.
- Los avisos generales se conservan desde las 22:00; el aviso Metro no aparece si se filtra exclusivamente por un servicio no Metro en una combinación. El de Tren Nos se conserva. Navidad mantiene su aviso específico del 25/12.
- El aviso compartido de primeros/últimos trenes y planificador deja de garantizar embarque. Los itinerarios, los horarios y las reglas existentes no se modifican.

### Evidencia y pruebas

- [Antes, Los Héroes a las 23:01 (390 px)](evidence/h03-before-heroes-390.png) / [Después](evidence/h03-after-heroes-390.png).
- [Resultados A/B de consulta con V171](evidence/h03-regression-results.jsonl): 390 y 1280 px, mismas filas y horas antes/después, incluidos 21:59/22:00/23:01, 24–27 de diciembre, medianoche, cuatro sentidos de Los Héroes, intermodal Estación Central y Tren Nos, primeros/últimos trenes y planificador nocturno. Se simula la fecha/hora de consulta, no el horario del servicio.
- La prueba `tests/metro-last-train-browser.test.js` utiliza por defecto un fixture comprimido de 909 viajes originales V171 y la primera hoja Excel sin edición de valores. Reproduce las mismas filas verificadas con el feed completo. Se puede repetir con `H03_REAL_FEED=1` mientras esté disponible la misma revisión; el generador `tools/build_metro_last_train_fixture.py` valida los SHA-256 exactos de las dos fuentes y no las modifica.
- No hay certificación de servicio efectivo ni prueba física de iPhone; Chromium emulado. CI pendiente de ejecución y revisión.


## Etapa 4 H08 / H09: ayuda por medio, fuentes y fecha de descarga

**Base:** `9e43fb90e9aba8a88cde2cc27f7463bd1930b23e` (#109 publicado y comprobado el 24/12/2026). El propietario autorizó H08/H09 el 24/12 a las 12:59 de Santiago. Se conserva el orden del plan.

### Hallazgos reproducidos

- H08: con RED seleccionado, el control indicaba «Código de parada» pero el resultado vacío pedía una estación. El cambio RED → Metro/Tren Nos/EFE/combinaciones → RED dejaba un mensaje genérico para dos tipos incompatibles de consulta. Al editar un paradero, el estado y los resultados anunciaban la misma instrucción.
- H09: el HTML decía actualizado al 29/11/2026, incluía un nombre de archivo fijo y el título se sustituía por «Horarios RED-Transantiago» al cargar. La primera fila original del Excel contiene «08-12-2026 | Descarga PO vigente», que identifica la descarga, no una fecha de vigencia. Ni la fecha anterior ni el nombre del archivo bastan para certificar la operación. Los workflows actualizan los datos y tokens de caché, no esos textos.
- A/H01: ante un error RED, las predicciones guardadas seguían apareciendo bajo «En vivo · RED», incluso con el icono de señal atenuado. A/H11: dos regiones activas repetían instrucciones al editar. Se revisaron ambos hallazgos asociados a esta etapa.

### Corrección

- Ayuda, etiqueta, ejemplo PA1, búsqueda cercana, selección y validación según medio. RED pide código de parada; ferrocarriles requieren estación. El estado de consulta y el mensaje de ayuda se separan; se mantiene la actualización por 60 s, loading, foco, ubicación y resultados. Al cambiar de medio se limpia el estado anterior de predicciones.
- Título estable «Horarios de RED Movilidad», corrección gramatical del modo Excel. Se identifican la hoja original y la fecha de descarga cuando la fila de metadatos antes del encabezado la declara explícitamente. Fecha inválida, ausente, no etiquetada como descarga o fechas contradictorias: «Fecha de descarga no informada». No se afirma vigencia. Se retiran fecha, archivo y recuentos físicos fijos del HTML; el recuento real del código permanece dinámico y las filas de origen se conservan.
- Un fallo conserva las mismas predicciones si existen, con «Guardadas · RED», sin icono en vivo, y muestra la última respuesta, no la hora del fallo. Si solo hay PO, la columna de RED no afirma en vivo; tras recuperación vuelve la etiqueta en vivo. No modifica ETA, agrupación, proveedores o cálculos de PO/GTFS/EFE.

### Evidencias comparativas (390 px)

[Antes H08](evidence/h0809-before-initial-390.png) · [Después H08](evidence/h0809-after-initial-390.png).

[Antes de H09](evidence/h0809-before-redts-390.png) · [Después: fuente y descarga](evidence/h0809-after-redts-390.png).

[Antes: predicción guardada etiquetada en vivo](evidence/h0809-before-stale-390.png) · [Después: guardada y hora de última respuesta](evidence/h0809-after-stale-390.png). La predicción en esta evidencia es simulada, no una consulta al proveedor.

### Pruebas

- A/B Chromium, Santiago, 320/390/1280 px, mismo Excel y mismos fixtures de predicción; [resultados](evidence/h0809-comparison.json). 1.984 filas físicas con 1.982 registros; 211 parcial 8, exacta 6, 211c exacta 2. Los servicios 103/117 y sus destinos, ETA y horarios PO idénticos antes/después para los tres anchos.
- Regresión navegador nueva: estado inicial, cuatro medios ferroviarios y retorno a RED, consulta inválida sin tráfico, error 503 con datos previos y recuperación, disponibilidad de solo PO sin falso en vivo, conservación de filas/destinos y hora, metadatos originales, fecha posterior, formato alternativo, fecha inválida, sin fecha, contradictoria, no etiquetada. Bloquea llamadas externas y simula el proveedor RED.
- El archivo Excel conserva exactamente SHA-256 `d4d02fbac68d77291b41bf16ce768d33aca02f2d177c883d3f9b3c3c6dabff6e`. No se alteraron ningún artefacto de horarios, los filtros de H01, las asociaciones H02/H04, reglas Navidad/H03, backend, importadores, colores ni navegación.
- Local: 33 suites JavaScript (incluye Chromium, regresiones H01–H04, PO/GTFS, accesibilidad, geolocalización y service worker), 37 pruebas Python, ESLint y sintaxis aprobados. Primer intento local sin dependencias Python y navegador fuera del servidor falló por entorno; repeticiones con dependencias y servidor aislado aprobadas.
- Riesgos: nuevos esquemas de fechas se muestran sin fecha hasta identificar su significado; no inferir vigencia ni rellenar con fecha de importación o fecha de hoy. No se certifica la operación real de RED, la lectura en dispositivo físico ni un nuevo Excel no suministrado. CI y autorización de merge pendientes.


## Etapa 5 H05 / H06: contraste y legibilidad

Base `a2e0d151a58e2ef1f0b4ce0acd08f6b60715f517`, #110 publicado. Autorización del propietario el 24/12/2026 a las 17:04 de Santiago.

### Hallazgos y cambios verificados

- H05: la cabecera de fuentes, las notas, el estado del planificador, encabezados, destino de buses y algunas celdas Excel presentan contraste inferior a 4,5:1. Se usan variables CSS neutras de texto/tamaño sobre los mismos fondos; cabecera blanca, notas más oscuras y mejor jerarquía de números. No cambia ninguna declaración de fondo CSS ni paleta de distintivos Metro, RED, EFE o rutas expresas.
- Excel: conservar el color de fondo, contenido, negrita, cursiva, columnas y asociaciones de encabezados. El color de texto importado se preserva si alcanza 4,5:1; de otro modo se elige negro o blanco por luminancia del fondo. Se verifica toda la hoja sin reescribir los archivos. No se sustituyen horarios ni se cambia ningún importador.
- H06: mantener Arial/font-stack y densidad útil de panel de pasajeros. Horas y cifras tabulares; notas metodológicas 14 px con límite 72ch, estados y metadatos 13 px, controles principales 14 px, tablas Excel móviles 13 px, salidas ferroviarias 12–14 px, horas RED al menos 12 px en tabla de cinco columnas. Textos largos se ajustan sin elipsis en dirección ferroviaria; no se elimina ninguna columna. En móvil la navegación conserva 11 px y la estructura existente por ahora; subirla y redistribuir las ocho opciones se evaluará en H07/H10. Ajustes menores al espacio superior para mantener la consulta visible a 320 px.
- Las tablas estrechas conservan la restricción de no desplazamiento lateral innecesario. La tabla combinada RED+PO sigue desplazable con primera columna fija cuando se requiere; no se reduce funcionalidad a costa de cumplir un umbral de diseño.

### Mediciones A/B (Chromium, 390 px salvo cabecera en 1440)

| Elemento | Contraste base → candidato | Tamaño base → candidato |
|---|---:|---:|
| Cabecera de fuentes | 4,26 → 5,62 | 10 → 12 px |
| Estado planificador | 4,02 → 6,06 | 11 → 13 px |
| Ayuda última salida | 3,84 → 5,80 | 11 → 13 px |
| Nota horarios diarios | 3,97 → 5,69 | 11 → 14 px |
| Encabezados RED próximas llegadas | 4,20 → 5,54 | 12 → 12 px |
| Texto secundario de buses | 3,58 → 6,06 | 9 → 11 px |
| Celdas Metro L1 (menor contraste) | 3,35 → 4,77 | 10 → 13 px |
| Celdas Excel RED | 14,88 → 14,88 | 10 → 13 px |
| Origen/descarga de RED | 3,71 → 5,60 | 11 → 13 px |

La nota de interpretación a 1440 px se limita de 1.324 a 561 px (72ch calculado). En 320 × 844 el botón principal termina en y843,2 frente a y841,6 inicial, sigue visible. No se cambia la agrupación de navegación.

Axe-core 4.10.3, **solo regla color-contrast** a 390 × 844: portada y consultas de planificador, primeros/últimos trenes, Metro Excel y RED Excel, 38 detecciones confirmadas en base (18+6+11+3), 0 en candidato en esas mismas vistas. 19 nodos base y 20 candidato necesitan revisión manual (incomplete), no equivalen a aprobaciones ni certifican todo WCAG. La medición calculada independientemente cubre además las otras vistas y celdas visibles de las 15 hojas. Se retienen avisos, expresos y colores con significado.

### Validación y evidencias

- Matriz 320, 375, 390, 430, 768, 1024, 1440 CSS px: ocho modos, CTA y desbordamiento del documento. A/B detallada a 320/390/1440: mismas filas, texto y fondos de tabla/insignias para llegadas simuladas PC7, 103 y 117 (con y sin PO), salidas diarias Baquedano (1.522 filas con cabecera), últimos trenes Los Héroes (12), bus 506 (457), las 15 hojas Metro y 1.984 filas RED; PO 106 y ruta Los Héroes–Inés de Suárez idénticos. Ningún archivo de horarios se modifica. Los tamaños de 320 CSS px incluyen prueba de reflujo equivalente a 640 px al 200%, no sustituye zoom real del navegador o iPhone físico.
- Nuevo `tests/contrast-legibility-browser.test.js` en CI. Para repetir A/B, servir base y candidato localmente, usar `TEST_BASELINE=1 TEST_SITE_URL=... node tests/contrast-legibility-browser.test.js` contra base y el mismo script sin TEST_BASELINE contra candidato. Para repetir axe local instalar `axe-core@4.10.3` y Playwright (solo pruebas) y ejecutar `node tools/audit-contrast.cjs URL_LOCAL`. [Mediciones, hashes y resultados axe](evidence/h0506-comparison.json).
- Evidencias: [nota antes](evidence/h0506-before-home-1440.png) / [después](evidence/h0506-after-home-1440.png); [planificador antes](evidence/h0506-before-planner-390.png) / [después](evidence/h0506-after-planner-390.png); [Excel Metro antes](evidence/h0506-before-metro-excel-390.png) / [después](evidence/h0506-after-metro-excel-390.png); [bus antes](evidence/h0506-before-bus-390.png) / [después](evidence/h0506-after-bus-390.png); [Excel RED antes](evidence/h0506-before-red-excel-390.png) / [después](evidence/h0506-after-red-excel-390.png).
- Local: 34 suites JavaScript y 37 pruebas Python, ESLint y sintaxis aprobados. En las primeras comparaciones se detectó una medición de tabla transitoria mientras se reemplazaba el DOM; se corrigió la espera para comprobar la consulta final y repetir A/B, con los mismos datos y fondos.
- Limitaciones: no se certifican lectores de pantalla, Safari físico ni aumento de texto desde ajustes de iOS. Los nombres extensos todavía pueden ocupar varias líneas en tablas de cinco columnas; preservamos la información y el ajuste de móvil aprobado, sin inventar abreviaturas. La iconografía/navegación y el contador corresponden a etapas posteriores. Sin tráfico real al predictor RED en pruebas y sin modificación productiva.

## Etapa 6 H07 / H10: navegación móvil e iconografía

Base `9347ed980058275bfc262eabdd29af88ddcf8a83`, #111 publicado. El propietario autorizó evaluar prototipos el 24/12/2026 a las 17:27 de Santiago y eligió la opción B (cuatro categorías) a las 18:18.

- Comparación previa: opción A (ocho accesos abreviados) conservaba un toque para cada vista; opción B mantiene Llegadas y Planificador directos y concentra Salidas de trenes/buses y Primer y último tren/bus en Horarios, y Tablas Metro/RED en Tablas. La segunda opción fue aprobada por el propietario. La categoría selecciona la última vista usada de ese grupo durante la sesión; abrir por primera vez Horarios muestra salidas de trenes y Tablas muestra Metro.
- Se mantienen los ocho botones de modo, sus identificadores de panel y el mecanismo de respaldo del HTML. Al cambiar categoría se activa el botón del modo correspondiente, sin duplicar handlers de datos ni alterar `app.js`. Los cambios por restauración de consulta sincronizan la categoría visible. `aria-pressed` sigue indicando un único modo activo; `aria-expanded` identifica los grupos. Los controles ocultos no entran en el orden de tabulación. Escape retorna el foco al grupo. No se elimina la navegación alternativa en caso de fallo de `app.js`.
- Los pictogramas SVG locales consistentes utilizan ancho 18 px, trazos y espaciado centralizados, con texto visible, nombres accesibles que incluyen la etiqueta y sin nuevas dependencias. Se conservan los colores de transporte, horarios, avisos y las rutas expresas. Se retiran las reglas de desplazamiento de la navegación antigua.
- Las cuatro categorías usan dos columnas a 320–375 px y cuatro desde 376 px; el cambio 600→601 px no cambia el alto del menú. Los botones visibles tienen al menos 44 px de altura. Se conserva la tipografía Arial.

### Mediciones de la portada (Chromium, CSS px)

| Ancho | Alto menú base → candidato | Borde inferior «Consultar llegadas» base → candidato |
|---:|---:|---:|
| 320 | 320 → 103 | 843 → 626 |
| 375 | 320 → 103 | 826 → 609 |
| 390 | 241 → 60 | 751 → 570 |
| 430 | 241 → 60 | 724 → 543 |
| 600 | 162 → 60 | 624 → 522 |
| 601 | 263 → 60 | 723 → 516 |
| 768 | 219 → 54 | 494 → 325 |
| 1024 | 133 → 54 | 408 → 325 |
| 1440 | 133 → 54 | 387 → 304 |

Sin desbordamiento horizontal del documento ni del menú en las nueve resoluciones. De 241 a 60 px en 390 px: reducción 75%. El cambio entre 600 y 601 px ya no aumenta el alto del menú. Los ocho modos se recorrieron en las nueve resoluciones con un único panel activo. Metro Héroes 1 de 27 y RED 211 8 de 1.982 en el mismo conjunto de datos a 320, 390 y 1440. La regresión de filtros por código/sentido y la semántica Excel siguen en sus suites con oráculos calculados desde los datos.

### Evidencias y validación

- [Portada móvil antes](evidence/h0710-before-home-390.png) / [después](evidence/h0710-after-home-390.png); [escritorio antes](evidence/h0710-before-home-1440.png) / [después](evidence/h0710-after-home-1440.png); [Horarios](evidence/h0710-after-daily-390.png), [Tablas](evidence/h0710-after-sheets-390.png). [Mediciones, resultados y hashes](evidence/h0710-navigation-comparison.json).
- Nueva prueba `tests/mobile-navigation-browser.test.js` ejecutada en base y candidato, incluida en CI. Verifica la navegación con teclado, ausencia de botones ocultos en tabulación, estado del grupo, restauración y los ocho modos incluso sin cargar `app.js`. Helper de pruebas compartido para activar los grupos mediante controles visibles; las demás aserciones funcionales se mantienen. En la prueba de la etiqueta del planificador se verifica el nuevo texto compacto y el nombre accesible completo. 35 suites JavaScript, 37 pruebas Python y ESLint aprobados localmente; CI pendiente.
- Caché PWA actualizada a `20261224-navigation`; no se modifica ningún archivo de fuente de horarios ni lógica de consulta, proveedores o backend. Verificación de PWA, WebKit y dispositivos físicos en la etapa integral; el cambio requiere una selección adicional para los modos agrupados. No se certifica WCAG ni se modifican los servicios productivos.

## Etapa 7 H11: disponibilidad del contador de visitas

Base `76198355856485723fff4cb612012d4f0f319542` (#112 publicado). El propietario autorizó H11 el 24/12/2026 a las 19:38 de Santiago. La corrección de navegación anterior fue verificada tras el merge: nueve archivos públicos idénticos al commit y reproducción de las ocho vistas con los recursos descargados de producción a 390 y 1280 px, sin tráfico a los proveedores.

### Hallazgo reproducido y corrección

Un HTTP 404 de la métrica diaria permitía mostrar el total válido, pero dejaba un guion ambiguo en la otra métrica. La prueba de navegador simula las dos respuestas (sin emitir visitas reales) y reproduce 42 / — en la base. En el candidato se muestra 42 / Sin datos. Cuando falta el total, la cifra diaria permanece visible; un valor válido de cero aparece como 0. Mientras una lectura está pendiente se muestra «Cargando…» si la otra ya está disponible. Si fallan ambas, se conserva el comportamiento anterior: el panel permanece oculto. Una respuesta ilegible, JSON inválido o conteo inválido no se transforma en cero.

Se conserva el píxel, ruta exclusiva, límites de fecha en UTC, omisión de credenciales y referente, DNT/GPC, ausencia de telemetría en previews, iframes y aviso legal, así como una sola visita por documento. El límite de espera de seis segundos dispone de respaldo AbortController para navegadores sin AbortSignal.timeout. README y guía aclaran que el día del contador se mide en UTC; no se modifica la zona horaria de las consultas de transporte ni la configuración de GoatCounter. PWA: caché `20261224-counter-fallback`.

### Pruebas y evidencia

- [Antes de la corrección, HTTP 404 diario simulado](evidence/h11-before-404-390.png) y [después](evidence/h11-after-404-390.png), con total válido de 42 en ambos.
- `tests/visitor-counter.test.js`: 8 pruebas unitarias aprobadas. Elemento opcional ausente, formatos numéricos agrupados, cero, valores inválidos, parcial diario/total, proveedor caído, privacidad y ruta exclusiva.
- `tests/visitor-counter-browser.test.js`: 14 escenarios aprobados con Chromium; éxito móvil y escritorio, preview/GPC/DNT sin peticiones, caída completa, 404 diario y total, cero, JSON inválido, cifra inválida, ambos HTTP 503, respuesta pendiente que se completa y timeout sin AbortSignal.timeout. En todos los casos se comprueba el acceso a las salidas de trenes, sin errores JS ni nuevos registros al cambiar de modo. Las solicitudes se interceptan íntegramente, sin tocar la analítica real. A/B con los mismos datos a 390 px.
- No se modifica ningún dato, algoritmo de horarios, operador, backend ni endpoint público. 35 suites JavaScript, 37 pruebas Python, ESLint y sintaxis aprobados localmente. No se certifica la vigencia de estadísticas del proveedor ni Safari físico. CI y autorización de fusión pendientes.

- #113 fusionado en `977650ac7b24c10269cecf3d8efe1d1a9aa60453`; [CI del PR](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51680306417), [CI main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51682186160) y [Pages](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51682184459) aprobados. Producción: 22 archivos comparados byte a byte y 14 escenarios reproducidos con los recursos públicos; estado H11 completado.

## Etapa 8: validación integral

[Informe completo, matriz, mediciones, limitaciones y comprobaciones finales](frontend-audit-final.md). El PR solo añade validación y documentación; no se autoriza la publicación definitiva.
