# Destinos abreviados en llegadas RED

Con «Mostrar horarios programados (PO + GTFS)», la tabla conserva el destino programado como rótulo principal. El cotejo reconoce `(M)` como Metro, `(E)` como Estación, `Pque.` como Parque y `Hosp.` como Hospital; no elimina palabras ni usa semejanza aproximada.

Para una coincidencia nueva por abreviación se exige el mismo servicio, una relación uno a uno y que los patrones PO/GTFS disponibles de ese servicio en ese paradero confirmen un solo sentido y destino normalizado. Si hay varios sentidos, destinos alternativos, ausencia de datos o conflicto con un sentido explícito de RED, las filas quedan separadas. La numeración de RED no se equipara a la de GTFS. Se conservan los horarios, las predicciones, las equivalencias anteriores y las etiquetas originales cuando se desactivan los programados.

Casos de regresión observados el 18/12/2026: 501 en PC495 («Metro Pque. Bustamante» / «(M) Parque Bustamante») y 504 en PC467 («Hosp. Dipreca» / «Hospital Dipreca»). El índice V171.20261114 tenía 23 patrones concordantes para cada caso. La prueba en navegador simula la respuesta de RED y usa el índice y PO publicados en el repositorio.
