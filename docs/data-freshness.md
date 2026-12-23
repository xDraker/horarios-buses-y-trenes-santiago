# Vigencia de datos
Este monitor inspecciona archivos publicados de forma independiente a los workflows que los generan. Un CI verde no equivale a datos actuales. No consulta proveedores, modifica datos ni reemplaza archivos. El GTFS del DTPM se verifica contra el marcador y los intervalos ferroviario y RED publicados; el plazo de aviso es 14 días, incluyendo el último día vigente. EFE es independiente y su captura debe corresponder a la fecha de Santiago. El historial de archivos PO, Metro Excel y REDTS dispara revisión informativa tras 45 días sin cambio, no una declaración de vencimiento.

El trabajo programado resume cambios y abre como máximo una incidencia abierta con título fijo. En PR ejecuta pruebas y muestra el informe sin efectos externos: nunca escribe incidencias. Cierra la incidencia cuando se resuelva, con comprobación del marcador y las consultas de un recorrido RED, Metro y Tren Nos en fechas cubiertas; que EFE ofrezca una fecha no acredita cobertura GTFS. Las incidencias abiertas no se sobrescriben: el resumen más reciente queda en Actions.

Ejecutar sin cambios: `python tools/check_data_freshness.py`. Se necesita historial Git de esos archivos. No se cambian las protecciones existentes de importación; la detección no impide por sí sola que las fuentes se publiquen.

## Consultas cuando vence una fuente
Los cuatro selectores de fecha conservan el día elegido o la fecha actual de Santiago. No desplazan silenciosamente la consulta al último día del GTFS. Los paneles ferroviarios rechazan las fechas sin cobertura y, si existe EFE para ese día, distinguen su alcance de Metro y Tren Nos. Las primeras y últimas salidas de buses comprueban el intervalo de su propio archivo RED; seleccionar una fecha histórica cubierta sigue siendo posible. Las predicciones RED en vivo y la consulta PO no dependen de este cambio.

Las pruebas simulan la fecha posterior al fin de ambos feeds publicados: fechas anteriores a la carga, restauradas y por defecto; datos EFE disponibles o ausentes; salidas de Metro y RED; y predicción en vivo simulada con el aviso de estimaciones sin vigencia. La fecha EFE sintética es solo una prueba, no un horario oficial.
