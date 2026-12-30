# Ruta Expresa L5: ajuste temporal V173

26 de diciembre de 2026. Base de comparación: `de94dd9b6646ed0e516e1a58b7ad4fa8d2c48fb2`.

## Hallazgo

Los GTFS oficiales V171.20261114 y V173.20261226 conservan en ambos sentidos los patrones anteriores al 14 de diciembre. [Anuncio de Metro reproducido por 24 Horas, 10/12/2026](https://www.24horas.cl/amp/actualidad/nacional/atencion-usuarios-de-linea-5-metro-modifica-las-rutas-roja-y-verde-estacion-comun). V173 (26/12–31/01) corresponde al [ZIP DTPM](https://www.dtpm.cl/descargas/gtfs/GTFS_20261226.zip), SHA-256 `2f048eb316028264232afb4f7caef5b9585907b472ebd9181736d03726b7ecae`.

| Estación | GTFS V173 | Cambio del 14/12 |
|---|---|---|
| Pedrero | Verde | Roja |
| Mirador | Roja | Verde |
| Camino Agrícola | Roja | Común |

## Estimación inicial (reemplazada el 27/12)

La aplicación conserva los archivos GTFS originales. En memoria, para V173 y únicamente si todos los expresos L5 presentan el patrón antiguo, selecciona el tren regular de 30 estaciones más cercano en hora de origen, mismo servicio (LJ/V) y sentido. Durante parte de la franja expresa no circulan regulares; las referencias más distantes están a unos 95 minutos. No hay evidencia de que estos tiempos sean la operación real.

Se calcula cada tramo modificado sumando tiempos de marcha del regular y detenciones solo en las estaciones que corresponden al patrón nuevo. Si el tiempo previo permite el cambio, se mantiene y reparte holgura entre los trayectos; si no, se amplía el tramo y se desplazan los tiempos posteriores. Se conservan terminales, salida inicial, orden, atributos de subida/bajada de las paradas conservadas y duración de sus detenciones. Se comprueba que no se invierta el orden de trenes en paradas preexistentes de igual servicio/sentido. No es una simulación de circulación ni certifica separación operacional de trenes.

Los 512 expresos se etiquetan como estimados (no como frecuencia de Tren Nos). Consultas, primer/último tren, planificador y PWA usan el mismo ajuste. Los 11.535 viajes restantes no se alteran. No se cambia el ZIP, otros datasets, colores de líneas, calendarios ni backend. Si el patrón oficial V173 se corrige, se deja intacto; ante un patrón inesperado o referencias inválidas, no se aplica una corrección parcial. Otras versiones no se modifican: revisar el próximo GTFS antes de extender la adaptación.

## Pruebas locales

- Fixture real pequeño extraído del GTFS V173, con ambos sentidos y colores. Además, comparación completa de 12.047 viajes de V173.
- Roja: 257 viajes, desplazamiento al terminal 0–7 s. Verde: 255 viajes, desplazamiento 20–34 s. Son resultados del modelo, no errores medidos contra un horario oficial ni garantías de puntualidad.
- Paradas correctas, tiempos positivos y crecientes, permisos de parada, datos no afectados idénticos, fallo sin modificación parcial y no aplicación a otras versiones.
- Chromium 390 y 1280: consultas diarias, filtro expreso, próximas llegadas, primeros/últimos trenes, itinerarios y exclusión domingo/Año Nuevo. En 390, descarga completa, cierre/reapertura sin red y mismos resultados.
- Pruebas unitarias existentes: aprobadas. Se corrigió el fixture de salidas diarias para desactivar explícitamente el filtro «desde la hora actual» cuando el comienzo del GTFS coincide con hoy; fallaba también en main sin el ajuste.
- Pendiente validación de horarios reales con Metro; no se publica una hora como oficial ni se fusiona sin autorización.

## Corrección del 27/12: conservar las horas publicadas

La comparación contra el GTFS V173 íntegro (main `22ceb8bd5712ce50e11b0fb1b1842f000b612815`) mostró que la ampliación anterior del intervalo desplazaba 5.104 registros de paradas existentes en 415 viajes expresos, correspondientes a 28 estaciones. Se elimina el desplazamiento acumulado.

Las horas de llegada y salida de **todas** las paradas que permanecen en el itinerario se conservan exactamente, incluidos los terminales. Para las nuevas paradas se mantienen los tiempos de detención de la referencia regular y se reparte proporcionalmente el tiempo de marcha disponible entre las dos anclas GTFS. Esta interpolación necesita un intervalo positivo; si no se puede calcular sin modificar las anclas, no se aplica una adaptación parcial.

| Cambio | Registros V173 |
|---|---:|
| Horas GTFS conservadas en los 512 viajes expresos | 10.497 |
| Nuevas detenciones estimadas en Pedrero (Roja) | 257 |
| Nuevas detenciones estimadas en Mirador (Verde) | 255 |
| Nuevas detenciones estimadas en Camino Agrícola (Verde) | 255 |
| Paradas retiradas de Mirador (Roja) y Pedrero (Verde) | 512 |
| Horas existentes desplazadas tras la corrección | 0 |

Solo las 767 nuevas detenciones reciben el marcador de estimación. Por ejemplo, los horarios de Ruta Roja que ya paraba en Camino Agrícola continúan siendo programados y no reciben el marcador. El aviso de cambio de paradas se muestra únicamente cuando se consulta una de las tres estaciones afectadas (incluido origen/destino en el planificador) y hay servicio expreso en la fecha. Se conserva la distinción visual de las rutas roja y verde, y el aviso de datos no confirmados para las horas nuevas.

La regresión automatizada compara cada registro retenido con su original, comprueba los nuevos colores y los marcadores por parada, y cubre la consulta de estaciones ajenas al cambio, calendarios y modo sin conexión. No se modifican los archivos GTFS originales ni se afirma que las horas interpoladas correspondan a circulación real.
