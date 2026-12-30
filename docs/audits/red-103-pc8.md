# Servicio 103: destino RED/GTFS en PC8

La captura del 29/12/2026 (12:46 Santiago) muestra el 103 «San Joaquín» en RED, sin buses que se dirijan al paradero, y el 103 «San Luis De Macul» en PO/GTFS. El 117 ya se asocia correctamente. La regla anterior aplicaba esta equivalencia solamente a PC7.

La [ficha oficial RED](https://www.red.cl/jsonPO/servicio_103.json?v=20261229_1), consultada el 29/12, identifica ida San Joaquín, PC7 y PC8 consecutivos (posiciones 7 y 8), y terminal PD620 (Avenida Las Torres / Los Verduleros). El regreso indica Providencia y no incluye PC7/PC8. En el índice de bus V173.20261226, ambos paraderos comparten 29 patrones de ida con destino San Luis De Macul; los 29 tienen PD620 como último paradero según el máximo desplazamiento del patrón. La evidencia reducida contiene el SHA-256 de la ficha, secuencia RED y terminal GTFS comprobado.

La asociación se permite para el código exacto 103 si todos los patrones de ese paradero son de ida, San Luis De Macul y sirven el terminal verificado PD620; debe existir una sola fila de cada fuente, con sentido explícito Ida o RED 1. Si cambia sentido, destino, terminal, falta información o aparecen otras variantes/candidatas, se mantienen separadas. Se muestran ambas etiquetas (principal PO/GTFS, secundaria RED) y el estado RED original.

No se alteran horas ni importadores. Las horas exactas de la captura se ejercitan como fixture de agrupación; el navegador reproduce el cálculo con los datos cargados en la revisión (sus estimaciones pueden diferir de la captura por ventanas y datos). Una consulta posterior al backend agotó el tiempo, por lo que las predicciones de la prueba son las de la captura y no una afirmación de estado actual. Chromium: 320, 390 y 1280 px; una fila 103 con estado RED sin buses, una fila 117 con sus dos estimaciones, sin errores JavaScript. Las pruebas históricas de 245 filas / 205 pares ambiguos conservan las 227 asociaciones previas.

## Auditoría completa y refuerzo del terminal

El catálogo RED y el índice GTFS integrado V173 contienen exactamente los mismos paraderos por sentido:

| Sentido | RED | GTFS | Coinciden | Patrones GTFS | Terminal final |
|---|---:|---:|---:|---:|---|
| Ida (San Joaquín / San Luis De Macul) | 76 | 76 | 76 | 29 | PD620 (29/29; inicio PC151) |
| Regreso (Providencia / Providencia) | 73 | 73 | 73 | 29 | PC1 (29/29; inicio PD614) |

Son 149 paraderos distintos sin superposición de sentidos, ningún paradero con encabezados ambiguos, y ninguna parada exclusiva de una fuente en el conjunto global. En ida hay dos secuencias GTFS: 28 patrones de 71 paraderos y uno de 70, ambos subsecuencias de la ficha RED; sus similitudes ordenadas son 96,60% y 95,89%. La unión de los patrones alcanza los 76 paraderos. El regreso tiene una sola secuencia de 73 paraderos, idéntica a RED. Esto acredita destino y sentido, no identidad de horarios.

El nuevo verificador comprueba que PD620 tenga el desplazamiento máximo del patrón, no solo que pertenezca a su recorrido. Si aparece como parada intermedia, comparte el máximo con otra parada, faltan desplazamientos o hay un patrón incompatible, conserva separación. El cálculo del último desplazamiento se ejecuta una sola vez por instancia de feed usando una WeakMap y solo al encontrar el 103 de ida. Las pruebas verifican todos los paraderos de ambos sentidos contra datos reales V173, el caso negativo de terminal intermedio/empate y la regresión histórica.
