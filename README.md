<p align="center">
  <img src="https://raw.githubusercontent.com/xDraker/horarios-buses-y-trenes-santiago/main/icon-512.png?v=20261203" alt="Icono oficial de Horarios de Buses y Trenes en Santiago" width="180">
</p>

<h1 align="center">Horarios de Buses y Trenes en Santiago</h1>

<p align="center">
  Consulta horarios de buses RED, Metro de Santiago y Tren Nos.
</p>

---

# Últimos buses y trenes de Santiago

Aplicación estática para GitHub Pages que reúne el planificador ferroviario, últimas salidas de Metro/Tren Nos y buses RED Movilidad, además de los libros Excel de referencia.

## Secciones
- **Planificador:** itinerarios de Metro y Tren Nos por fecha y hora, con reglas de abordaje/bajada y margen de transbordo configurable.
- **Últimos trenes:** última salida por estación, línea y sentido.
- **Últimas salidas buses:** búsqueda por código GTFS de parada o por servicio, con calendario por fecha.
- **Tablas Excel Metro:** mantiene las 15 hojas del libro original.
- **Tablas Excel RED-TS:** hoja visible con 1.984 filas y 7 columnas, actualizada al 29-11-2026.

## Datos
- `data.json`: libro Excel Metro.
- `gtfs-data.json`: datos completos compactos para planificador y últimas salidas ferroviarias.
- `redts-data.json.gz.b64`: tabla RED-TS comprimida.
- `bus-data.json.gz`: resumen de paradas, servicios y últimas salidas de buses generado desde el GTFS.
- `tools/build_gtfs.py` y `tools/build_bus_data.py`: conversores de datos.
- `.github/workflows/build-gtfs.yml`: reconstruye ambos datasets desde el ZIP GTFS de DTPM y actualiza los archivos generados.

## Vigencia y criterios
El feed GTFS integrado es V171.20261114, con vigencia declarada del 14 de noviembre al 31 de diciembre de 2026. Metro usa horarios por viaje; Tren Nos y los buses se publican mediante frecuencias con `exact_times=0`, por lo que esas salidas se presentan como estimaciones derivadas de los intervalos, no como horas exactas de paso. La aplicación no muestra operación en tiempo real.

La consulta de buses considera los calendarios y excepciones del GTFS. La búsqueda acepta el identificador de parada `stop_id` (por ejemplo PA1) o el código/nombre de servicio (por ejemplo 506).
