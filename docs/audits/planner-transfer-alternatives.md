# Alternativas intermedias del planificador

Fecha: 2026-12-25 (America/Santiago). Base: `9a0ba4490cbaa49f36a994d7685807fe45e28507`.

## Reproducción

Consulta Inés de Suárez → Protectora de la Infancia, 25/12/2026 a las 14:53, margen de transbordo de 3 min. GTFS V171. El motor anterior ofrece un itinerario por línea inicial/final: L6 → L3 → L4. Eliminaba opciones diferentes por las líneas intermedias aunque fueran temporalmente válidas.

| Ruta | Salida | Transbordos (llegada → salida) | Llegada |
|---|---|---|---|
| L6 → L3 → L4 | 14:57:42 | Ñuñoa 15:00:10 → 15:06:53; Plaza Egaña 15:12:07 → 15:15:21 | 15:41:05 |
| L6 → L5 → L4 | 14:57:42 | Ñuble 15:04:25 → 15:09:43; Vicente Valdés 15:22:06 → 15:29:30 | 15:41:05 |
| L6 → L1 → L4 | 14:58:32 | Los Leones 15:01:52 → 15:05:09; Tobalaba 15:06:10 → 15:13:30 | 15:47:55 |

Se trata de horarios programados, no observaciones en vivo. La segunda ruta llega en el mismo viaje de L4 y respeta ambos márgenes. La tercera ofrece otra combinación con llegada posterior.

## Decisión

Conservar los itinerarios existentes y completar hasta tres con alternativas Metro sin repetir líneas ni estaciones, usando el índice vigente de viajes GTFS, recogida/descenso habilitados y el margen de usuario. La exploración adicional se limita a un máximo de tres transbordos, no más que la alternativa Metro más rápida ya encontrada, y llegada dentro de 15 minutos de ésta. No modifica búsqueda de última salida ni introduce tiempos hipotéticos para EFE. El límite es deliberado para no saturar el listado con desvíos poco útiles; no es un inventario exhaustivo de combinaciones. Los horarios sectoriales, filtros y fuentes permanecen iguales.

## Pruebas reproducibles

`tests/fixtures/planner-transfer-alternatives-v171.json.gz` contiene metadatos y viajes de Metro F/D/V que intersectan 14:30–17:00, extraídos del `gtfs-data.json` del commit base (SHA-256 `65ef64ae0e7d9cd62a80a1735107d0306b6699b4a87d8b9ad9223f23ea275272`). No se alteraron tiempos ni estaciones. Los tests prueban las rutas de ida/regreso, margen de 8 min, viaje sin cobertura, calendario y ausencia de trayectos repetidos. La validación de navegador replica la consulta en 390 y 1280 px y conserva las alternativas de última salida.

Comparación local de 14 consultas por feed (28 casos) con los archivos completos V171 y V173 (domingo 27/12/2026 para este último): se conservaron los itinerarios originales y se validó cada tramo adicional contra el viaje GTFS, márgenes y estaciones. En el caso reportado las mediciones locales de buscador (índice precargado) fueron ~50→42 ms V171 y ~67→62 ms V173 en una ejecución; no constituyen una garantía de rendimiento en dispositivos físicos. Ambos feeds ofrecieron los mismos tres itinerarios en esa consulta comparable. V173 no contiene servicio 25/12 y no se activa antes de su vigencia.
