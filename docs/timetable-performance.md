# Evaluación del índice ferroviario

Prueba con Node v24.24.0, GTFS de la base `1d8e2a08e6e86bd121ff9a6032795142bc9a8e1c` y un mismo archivo de datos para ambos códigos. Se midieron cuatro fechas (laboral, sábado, domingo y Navidad), alternando el orden y excluyendo diez iteraciones de calentamiento. De veinte muestras: p50 **293,33 → 62,10 ms** y p90 **330,76 → 76,65 ms** por cuatro índices fríos. Es una medición local, no un resultado de Lighthouse, de móviles ni de campo.

La comparación profunda de los índices completos pasó en las ocho combinaciones de fechas y modos expreso. Se conserva el tratamiento especial de Metro en Navidad. La suite de lógica pasó con EFE integrado y las regresiones del planificador, primeras/últimas salidas, filtros y transbordos. No se modifica ningún horario ni fuente de datos.

Repetir desde la raíz: `git show 1d8e2a08e6e86bd121ff9a6032795142bc9a8e1c:app.js > /tmp/horarios-baseline.js && node tools/benchmark-timetable.cjs /tmp/horarios-baseline.js`.

No se introdujo un Web Worker. Primero se elimina trabajo repetido; antes de introducir un worker se debe medir el costo de transportar datos y mantener las versiones de GTFS y EFE consistentes entre contextos. No se midió memoria ni se probó en móviles.
