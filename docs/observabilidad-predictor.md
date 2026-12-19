# PR 18: observar el predictor sin añadir un servicio

Propuesta posterior al lanzamiento. Este analizador no se ejecuta en Render ni en CI al crear el PR. No instala agentes, no envía datos y no consulta RED. Úsalo solo con exportaciones de registros que tengas autorización para revisar, en un equipo autorizado. No publiques ni adjuntes los registros originales.

## Contrato de entrada

JSON Lines con un registro final por respuesta. También se admite el prefijo simple `INFO:` de Uvicorn. El adaptador de origen debe entregar solo el evento `red_prediction_response`, `status` entero, `duration_ms` numérico (milisegundos) y, opcionalmente, `cache_status` (`hit`, `miss`, `shared` o `unknown`). El analizador ignora otros eventos y no publica campos adicionales. PR 04 emite el evento y sus campos obligatorios; su formato exacto en Render se verifica por separado; si el export incluye prefijos adicionales, normalizarlo antes, no alimentar texto crudo.

```sh
python tools/summarize_prediction_logs.py /ruta/autorizada/registros.jsonl
python -m unittest tools.test_summarize_prediction_logs -v
```

Salida: volumen de solicitudes, códigos HTTP, fracción 5xx, señales opcionales de uso de caché (PR 04 aún no las emite) y p50/p95/p99. Los percentiles usan el límite superior de intervalos fijos, no son estimaciones puntuales. `overflow: true` indica más de 10 s; un intervalo sin datos no prueba disponibilidad. Revisar también líneas inválidas y eventos ignorados. No incluye paraderos, servicios, IP, tokens ni trazas.

## Diagnóstico y seguimiento

- Comparar ventanas equivalentes por franja de Santiago, anotando rango, despliegue y tamaño de muestra. Si aumenta p95, separar por etapa con registros autorizados antes de atribuirlo a RED.
- Una respuesta 5xx mide fallos que llegaron al backend, no inactividad de Render. Disponibilidad externa se mide con un chequeo de `/health` de baja frecuencia; el análisis de capacidad debe hacerse inicialmente con un proveedor simulado, no aplicando carga a RED.
- Revisar primero si hay saturación (503), tiempos crecientes o muchos registros descartados. Evitar umbrales sin línea base representativa. Solo después evaluar una alerta, un panel local o retención mínima. Antes de habilitar cualquier cambio de producción, pedir autorización.
