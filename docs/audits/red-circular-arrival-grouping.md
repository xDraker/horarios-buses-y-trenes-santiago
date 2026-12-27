# Asociación de predicciones RED y horarios programados en circuitos

Base: `bc774925938febb5a1994c8dfab609eff3129497`. Casos observados por el usuario el 24-12-2026 a las 23:29 (hora de Santiago).

| Paradero | Servicio | RED | PO + GTFS | Sentido GTFS | Patrones en V171 / V173 |
|---|---|---|---|---|---|
| PG1780 | G09 | Santa Margarita | © Santa Margarita - Lo Blanco | Ida (0) | 26 / 26 |
| PG1202 | F03 | Metro Pza. Puente Alto | (M) Plaza Puente Alto | Retorno (1) | 24 / 24 |
| PG2063 | G39 | Santa Margarita | © Lo Espejo - Santa Mercedes | Ida (0) | 23 / 23 |
| PG1200 | G39 | Villa Cordillera | © Lo Espejo - Santa Mercedes | Ida (0) | 23 / 23 |

En ambos índices (V171.20261114 y V173.20261226), todos los patrones del servicio en cada paradero comparten el sentido y el destino indicado en la tabla, incluyendo días laborales, sábados y domingos. Los circuitos tienen un nombre completo en el GTFS (©), mientras RED puede informar un sector. No se consideran destinos equivalentes por simple parecido textual.

* Mantener PO + GTFS como etiqueta principal; mostrar la denominación RED cuando sea distinta, sin borrar la predicción ni los horarios.
* Una abreviatura explícita adicional, Pza. → Plaza, se aplica con la verificación existente de patrones del paradero. (M) sigue siendo Metro y (E) Estación.
* Para circuitos, asociar solo si hay una fila de cada fuente con el mismo código exacto y todos los patrones del servicio en el paradero acreditan el sentido y el destino GTFS; no unir sentidos explícitamente opuestos, variantes con distinto código, destinos múltiples ni casos sin prueba. Se conserva la excepción histórica del 103 en PC7 y las asociaciones existentes.
* No se modifica PO, GTFS, datos ni backend. Las estimaciones continúan separadas de las predicciones en tiempo real.

Las pruebas usan respuestas RED reproducibles tomadas de las etiquetas y estados de las capturas, no consultas al proveedor. La fecha histórica de las capturas se congela en CI. 

## Validación local

* Chromium 158, anchos 390 y 1280 px: 8/8 casos con la versión base (dos filas), 8/8 en candidato (una fila), mismos horarios exactos de las capturas y estado RED intacto.
* V173 en copia aislada, 26-12-2026 a mediodía: 8/8 casos agrupados con sus horarios del nuevo calendario.
* Regresiones existentes PC495/PC467: 4/4 casos en Chromium; prueba unitaria del 103/117 PC7, sentidos contradictorios, variantes, prefijos de estación y duplicados aprobada.
* Pruebas de ciclo de vida RED, lógica de la aplicación, inicio GTFS, higiene de fuentes, ESLint y sintaxis: aprobadas.
* Descarga offline de #116 revalidada en Chromium: 25 archivos, ocho modos, cero respuestas de red durante consultas offline. El cambio de versión de recursos permite recoger la corrección mediante la recarga normal.
* CI de GitHub y validación física iPhone, pendientes.
