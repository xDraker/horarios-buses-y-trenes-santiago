# Evaluación del índice ferroviario
Con Node 24, GTFS V171.20261114 y la base 2279582, se compararon índices fríos de cuatro fechas (laboral, sábado, domingo y feriado), alternando orden y excluyendo 10 iteraciones de calentamiento. Resultados en una máquina de laboratorio: p50 1170,61 → 236,61 ms y p90 1840,87 → 438,91 ms por cuatro consultas. No son mediciones Lighthouse ni de usuarios. Ocho casos con ambos modos de expreso comparan las estructuras completas; la regresión existente comprueba además el índice con EFE. Los datos no se modifican.

Repetir desde la raíz: `git show 2279582:app.js > /tmp/horarios-baseline.js && node tools/benchmark-timetable.cjs /tmp/horarios-baseline.js`.

Un Web Worker podría mover el trabajo fuera del hilo principal, pero requeriría medir el traslado o duplicación de los datos y mantener una versión consistente de GTFS y EFE entre contextos. Se prefiere retirar el trabajo repetido sin añadir mensajes, copias ni requisitos de compatibilidad. Después del lanzamiento, repetir la medición en móvil con el conjunto de PR integrados antes de decidir si se justifica usar un worker. No se cuantificó el pico de memoria ni se probó un worker.
