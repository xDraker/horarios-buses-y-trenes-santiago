# Últimos trenes Metro y TrenCentral

Sitio estático preparado para GitHub Pages. Conserva el visor de las 15 hojas del Excel original e incorpora una consulta de últimas salidas calculadas desde el GTFS.

## Funciones
- **Últimas salidas GTFS:** selección de estación y fecha; presenta cada línea que sirve a esa estación, aunque no tenga viajes en el día seleccionado.
- **Ausencia explícita de servicio:** muestra “Sin salidas programadas para esta fecha” por línea/dirección, en lugar de ocultar la línea.
- **Calendario GTFS:** aplica `calendar.txt` y las excepciones de `calendar_dates.txt`.
- **Excel original:** mantiene las 15 hojas, búsqueda y formato tabular.

## Publicar en GitHub Pages
1. Sube `index.html`, `styles.css`, `app.js`, `data.json` y `gtfs-data.json` a la raíz del repositorio.
2. En **Settings → Pages**, selecciona **Deploy from a branch**.
3. Selecciona la rama `main` y la carpeta `/ (root)`, y guarda.

## Fuente y vigencia
- `data.json`: valores exportados desde el Excel adjunto; se conservan las 15 hojas.
- `gtfs-data.json`: resumen de últimos horarios por estación/línea/dirección y `service_id`, calculado desde GTFS.
- Calendario incluido: 14 de noviembre al 31 de diciembre de 2026.

## Validación del caso San Pablo
- Domingo 29-11-2026: se muestran L1 y L5. L1 indica que no tiene salidas programadas; L5 presenta su última salida según GTFS.
- Lunes 30-11-2026: ambas líneas muestran horarios. En L1 hacia Los Dominicos, la última salida es **22:59:30**.

La página es estática y no requiere backend ni Python en el equipo donde se consulta.
