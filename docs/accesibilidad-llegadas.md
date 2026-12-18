# Accesibilidad de Próximas Llegadas

- En buses RED, sin horarios programados, la tabla usa dos columnas que ajustan su texto al ancho disponible.
- Con PO + GTFS se mantienen tres columnas diferenciadas por texto y color. Cuando no caben, se puede desplazar la tabla con el dedo o con el teclado; servicio y destino siguen visibles. El foco se mantiene al refrescar el mismo paradero.
- El selector de horarios programados sigue limitado a buses. Los paneles se pueden abrir con el teclado y el enlace «Ir al contenido principal» salta la cabecera.
- No cambia el origen, la asociación, la hora ni la frecuencia de actualización de las llegadas.

Prueba reproducible: levantar la aplicación con `python3 -m http.server 4173` y ejecutar `node tests/arrivals-accessibility-browser.test.js` con Playwright 1.57.0 y Chromium instalados. Se prueban cuatro anchos, el foco y contraste, y el paradero PC7 con datos PO/GTFS del repositorio y respuestas RED simuladas para 103 y 117. La simulación no certifica disponibilidad del proveedor. Usar `TEST_BROWSER=firefox` o `TEST_BROWSER=webkit` si están instalados.
