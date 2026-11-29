# Últimos trenes, Metro y RED-TS

Sitio estático para GitHub Pages con consulta de últimas salidas GTFS y dos tablas Excel independientes.

## Secciones
- **Últimas salidas GTFS:** selector de estación y fecha; aplica `calendar.txt` y `calendar_dates.txt`.
- **Tablas Excel Metro:** mantiene el libro de Metro con sus 15 hojas, búsqueda y formato.
- **Tablas Excel RED-TS:** incorpora la hoja visible del archivo “Horarios RED-TS actualizado al 29-11-2026.xlsx”, con sus 1.984 filas, 7 columnas, estilos, anchos y búsqueda.

## Datos
- `data.json`: Excel Metro original.
- `gtfs-data.json.gz.b64`: resumen de últimas salidas del GTFS.
- `redts-data.json.gz.b64`: tabla RED-TS extraída del Excel actualizado al 29-11-2026 y comprimida para su carga en el navegador.

El libro RED-TS adjunto contiene además dos hojas ocultas (“Control actualización” y “Cambios”); se conserva ese estado y se muestra la hoja principal visible, igual que en Excel.

## Últimas salidas de buses
- **Últimas salidas buses:** búsqueda por código GTFS de parada (`stop_id`, por ejemplo PA1) o por servicio (por ejemplo 506), con selector de fecha y aplicación de `calendar.txt` y `calendar_dates.txt`.
- Datos preparados desde el GTFS del 14-11-2026: 416 servicios de bus, 12.181 paradas y 111.003 combinaciones de última salida por parada/servicio/calendario.
- `bus-data.json.gz`: resumen comprimido para la consulta de buses. Todas las entradas de `frequencies.txt` del feed tienen `exact_times=0`; por eso las últimas horas se presentan como estimaciones derivadas de frecuencias, no como pasos exactos.
