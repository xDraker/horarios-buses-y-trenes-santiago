# Avisos de operación · Año Nuevo 2027

Los avisos se basan en tres comunicados públicos, consultados el 29/12/2026:

- [Municipalidad de Santiago, 28/12](https://www.munistgo.cl/ano-nuevo-2027-conoce-la-programacion-desvios-y-medidas-de-seguridad-para-la-celebracion-en-la-torre-entel/): L1 y L3 extendidas hasta la 01:00 del 01/01, combinación Universidad de Chile y cinco estaciones de ingreso.
- [RED, 23/12](https://www.red.cl/red-comunica/red-movilidad-implementa-plan-especial-para-fiestas-de-fin-de-ano/): aumento de la oferta del 31/12 desde las 12:30; 14 servicios reforzados hasta las 05:29 y siete hasta las 00:59 del 01/01.
- [RED, 29/12](https://www.red.cl/red-comunica/red-movilidad-refuerza-el-recorrido-116-para-la-fiesta-de-fin-de-ano-de-anyma-en-espacio-riesco/): refuerzo 116 identificado con X, de 07:00 a 08:00 del 01/01 desde Santa Clara/Los Jardines hacia el centro.

Se muestra un aviso amarillo contextual, después de los controles y antes de los resultados, con enlaces a las fuentes. En llegadas y tablas sin fecha se anticipa la operación especial; en consultas fechadas se limita al 31/12/2026 y 01/01/2027. No se muestra al seleccionar EFE o Tren Nos como medio en llegadas y salidas del día. Los intervalos se extinguen automáticamente a las 00:00 (aumento del 31), 01:00 (Metro y siete buses), 05:30 (14 buses) y 08:00 (116) en America/Santiago. Se comprueban al cambiar de vista/fecha, cada minuto y al volver a la app. No se repiten en futuros años.

Los avisos no alteran horarios de paso, frecuencias, código de servicio, estaciones, rutas, GTFS ni PO. Que un servicio reforzado no aparezca en los datos no significa que no circule. La operación efectiva debe comprobarse con los operadores. La lógica está en los recursos existentes de la PWA, de modo que funciona con los datos descargados sin conexión.

## Actualización DTPM · 31/12/2026

El [índice de PO especiales 2027](https://www.dtpm.cl/index.php/programas-de-operaciones/programas-de-operacion-especiales-2027) enlaza el ZIP de Anyma (01/01/2027; SHA-256 `9fce145a6b533d94d053bfd427be717ef0d3adbaa6052471564126b4551e3a08`). Contiene un Excel Anexo 2 de trazados y distancias (U10, 116x, TS 1016x, solo ida) y un PDF operativo que dispone cuatro salidas según ocupación entre 07:00 y 07:59, sin horas exactas. No contiene los Anexos 1/4/8 de horarios: el importador lo identifica como un plan de trazados, no altera ningún dato de horarios y no inventa salidas. El aviso contextual añade la fuente y la ventana operativa confirmada; conserva su vencimiento a las 08:00.
