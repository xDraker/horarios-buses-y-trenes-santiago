# Últimos trenes Metro y Tren Nos

Aplicación estática para GitHub Pages con dos fuentes de horarios: GTFS DTPM y el Excel oficial de diciembre de 2024.

## Funcionalidades

- **Planificador:** consulta itinerarios por fecha y hora, usando viajes y horarios de paso del GTFS.
- **Últimos trenes:** muestra la última salida programada por estación, línea y dirección para la fecha seleccionada.
- **Tablas Excel:** conserva las 15 hojas originales del archivo Excel de diciembre de 2024, con búsqueda y formato tabular.

## Datos GTFS

El archivo \`gtfs-data.json\` se genera desde el feed GTFS de DTPM. La versión integrada es V171.20261114, con vigencia declarada del 14 de noviembre al 31 de diciembre de 2026. Incluye las líneas L1, L2, L3, L4, L4A, L5, L6 y el servicio Tren Nos (MTN). No se incorpora Tren Rancagua (MTR).

El flujo de GitHub Actions \`.github/workflows/build-gtfs.yml\` descarga el ZIP configurado y ejecuta \`tools/build_gtfs.py\` para reconstruir \`gtfs-data.json\`. Para actualizar el feed, cambia la URL del ZIP en ese workflow y ejecútalo nuevamente.

## Criterios y limitaciones

- Los servicios activos se determinan con \`calendar.txt\` y \`calendar_dates.txt\` para la fecha elegida.
- Metro utiliza horarios programados por viaje. Tren Nos utiliza ventanas de frecuencia (`frequencies.txt`) con `exact_times=0`; sus salidas se expanden según el intervalo publicado y se identifican como estimaciones, no como horarios exactos.
- Los horarios corresponden a viajes programados; no son datos de operación en tiempo real.
- El margen mínimo de transbordo es configurable. Es un umbral conservador aplicado por la aplicación, no una medición exacta del recorrido peatonal entre andenes.
- La pestaña Excel mantiene el contenido original de diciembre de 2024 y se presenta como referencia histórica complementaria.

## Publicación

1. En GitHub, abre **Settings → Pages**.
2. Selecciona **Deploy from a branch**.
3. Selecciona la rama que quieras publicar y la carpeta **/(root)**.
4. Guarda y espera la URL de Pages.
