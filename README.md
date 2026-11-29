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
