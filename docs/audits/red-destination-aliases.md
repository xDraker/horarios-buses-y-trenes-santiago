# Correcciones derivadas de la auditoría de destinos RED del 24-12-2026

Base: `5986b23fcbd6e3d449eb19fda99617debb1ee92d`. Se conserva #117 y el comportamiento de descargas offline de #116. Sin cambios a GTFS, PO, backend, proveedores ni horarios.

## Alcance

* Consolidar registros RED únicamente si coinciden código completo (sin distinguir mayúsculas), destino textual, sentido explícito de origen y estado/código de respuesta. Sin destino o sentido, con estado incompatible o variantes distintas, se conservan filas separadas. Se conservan todas las predicciones diferentes y solo se colapsan las identificadas por placa con ETA y distancia iguales. Sin identificación suficiente, no se descartan buses.
* Permitir asociaciones de alias si el índice del paradero acredita **un solo sentido para ese destino normalizado**, incluso si hay otros destinos/sentidos del mismo servicio en el paradero. La asociación de una fila con varias candidatas sigue prohibida; cuando el destino RED del circuito no coincide con el nombre completo ©, se conserva la prueba estricta de todos los patrones y la fila única por fuente.
* Abreviaturas/aumentos de nomenclatura comprobados: Sn. → San, únicamente como palabra completa; Metro B. de La Florida → Metro Bellavista de La Florida. Alias localizado D10 (Carlos Valdovinos / Carlos Valdovino) y I12 (Pueblito La Farfana / La Farfan), no coincidencias generales de plurales o truncamientos. El destino GTFS/PO sigue siendo la etiqueta principal.
* F03 hacia San Bernardo frente a Plaza San Bernardo, 228 Angelmó frente a Estación San Bernardo y G12 Cementerio Metropolitano frente a Av. Lo Espejo permanecen separados hasta verificar equivalencia de terminales y trazados. No se cambian códigos X/Y ni servicios sin GTFS.

## Evidencia reproducible

