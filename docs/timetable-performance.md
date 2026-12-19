# Evaluación del índice ferroviario

Prueba local con Node v24.24.0 y el GTFS de `e479026292fb70b03b4ef56901905e4c0d2ac714`. Se usó el mismo archivo para la base y el candidato. Cuatro fechas (laboral, sábado, domingo y Navidad), con alternancia de orden y diez iteraciones de calentamiento. En veinte muestras por versión, cuatro índices fríos pasan de **289,33 a 62,74 ms** en la mediana (−78 %) y de **319,59 a 74,14 ms** en p90. No es una medición de carga de página, Lighthouse ni un resultado de dispositivos móviles.

Los índices completos fueron idénticos en las doce combinaciones de cuatro fechas y tres modos: sin filtro, con expresos y sin expresos. Se conserva el tratamiento de Metro y buses en Navidad y la carga independiente del reloj. No se cambian horarios ni fuentes de datos.

Repetir desde la raíz: `git show e479026292fb70b03b4ef56901905e4c0d2ac714:app.js > /tmp/horarios-baseline.js && node tools/benchmark-timetable.cjs /tmp/horarios-baseline.js`.

No se midió consumo de memoria ni se introdujo un Web Worker. Antes de introducir uno, se debe medir el costo de transferir datos y mantener GTFS y EFE sincronizados.
