# Alternativas de última salida (PR #100)

La búsqueda ordinaria y el cálculo original de la última salida por línea siguen usando sus mismas funciones y horarios. Si el itinerario más tardío necesita transbordos, se busca adicionalmente una conexión con menos transbordos, incluso si sale por la misma línea. No se exploran cuatro ventanas de salidas ni se amplía el espacio de estados de la búsqueda ordinaria.

La búsqueda adicional trabaja hacia atrás desde el destino, con una pasada por número de transbordos inferior al de la última salida original. Se basa en las salidas admitidas por el índice existente (calendario, permisos de subida y bajada, y EFE/GTFS); exige el margen mínimo solicitado, no vuelve a pasar por estaciones ya recorridas y conserva la mejor salida por estación y servicio. Se buscan cadenas de tramos de viajes reales con cambios de servicio; no pretende enumerar todas las rutas posibles ni optimizar por duración. La búsqueda original conserva las alternativas existentes y el comportamiento de conexiones dentro de una misma línea. Se eliminan itinerarios duplicados después de consolidar tramos consecutivos. Si se encuentra una alternativa posterior, se muestra como primera sin ocultar la opción original.

## Regresión reproducible
- Fixture `tests/fixtures/planner-alternatives-v171.json`: subconjunto de cinco viajes del GTFS publicado V171.20261114, commit y SHA-256 del archivo fuente registrados en el fixture. No se modifican los horarios de esos viajes.
- 21-12-2026, Parque Bustamante → Protectora de la Infancia, margen 2 minutos:
  - 22:44:03 → 23:34:08, dos transbordos vía Baquedano/Tobalaba (última salida original).
  - 22:35:12 → 23:10:08, un transbordo en Vicente Valdés.
- `node tests/planner-alternatives.test.js` prueba el ejemplo, calendario, permisos de subida, margen y estaciones repetidas.
- La prueba Chromium del formulario cubre 390 y 1280 px y comprueba la búsqueda normal. En CI usa el fixture histórico, sin consultar proveedores externos.
- Comparación local Node (tres mediciones por caso, índice precalentado, mismo GTFS publicado, 21-12-2026, margen 2): tiempos medianos en ms de main / candidato anterior / corrección: Parque Bustamante–Protectora 21/1000/49; Los Dominicos–San Pablo 3/125/2; Los Presidentes–Universidad de Chile 3/373/15; Nos–Plaza de Maipú 2/582/25; Plaza de Puente Alto–Plaza Quilicura 7/559/27. En los cinco casos la salida principal coincide con main y la consulta ordinaria de las 20:00 es idéntica. No son métricas de usuarios reales ni un límite universal de latencia.