La muestra se tomó el 24-12-2026 (23:56–23:58 America/Santiago): 19 consultas RED, 245 filas; la fixture conserva exclusivamente etiquetas, sentido, código y estado (no guarda placas ni datos de vehículos). Los destinos se extrajeron del índice V171, cuyas 39.995 combinaciones servicio/paradero coincidían con V173. Las 205 combinaciones ambiguas (varios sentidos) están incluidas. Se verificaron las fichas oficiales RED de los alias localizados. Referencias: [RED catálogo](https://www.red.cl/jsonPO/servicios_todos.json?v=20261225_1), [D10](https://www.red.cl/jsonPO/servicio_D10.json?v=20261225_1), [I12](https://www.red.cl/jsonPO/servicio_I12.json?v=20261225_1), [421](https://www.red.cl/jsonPO/servicio_421.json?v=20261225_1), [V171](https://www.dtpm.cl/descargas/gtfs/GTFS_20261114_v2.zip), [V173](https://www.dtpm.cl/descargas/gtfs/GTFS_20261226.zip).

| Indicador sobre muestra | Base #117 | Candidato |
|---|---:|---:|
| Filas RED originales | 245 | 245 |
| Filas RED tras deduplicación | 245 | 243 |
| Asociaciones compatibles | 195 | 224 |
| Filas comparables sin asociación | 34 | 3 |
| Filas sin patrón/código GTFS/PO | 16 | 16 |

Las 195 asociaciones previas están comprobadas individualmente; todos los grupos programados conservan sus referencias y no se inventa una sola hora. La mejora no equivale a certificar todos los destinos en vivo: la muestra no es exhaustiva del predictor. Se ejecuta sin tráfico externo.


## Validación local

- Prueba de auditoría: 19 paraderos / 245 filas / 205 combinaciones ambiguas, preservación de 195 asociaciones anteriores, 224 asociaciones finales. Casos de buses diferentes, mismo bus/ETA/distancia, falta de identidad, sentido y estado opuestos.
- Chromium 158 en V171 (24/12) y V173 aislado (26/12), 390 y 1280 px: 14/14 escenarios por feed, 28/28 totales, incluyendo los tres destinos que deben permanecer separados.
- Regresiones #117: 8/8 casos de circuitos, 4/4 de alias anteriores; 103/117 PC7 en prueba de lógica. 
- Pruebas de lógica de aplicación, arribo RED, GTFS, planificador, PO/TS, festivos, contador y ventanas de horarios, sintaxis, ESLint: aprobadas.
- #116, descarga offline Chromium: 25 archivos, 20.779.837 bytes, ocho modos, fallos y vigencia comprobados, cero respuestas de red. 
- GitHub Actions ejecutará pruebas históricas con fixture congelada y pruebas contra el feed actual. iPhone físico no probado por esta auditoría.

## Seguimiento PA88 (25-12-2026, 00:40 Santiago)

La prueba en iPhone mostró B02n/B02N separados cuando una respuesta tenía una predicción y la otra no informaba buses. Una consulta posterior al mismo paradero confirmó código B02n y B02N (solo caja), destino Plaza Italia, sentido RED 1 en ambas, respuesta 01 con una estimación y respuesta 10 sin buses. El índice GTFS sigue identificando un único sentido/destino del circuito © El Barrero - Plaza Italia.

Se mantiene la consolidación exacta existente. Después de ella, si existen varias respuestas del mismo código completo, destino textual y sentido, se da prioridad a una **única respuesta positiva 00/01 con predicción** sobre respuestas 10 inequívocamente vacías. Si hay más de una positiva discrepante, otros estados, un destino/sentido distinto o una variante de código, se conservan las filas. No se descarta ninguna predicción.

La fixture nueva reproduce la respuesta del predictor sin placa y sin llamar a proveedores desde CI. Se comprueba que ambos órdenes devuelven una sola fila conservando la predicción y las tres horas programadas del 25 (01:08:03, 01:36:59 y 02:06:59). Se conservan los 245 casos anteriores, las 224 asociaciones y los tres destinos pendientes. No hay cambios de horarios ni datos.

Pruebas locales del seguimiento: Chromium 158, 16/16 escenarios V171 y 16/16 V173 (390 y 1280 px); incluida PA88 a las 00:40. Regresiones circuitos 8/8, alias anteriores 4/4, contratos, lógica RED, higiene, sintaxis y ESLint aprobados. Descarga offline: 25 archivos, 20.781.192 bytes, ocho modos disponibles sin respuestas de red. CI completo pendiente.

### Verificación de terminales — 25/12/2026 (F03, 228, G12)

Se descargaron las secuencias de paraderos de ambos sentidos en el catálogo oficial RED (JSON de detalle, versión de consulta 20261225_1) y se compararon con `trips.txt`, `stop_times.txt` y `stops.txt` de los ZIP oficiales V171 y V173. Ambos SHA-256 coinciden con los archivos previamente verificados. Los dos GTFS contienen idénticas secuencias y 142 viajes para los tres servicios; no se reemplazó el GTFS desplegado.

| Servicio, ida | Etiqueta RED | Destino GTFS | Terminal compartido | Secuencia GTFS / RED | Similitud ordenada |
|---|---|---|---|---|---|
| F03 | San Bernardo | Plaza San Bernardo | PG1222, Av. Central / Av. Balmaceda | 62 / 62 | 100 % |
| 228 | Angelmó | Estacion San Bernardo | PG741, Estación San Bernardo | 43 / 44 | 98,85 % |
| G12 | Cementerio Metropolitano | Av. Lo Espejo | PH72, Av. Lo Espejo / Gabriela Mistral | 49 / 51 | 96 % |

La similitud ordenada es 2 × número de elementos de los bloques coincidentes / suma de longitudes (Python SequenceMatcher, sin autojunk); el sentido opuesto obtiene 0 %, 2,08 % y 2,02 %, respectivamente. En 228, RED incluye PG204 adicional al comienzo; G12 tiene tres paraderos adicionales en RED (PG1, PG445, PG1438) y uno en GTFS (PG2194). No se han inventado ni modificado horarios. El catálogo puede diferir en paradas intermedias; la equivalencia es de sentido y destino, no de todos los horarios ni de todas las paradas.

Fixture reproducible: [red-terminal-audit-20261225.json](../../tests/fixtures/red-terminal-audit-20261225.json), con URL, hash, secuencias ordenadas y terminal para cada servicio. El alias exige código completo, etiqueta exacta normalizada, sentido de ida, candidato unívoco y que los patrones de ese candidato en el paradero también sirvan el terminal documentado. Si falta esa evidencia el resultado permanece separado. No se elige por similitud ni se equiparan sentidos numéricos universalmente; se conservan las etiquetas GTFS como principales y RED como alternativas visibles.

Regresión histórica: 245 respuestas originales en 19 paraderos, 243 tras deduplicación, 227 asociaciones (224 del #118/#119 + estas tres), 16 sin cobertura, 205 pares ambiguos protegidos. Las pruebas comprueban ausencia de terminal, patrón sin terminal, sentido opuesto, variante y etiqueta no reconocida. La PWA cambia su versión de caché para evitar código anterior mezclado.
