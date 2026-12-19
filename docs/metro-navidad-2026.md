# Verificación Metro: 25 de diciembre de 2026

El GTFS DTPM V171.20261114 retira el servicio L y añade F y D el 25 de
diciembre. No retira la variante V, por lo que aparecía una salida regular
de Los Dominicos a las 05:25 en primeras salidas y el planificador.

En Metro, la corrección acotada al 25/12 omite V cuando el feed declara ese
reemplazo festivo, salvo que V esté añadido explícitamente para ese día.
Los resultados de Metro del 25/12 no muestran embarques anteriores a las
07:30, apertura general de festivos según
[Red Movilidad](https://www.red.cl/mapas-y-horarios/metro/).
Esa referencia no es un aviso oficial específico de Navidad, ni prueba de
una primera salida exacta; la interfaz lo advierte. No se cambian los
datos, buses, Tren Nos ni las fuentes de EFE.

La prueba de navegador usa por defecto un subconjunto reproducible de
viajes, estaciones y paradas del GTFS publicado, conservando su calendario
y excepciones. En Render se compara además todo el feed original con el
candidato usando las mismas consultas para el 18, 24, 25 y 27 de diciembre.
La prueba no contacta a proveedores en tiempo real.
