# Candidato v1.0.0: auditoría y control de salida

**Estado actual (corte 29–30/12/2026, Santiago): NO PUBLICAR.** Candidato documental #71 actualizado sobre main `47d87c1f9ca886a8ed89f44477bffa0baa975818` (PR #148). Se conserva el histórico; no se autoriza merge, etiqueta, lanzamiento ni despliegue.

## Quinto corte: cierre de tercera auditoría y PO de enero

### Confirmaciones

- [Cierre tercera auditoría](audits/third-frontend-audit-closure.md), [PR #148](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/148) fusionado. A01–A04 corregidos por #146/#147, regresiones históricas H01–H11 y R01–R05 verificadas en los casos de prueba. Impeccable 4.13.20 y 4.13.22: ocho escaneos locales con commits exactos; 3 detecciones contextuales y cero avisos en el cierre tanto escritorio como móvil. El navegador temporal no pudo acceder al dominio directamente, por lo que se utilizó copia HTTP local de los archivos publicados verificados; sin puntuación sintética. No se cambian Arial, colores, alertas ni contenedores funcionales.
- [CI PR #148](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/52662747260) 25/25 pasos; [CI main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/52664842530) 24 aprobados, 1 omitido por alcance del evento push. Matriz de 12 resoluciones × 9 vistas × 3 motores, fuentes plegables y filtros, oscuro/claro, teclado y búsqueda, PO especiales y fecha. El paquete PWA de las pruebas contiene 28 archivos; ocho funciones de consulta offline y Avisos con estado guardado/indisponible, no información en vivo. Confirmación física previa del iPhone 26/12 a las 22:43, no repetir como si faltara.
- Se verificaron diez archivos de producción con HTTP 200 y bytes idénticos a main: HTML, app.js, CSS, SW, manifest, avisos.js, PO ordinario/especial, marcador GTFS y EFE. Backend /health 200 y estado ok; no se invocó predictor ni se modificó Render. La cobertura y errores del proveedor son independientes.
- V173.20261226 vigente 26/12/2026–31/01/2027. #128 preserva las horas de las paradas existentes y limita estimaciones nuevas a Pedrero, Mirador y Camino Agrícola. Planificador #130–132 identifica Metro/Tren, alternativas expresas viables y combinación vía Estación Central/San Bernardo. EFE del fichero verificado: horario 29/12, consulta 29/12 00:30 Santiago, 63 viajes reconstruidos. El fichero se actualiza diariamente; no afirmar fecha siguiente por la hora del sistema.
- #134 y #135 automatizan PO ordinario, conversión y publicación; #136/#137 gestionan PO especial fechado con reemplazo parcial, anexos 1 y 8, códigos TS y colores retornables. #126 cerrado sin merge, sustituido por la lógica fechada. #138–145 incorporan avisos, corrección 103, plegado de avisos/fuentes y selección automática de día. No hay cambios productivos propios de #71.

### Puerta PO de enero: comprobación de la función real

Fuente DTPM ordinaria consultada HTTP 200: [Programa de Operación](https://www.dtpm.cl/index.php/programas-de-operaciones) continúa apuntando a [Consolidado 12/12/2026](https://www.dtpm.cl/descargas/poss26/PO-vigente_12Dic2026.zip), descargado 29/12 por la automatización. No se encontró sucesor en el índice. [Días Especiales Programados 2026](https://dtpm.cl/index.php/programas-de-operaciones/dias-especiales-programados-2026) responde 200 y contiene Navidad 24–25/12 y Apoyo Estival 26/12–08/01; Año Nuevo listado es 01/01/2026, no 2027. La URL de 2027 probada responde 404. No se presume que no pueda publicarse más adelante.

Se ejecutaron las funciones reales `poOrdinaryForDate` y `mergeSpecialPoRoutes` del código actual sobre los JSON publicados. Se separan las identidades ordinarias de registros efectivos con overlays de fecha/tipo de día:

| Fecha | Tipo de día | Ordinario | Con PO especial estival |
|---|---|---:|---:|
| 31/12/2026 | Laboral | 436 | 436 |
| 01/01/2027 | Domingo y festivos | 290 | 407 |
| 03/01/2027 | Domingo y festivos | 290 | 407 |
| 08/01/2027 | Laboral | 290 | 432 |
| 09/01/2027 | Sábado | 290 | 290 |

146 identidades ordinarias vencen el 31/12 (144 códigos; U2 9, U3 56, U4 31, U5 50). El apoyo estival representa temporalmente algunos de esos códigos y expira el 8/1; no es el PO ordinario sucesor. Los seis códigos reforzados de Año Nuevo previamente sin registro ordinario (303, 426, 506, 119, 508, 516) ahora tienen registros del apoyo estival para el perfil festivo; 513 mantiene registro ordinario y overlay. Esto **no certifica las salidas extraordinarias de Año Nuevo** ni que cada sentido/TS esté cubierto: todavía falta el documento oficial específico y el sucesor ordinario. No interpretar un registro ausente como servicio suspendido.

[Verificación y datos de este corte](audits/evidence/release/verification-20261230.json). Debe repetirse al aparecer una fuente nueva, comprobar identidad unidad/TS/sentido y fecha, verificar ambos anexos/procedencia y que la automatización publique artefactos válidos. Mantener el último dato válido si un proveedor falla.

### Puertas de salida vigentes

| Puerta | Estado |
|---|---|
| Aplicación, CI y auditoría frontend | Aprobados sobre main #148; sin hallazgos altos ni pendiente frontend confirmado |
| GTFS enero y PWA | V173 publicado; pruebas offline de 28 recursos y 3 motores; iPhone confirmado previamente |
| PO ordinario enero | **Bloqueada**, 146 identidades sin sucesor ordinario |
| PO específico Año Nuevo | Pendiente publicación/verificación, independiente del apoyo estival; avisos de refuerzos oficiales ya publicados |
| Backend, accesibilidad y rendimiento | Salud actual verificada; informes de seguridad/Lighthouse anteriores se conservan como históricos, no cifras actuales. Lectores de pantalla e INP en campo no certificados |
| Release | **NO AUTORIZADO.** Mantener PR #71 borrador, sin tag ni publicación |

## Cuarto corte histórico (26/12/2026)

### Estado verificado

- [#127](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/127) fusionado sobre main. [CI del PR (aplicación)](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/52025781236) y [contratos](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/52025781189) aprobados; [CI main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/52027102558) y [Pages](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/52027100911) aprobados tras fusionar. En este corte se volvió a comprobar HTTP 200 y SHA de blob Git de index.html, app.js, styles.css, service-worker.js, gtfs-source.json y po-data.json: los seis coinciden con main. [Evidencia de este corte](audits/evidence/release/verification-20261226.json).
- [Segunda auditoría](audits/second-frontend-audit-remediation.md): R01–R05 corregidos; 42 combinaciones hoja/ancho, 15 hojas × 3 anchos, metadatos independientes, etiquetas L5, preservación de las horas originales. Combinaciones L1 a 320 px: encabezado 97→292 px, 13 px de texto, sin desbordamiento. Impeccable 4.13.20 en comparación controlada: 2+1→2+0 escritorio, 2+0→2+0 móvil. Se mantienen Arial y contenedores funcionales; el informe externo 4.13.21 tiene una versión diferente. No se afirma conformidad WCAG completa.
- [#115](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/115) publicado: calendario RED de Domingo y Festivos y regresiones históricas V171. V173 se activó el 26/12, no en Navidad. Metadatos actuales: V173.20261226, cobertura 26/12/2026–31/01/2027; 26.137 viajes, 18.486 paradas, 9 rutas ferroviarias y 416 RED. SHA-256 del ZIP oficial: `2f048eb316028264232afb4f7caef5b9585907b472ebd9181736d03726b7ecae`.
- [#116](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/116) descarga voluntaria, conservación del paquete válido ante errores y ocho modos offline. La batería de #127 verificó 25 archivos, 20.758.748 bytes, ocho modos y vigencias tras recarga offline; no hubo respuestas del origen durante consultas desconectadas. Predicciones en vivo, actualización de datos y contador requieren red. El 26/12 a las 22:43 (Santiago), el propietario confirmó que probó la PWA actualizada en su iPhone en modo avión y que funcionó tras cerrarla y volver a abrirla. Confirmación física del usuario, no medición instrumentada ni validación individual de cada consulta.
- [#123](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/123) conserva el ZIP original y aplica un ajuste temporal V173 de los expresos L5 ante la discrepancia de las paradas. Pedrero roja, Mirador verde y Camino Agrícola común; se distinguen estimaciones de programación oficial y se conserva el ajuste offline. Pruebas anteriores: 512 expresos afectados, resto intacto, sin inversión de orden en paradas compartidas. No certifica horarios reales; revisar contra el próximo GTFS oficial.
- Backend /health: HTTP 200, `{"status":"ok"}` en comprobación de este corte. No se realizaron consultas al predictor ni cambios en Render. Los resultados Lighthouse, auditoría de seguridad y dependencias del tercer corte corresponden al SHA y entorno de aquella fecha: no se presentan como nuevas ejecuciones. No hay medición INP de campo.

### PO de enero: bloqueo reproducido sobre los datos publicados

- El PO vigente conserva 436 recorridos y no tiene historial todavía; 146 declaran hasta 31/12/2026 y 290 hasta 12/11/2027 (formato de origen MM-DD-AA). El JSON publicado coincide con el objeto Git `aa8aead16519fa2c216b19d2a6a98cb2dbc8ea32`.
- Se ejecutó la función real `poRoutesForDate` de main aislada en Node, con ese JSON exacto: 436 recorridos el 26/12 y 31/12; 290 el 01/01 y 31/01. No se sustituye la falta de cobertura PO con horarios ficticios de GTFS. Esto mide selección de filas del PO, no la cantidad de servicios GTFS disponibles ni confirma su operación real.
- [Índice oficial DTPM](https://www.dtpm.cl/index.php/programa-de-operacion) consultado en este corte: sigue enlazando [Consolidado PO vigente 12/12/2026](https://www.dtpm.cl/descargas/poss26/PO-vigente_12Dic2026.zip). No se verificó allí un consolidado sustituto para enero. Las propuestas del primer semestre efectivo desde febrero no acreditan cobertura de enero.
- [#124](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/124) y [#125](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/125) fusionados: importación explícita parcial y conservación histórica de itinerarios. No equivalen a una importación del PO sucesor. 
- [#126](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/126) se mantiene independiente y pendiente por decisión expresa del propietario. El head observado `af5f36200970090da4357107f4662eb4d07f87f6` añade selección por fecha en el arranque y versionado de caché, pero conserva transferencias indefinidas de operador que requieren verificar una posterior reasignación válida al operador anterior. Está detrás de main y todavía requiere resolver conflictos y ejecutar pruebas del head integrado; no se modifica ni fusiona aquí.

### Puertas antes del lanzamiento

| Puerta | Estado |
|---|---|
| Aplicación, despliegue y auditorías | Aprobados para main anterior a este informe; seis artefactos públicos iguales |
| GTFS enero | V173 publicado, vigencia y fuente confirmadas; ajuste L5 identificado como estimado |
| PWA offline automatizada | Aprobada en tres motores en CI #127; no sustituye teléfono físico |
| PO enero | **Bloqueada:** 146 recorridos sin nueva vigencia verificada |
| #126 | Pendiente independiente; no forma parte de la candidata |
| iPhone físico | **Aprobado por el propietario**: PWA actualizada, cierre/reapertura en modo avión (26/12, 22:43) |
| Rendimiento, seguridad y accesibilidad | Resultados del corte 24/12 conservados, repetición afectada y tecnologías de asistencia reales pendientes de cierre; no se certifica INP en campo |
| Release | **NO AUTORIZADO.** Sin etiqueta, merge ni lanzamiento |

### Guía de repetición de la prueba física (confirmada por el propietario el 26/12)

1. Con red, abrir la aplicación instalada, recargar y pulsar «Descargar offline»/«Actualizar offline». Esperar confirmación de los 25 archivos y comprobar fecha de cobertura V173.
2. Activar modo avión, cerrar la PWA y abrirla desde su icono. Consultar Planificador (Inés de Suárez → Protectora de la Infancia), Tablas RED (211) y Salidas de trenes (Baquedano, lunes 28/12; conservar etiqueta estimada cuando corresponda). Verificar que se mantienen las alternativas y no se presentan predicciones en vivo.
3. Reactivar red, actualizar offline si corresponde y comunicar cualquier fallo. No se requiere desinstalar.

## Registro histórico (no representa el estado actual)

## Tercer corte: validación de la versión candidata (24/12/2026)

### Identidad y pruebas confirmadas

- Frontend publicado: `ec9a30229694317b97e1ef940216455604284c9c` (PR #114). [CI main 51694781824](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51694781824) y [Pages 51694779978](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51694779978) aprobados. Seis archivos públicos verificados byte a byte después del último merge; HTTPS 200 en nueva comprobación. Referencias de caché `20261224-counter-fallback`.
- [Auditoría frontend final](audits/frontend-audit-final.md): 11/11 hallazgos consolidados publicados; 216 combinaciones de Chromium/Firefox/WebKit, 36 suites JS y 37 pruebas Python. Impeccable 4.13.20: 11→2 escritorio y 14→2 móvil (base local 13→2); Arial y contenedores funcionales se conservan. Correcciones de contraste, semántica, navegación y fuentes verificadas. WebKit en Linux no equivale a Safari físico. Las observaciones menores del informe A siguen documentadas.
- Backend Render: despliegue activo `947e38b3004b3b957977bb8158db0210bc2a18dd`, rama `backend/red-predictor`, servicio sin cambios. /health HTTP 200, `{"status":"ok"}`. 10 pruebas de la rama desplegada aprobadas en laboratorio, con RED simulado. pip-audit 2.10.0 sin vulnerabilidades conocidas en los tres paquetes directos fijados y en 14 dependencias resueltas localmente; no certifica el inventario exacto del contenedor Render ni consulta real actual del predictor. No se generó tráfico al proveedor.
- Gitleaks 8.24.2, escaneo de instantáneas completas de archivos rastreados de main y backend exactos, con salida redactada: 0 detecciones en cada una. No es certificación de todo el historial ni de secretos privados de Render.

### Lighthouse sobre producción

Repetición con Lighthouse 12.6.0, Chrome Headless 158.0.8127.0, perfil móvil simulado, tres navegaciones frías sobre el dominio público, bloqueo de GoatCounter y RED para no contaminar estadísticas ni depender del proveedor. HTML/CSS/JS y fuentes iniciales HTTP 200. [Datos de las tres muestras](audits/evidence/release/lighthouse-20261224.json).

| Objetivo | 3 muestras | Mediana | Estado |
|---|---|---:|---|
| Performance ≥90 | 95 / 99 / 93 | 95 | Cumplido en laboratorio |
| Accessibility ≥95 | 100 / 100 / 100 | 100 | Cumplido en laboratorio |
| Best Practices ≥95 | 100 / 100 / 100 | 100 | Cumplido en laboratorio |
| SEO ≥90 | 100 / 100 / 100 | 100 | Cumplido en laboratorio |
| LCP ≤2,5 s | 1,18 / 1,29 / 2,46 s | 1,29 s | Cumplido en laboratorio |
| CLS ≤0,1 | 0 / 0 / 0 | 0 | Cumplido en laboratorio |
| TBT | 0 / 3 / 19 ms | 3 ms | Informativo |
| INP ≤200 ms | No medido en campo | — | Pendiente de datos reales |

Estas cifras no sustituyen mediciones de usuarios ni certificación WCAG. La versión de Chromium y el entorno son diferentes al corte del 19/12; la mejora es observada, no una estimación causal exacta. El contador se validó por separado mediante fixtures en #113.

### Fuentes y condición de salida de enero

**GTFS sucesor localizado y validado.** [Índice DTPM](https://www.dtpm.cl/index.php/gtfs-vigente) y [GTFS_20261226.zip](https://www.dtpm.cl/descargas/gtfs/GTFS_20261226.zip) responden. Archivo íntegro, SHA-256 `2f048eb316028264232afb4f7caef5b9585907b472ebd9181736d03726b7ecae`, V173.20261226, vigente **26/12/2026–31/01/2027** conforme a feed_info.txt, no al nombre. 26.137 viajes y 18.486 paradas; 9 rutas ferroviarias y 416 RED, ambos JSON construidos y validados localmente. El 01/01 el calendario agrega F/D y elimina L/V. **No publicar V173 antes del 26/12**, porque no cubre Navidad; V171 sigue vigente hasta 31/12. El importador existente evita reemplazar datos por un feed futuro. El workflow automático programado debe verificarse tras iniciar vigencia.

Durante esta prueba se reprodujo un defecto real: primeras/últimas RED seleccionaban la columna Laboral el 1 de enero. G37, PG741 hacia El Romeral, indicaba 06:30 cuando el perfil festivo de Anexo 1 contiene 09:00. Además, con los datos V173 8 de 36 suites históricas no ejecutaban las consultas esperadas porque sus fechas quedaban fuera de cobertura. Se abrió [PR #115](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/115) separado: corrección de festivos, pruebas históricas fijadas a V171 y comprobación separada de la fuente actual. 38 suites JS locales aprobadas tras repetición de browser-smoke, 37 Python aprobadas y prueba V173 en 390/1280: G37 1/1 y 3/1 09:00–23:00; G15 conserva ausencia de festivos; Metro, Nos, planificación y fecha fuera de rango correctos. El PR #115 aún requiere CI y autorización de merge. [Evidencia de rollover](https://github.com/xDraker/horarios-buses-y-trenes-santiago/blob/fix/gtfs-rollover-holidays/docs/audits/gtfs-rollover-2027.md).

**PO independiente:** el índice oficial [Programa de Operación](https://www.dtpm.cl/index.php/programa-de-operacion) conserva [Consolidado PO 12/12/2026](https://www.dtpm.cl/descargas/poss26/PO-vigente_12Dic2026.zip). El JSON publicado tiene 436 recorridos: 290 declaran término en 2027 y 146 el 31/12/2026. Sigue pendiente comprobar un PO de enero y su conversión completa; la renovación de GTFS no lo sustituye.

- EFE publicado 24/12, 76 viajes reconstruidos; [ejecución 51685165106](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51685165106) verde. No presume cobertura para otra fecha.
- [GTFS run 51641469939](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51641469939) verde el 24/12, no implica haber publicado V173. [Monitor de datos 51668890420](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51668890420) verde.
- [PO run 50968555693](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50968555693) verde; último cambio real del JSON 09/12. Metro Excel actualizado 10/12 (último workflow posterior cancelado; no se infiere que el archivo esté vencido). REDTS publicado 09/12, archivo original/consolidado independiente. Revisar próximas cargas sin modificar las fuentes ni la configuración de producción.

### Matriz de decisión

| Puerta | Estado |
|---|---|
| CI y despliegue frontend, auditoría visual | Aprobados para ec9a302; repetir tras #115 y renovación de datos |
| Rendimiento y accesibilidad de laboratorio | Objetivos medidos aprobados; INP real y lectores físicos no certificados |
| Backend y seguridad | Salud, pruebas locales, auditoría de dependencias y escaneo de archivos actuales aprobados; no certificación de disponibilidad del proveedor |
| #115 (feriados y CI de rollover) | Pendiente CI, autorización, fusión y verificación |
| GTFS enero | ZIP oficial y conversión validados aisladamente; publicar solo desde inicio de vigencia y comprobar actualización automática |
| PO enero | 146 recorridos con término declarado 31/12; pendiente fuente sucesora |
| iPhone/PWA instalada | Pendiente confirmación física del usuario; no se sustituye por emulación |
| Lanzamiento v1.0.0 | **NO AUTORIZADO; no publicar** |

### Guía de verificación física (iPhone)

1. Abrir el dominio en Safari, Llegadas y Horarios/Salidas de buses. Consultar T469 y G09; deben ofrecer el mismo recorrido. Verificar navegación y que las ocho funciones están accesibles.
2. Abrir la PWA desde el icono instalado, cerrar y reabrir; comprobar navegación, formulario y aviso legal, con conexión. Confirmar que el contador aparece si tiene datos, sin interpretar un dato ausente como cero.
3. Abrir previamente el aviso legal y Tablas RED, buscar 211; activar modo avión y repetir la consulta cacheada y el aviso legal, sin esperar predicciones en vivo. Reactivar conexión. Indicar versión/dispositivo y cualquier fallo. No se exige desinstalar la PWA.

### Notas de lanzamiento (borrador, no publicar)

- Consulta de llegadas RED, horarios programados/estimados, Metro, Tren Nos, EFE y planificador con alternativas, con fuentes diferenciadas.
- Búsqueda de recorridos/código TS, paraderos y estaciones geolocalizadas, tablas originales y opciones de primeras/últimas salidas.
- PWA y caché con identificación de cobertura, actualización de datos automatizada, accesibilidad y navegación móvil; privacidad del contador.
- Limitaciones: horarios estimados, no seguimiento ferroviario en vivo; disponibilidad variable del predictor, calendario especial sujeto a fuente oficial, cobertura GTFS/PO de la fecha consultada.
- Reversión: [guía de mantenimiento](mantenimiento.md); conservar versión y fecha de los datasets válidos, revertir por PR autorizado y comprobar CI, Pages y Render por separado. Nunca volver a un calendario vencido. No crear etiquetas ni GitHub Release hasta la aprobación explícita y revisión del SHA definitivo.

---

**Estado: no publicar.** Auditoría del 19 de diciembre de 2026, hora de Santiago. El commit auditado no es el candidato definitivo. Este PR es de documentación: no autoriza merge, cambios en Render, etiqueta, GitHub Release ni anuncio.

## Segundo corte: pruebas finales, 19 de diciembre de 2026 (Santiago)

**No publicar.** Frontend verificado en la web principal con `app.js?v=20261219-po-ts-short`, correspondiente a `2e03870`. Los resultados de este corte sustituyen los estados de backend, Firefox y Lighthouse del primer corte, sin certificar los puntos pendientes.

| Prueba | Resultado |
| --- | --- |
| Backend Render y RED real | [PR #96](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/96) fusionado en la rama de Render; despliegue automático activo en `947e38b3004b3b957977bb8158db0210bc2a18dd`. `/health` respondió `ok`; el [CI del backend](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50529995275) pasó 13 pruebas con RED simulado y auditoría de dependencias sin vulnerabilidades conocidas. Una consulta manual en producción a PC495 mostró predicciones en vivo de 501 y 518 junto a sus horarios programados. 504 conservó los programados sin buses en vivo. Se limpió la consulta para detener el refresco; no acredita todos los paraderos ni disponibilidad continua. |
| Firefox ESR 140.0 | Web principal: panel inicial, `T469` y `G09` devuelven la misma tabla, y el aviso legal abre correctamente. Anchos reales de ventana headless: 450 y 1280 px; sin desbordamiento horizontal global en estos casos. Firefox no aceptó un ancho de ventana de 390 px en este entorno. |
| Actualización y modo sin conexión | Chromium 131, perfil persistente, servidor local: HTML y JS exactos del frontend anterior `2c3252e` → `2e03870`, con service worker idéntico entre ambos. Se verificó la carga del script nuevo con conexión, su copia exacta en caché y que Inicio actualizado y Aviso legal seguían siendo páginas distintas sin red. No equivale a comprobar icono de pantalla de inicio ni actualización de una PWA instalada en iOS. |
| Lighthouse móvil sobre producción | Lighthouse 12.6.0 / Chromium 131, tres navegaciones con caché fría, con GoatCounter excluido para no sumar visitas al contador. Performance **89/88/86** (mediana **88**, meta **90**); LCP **2,32/2,19/2,19 s** (mediana **2,19 s**, meta **≤2,5 s**); CLS 0 en las tres; TBT mediano 374 ms. Accesibilidad 96, buenas prácticas 96 y SEO 100 en las tres. Se repitieron los avisos de contraste y nombre accesible del enlace de marca. No se midió INP de usuarios reales; TBT no lo sustituye. |
| Enero y validación física | El marcador de `main` conserva GTFS `V171.20261114` hasta 2026-12-31 y el índice de DTPM consultado sigue mostrando el del 14/11. Sin GTFS sucesor ni PO de enero verificados. Safari en un iPhone y actualización de la PWA desde el icono instalado siguen pendientes. |

Recomendación: resolver el rendimiento inicial y los avisos de accesibilidad en un cambio acotado, repetir la misma batería y validar la transición a enero. En iPhone, abrir la web en Safari y también desde una instalación de la pantalla de inicio, comprobar que `T469` muestra G09 tras cerrar y reabrir, y verificar el aviso legal previamente visitado sin conexión. Todavía no se designa candidato ni se crea etiqueta o GitHub Release.

## Primer corte: línea base histórica

### Identidad exacta de este corte

- **Frontend:** `2e03870da055d25e3896a2a7ce95c3a0fe04b784`. [Validación de main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50528135359) y [Pages](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50528134038) aprobados. La [web principal](https://horariosbustrenmetrostgo.runs-on.dev/) respondió HTTPS 200; HTML y JS versionado coinciden byte a byte con este commit.
- **Backend:** Render ejecuta `backend/red-predictor` en `e0f846ef4fbae1c56d0e268d4f7e48ac01762b81`. El código, las dependencias y las pruebas no son los mismos que en main. No cambiar la rama de Render a main como atajo: se perderían controles propios de la rama desplegada.
- **Datos:** GTFS `V171.20261114`; [marcador exacto](https://github.com/xDraker/horarios-buses-y-trenes-santiago/blob/2e03870da055d25e3896a2a7ce95c3a0fe04b784/gtfs-source.json). EFE, PO, Excel de Metro y REDTS son fuentes independientes.

## Requisitos de salida

1. **Vigencia.** El [índice oficial de DTPM](https://www.dtpm.cl/index.php/gtfs-vigente?width=wide), comprobado por HTTPS, sigue enlazando [el archivo del 14 de noviembre](https://www.dtpm.cl/descargas/gtfs/GTFS_20261114_v2.zip). El dataset de buses y el ferroviario vencen el **31 de diciembre**. No se ha verificado un sucesor. Validar que el nuevo ZIP, una vez publicado, realmente cubra enero y que el sitio muestre datos del nuevo feed en RED, Metro y Nos, de forma independiente. 146 de 436 registros del PO declaran término el mismo día; verificar el PO de enero por separado.
2. **Backend desplegado.** La evidencia de dependencias de main no cubre el entorno que sirve Render. La comprobación de salud no quedó acreditada en este corte. Los nueve tests de la rama desplegada pasaron localmente con el proveedor simulado, sin acceso por red y con un entorno de laboratorio distinto del de Render; no certifican producción. Siguiente paso: actualizar y auditar las dependencias resueltas de la rama desplegada en un PR separado, preservando los controles de concurrencia, caché, CORS y recuperación. Cualquier despliegue necesita aprobación.
3. **Firmar el candidato definitivo.** Cuando cambie código, datos o servicios, registrar el nuevo SHA de cada componente y repetir las pruebas afectadas. No preparar ni mover una etiqueta sin autorización explícita. La comprobación no equivale a lanzar públicamente.

## Matriz de aceptación

| Área | Evidencia de este corte | Estado |
| --- | --- | --- |
| Aplicación y dominio | HTTPS y coincidencia exacta de artefactos; CI de aplicación y Pages aprobados. | Verificado para este SHA |
| Horarios y PWA | Chromium a 390/1280 px: TS T469 y G09 muestran la misma tabla; Los Héroes y el bus 506 aplican la lógica referencial de Navidad. Inicio y aviso legal conservan páginas distintas al recargar sin conexión con caché preparada. Pasaron lógica y contratos. No es confirmación oficial del 25/12 ni una prueba desde una PWA instalada anterior. | Verificación parcial |
| Contador y privacidad | Confirmado visible por el usuario en web y PWA tras #92. Pruebas automatizadas de privacidad, preview y degradación; no se generaron visitas nuevas en esta auditoría. Un replay del dominio con respuestas simuladas mostró total y día UTC; una contabilización y dos lecturas interceptadas, ninguna solicitud real. | Verificación parcial |
| Seguridad y backend | La [auditoría de dependencias](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50455714917) con las mismas versiones directas de main fue verde, pero no cubre el build de Render. No hubo verificación nueva de secretos publicados ni del inventario completo de avisos del backend. | Bloqueado |
| Datos y automatizaciones | EFE: [ejecución](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50529303461) verde y artefacto con 50 viajes reconstruidos para el 19/12, no para fechas posteriores. Última publicación del Excel de Metro 10/12 (15 hojas); PO y REDTS Excel 09/12; auxiliar REDTS fechado 29/11. Fechas de publicación no certifican vigencia. | Bloqueado para enero |
| Compatibilidad, accesibilidad y consola | Chromium 390/1280 px sin errores JavaScript ni desbordamiento general en los recorridos comprobados. Firefox y WebKit no estaban instalados; Safari nativo y dispositivos físicos no probados. Lighthouse señaló dos contrastes de texto por debajo de 4,5:1 y un nombre accesible que no coincide con el texto visible en el enlace de marca. | Verificación parcial |
| Rendimiento | Lighthouse 12.6.0, Chromium 131, navegación móvil simulada contra servidor local, tres ejecuciones sin solicitudes externas. Medianas: rendimiento 91 (83/93/91), accesibilidad 96, buenas prácticas 96, SEO 100, LCP 2,554 s (2,553–2,555), CLS 0 y TBT 298 ms. El LCP excedió 2,5 s en las tres; no se reprodujeron la compresión ni la caché de producción. INP y rendimiento de usuarios reales no medidos. | LCP no alcanzado en laboratorio; campo pendiente |
| Reversión | [Manual](mantenimiento.md). Se invirtió #95 en copia local: cuatro archivos idénticos a `2c3252e` y prueba TS anterior aprobada. No se ejecutó rollback en producción ni se intervino Render. | Simulación frontend verificada |

## Rendimiento y cobertura

Objetivos móviles: Performance ≥90, Accessibility/Best Practices ≥95, SEO ≥90, LCP ≤2,5 s y CLS ≤0,1. INP ≤200 ms es un objetivo de campo; el laboratorio no lo mide. No usar TBT ni el benchmark interno como sustituto de INP o de la experiencia real. La optimización #73 redujo la mediana del cálculo local de cuatro índices fríos aproximadamente un 78 %; no mide la carga de la página. Ver [evaluación](timetable-performance.md).

## Pasos para cerrar la auditoría

- Verificar la transición de fuentes: ZIP, fechas y artefactos reales; no basta un workflow verde. Repetir días hábil, sábado, domingo/festivo, medianoche, avisos y transbordos con datos válidos.
- Validar el predictor en su propia rama y en una versión del entorno aprobada. Probar fallos y concurrencia con proveedores simulados; si se autoriza una consulta real, que sea única y acotada.
- Completar accesibilidad y actualización desde una PWA instalada; validar Safari/Firefox y un dispositivo móvil real. Revisar los objetivos no medidos o no cumplidos e identificar excepciones aprobadas.
- Reunir las notas definitivas y el procedimiento de reversión para cada servicio. Un PR de reversión necesita autorización y verificación posterior; nunca reescribir ramas públicas. No revertir datos a un calendario vencido. No desplegar ni publicar la v1.0.0 sin aprobación explícita.
