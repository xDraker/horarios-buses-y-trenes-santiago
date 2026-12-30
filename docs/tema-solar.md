# Tema automático por posición solar

La preferencia inicial es **Automático**: claro desde el amanecer y oscuro desde la puesta de sol en Santiago. El botón compacto muestra el sol o la luna y la letra A cuando está en automático. Al abrirlo se puede seleccionar Automático, Claro u Oscuro. El modo automático también es la selección inicial al actualizar una instalación anterior: las preferencias anteriores no bloquean el modo solar. Una elección explícita de Claro u Oscuro realizada después de esta actualización prevalece y se conserva; volver a Automático restaura el cambio solar. No se eliminan otros datos almacenados. El aviso legal usa la misma preferencia.

El cálculo es local y no solicita ubicación, servicios ni permisos. Usa coordenadas de referencia de Santiago (-33,45°, -70,6667°), el día en `America/Santiago` y el horizonte aparente estándar (-0,833°). Las ecuaciones astronómicas se documentan en [NOAA Solar Calculation Details](https://gml.noaa.gov/grad/solcalc/calcdetails.html). Los eventos se comparan como instantes UTC; ni el huso del dispositivo ni la preferencia de color del sistema determinan el tema automático. La hora real observada puede variar por relieve, clima y otras condiciones.

El cambio se aplica antes de cargar CSS, al alcanzar un evento y al recuperar la visibilidad, el foco o una página guardada. Se comprueba el reloj al menos cada minuto si la página está visible y el modo es automático. La barra superior y los colores operacionales no cambian.

## Verificación

Contrastado con el servicio público [US Naval Observatory, Complete Sun and Moon Data for One Day](https://aa.usno.navy.mil/data/RS_OneDay), consultado el 30/12/2026. Los valores USNO están redondeados al minuto; la diferencia de las cinco fechas es inferior a un minuto.

| Fecha | Amanecer USNO | Puesta USNO | Amanecer calculado | Puesta calculada |
|---|---:|---:|---:|---:|
| 30/12/2026 | 06:35 | 20:55 | 06:34:56 | 20:55:27 |
| 21/06/2027 | 07:47 | 17:42 | 07:46:29 | 17:42:29 |
| 20/03/2027 | 07:46 | 19:54 | 07:45:46 | 19:53:55 |
| 23/09/2027 | 07:31 | 19:40 | 07:30:58 | 19:39:42 |
| 29/02/2028 | 07:31 | 20:19 | 07:30:35 | 20:18:55 |

Las referencias están congeladas en las pruebas, no se consulta USNO al usar la aplicación. `theme.js` pertenece a la descarga PWA completa; no depende de la red. Se verifican los límites, fechas estacionales, día bisiesto, medianoche local, zona horaria distinta, selección manual, menú de teclado, aviso legal, identidad de operadores y modo sin conexión.

### Contraste independiente con SHOA

El [Diagrama de Luz y Oscuridad del SHOA](https://www.shoa.cl/php/luzyobscuridad.php?idioma=es#ancla) permite elegir **Santiago** y una fecha. Se consultó el 30/12/2026 y se registraron las filas de orto y ocaso del Sol, no las de crepúsculo. El servicio expresa sus horarios para Santiago en UTC−4 fijo; durante el horario de verano se suma una hora para mostrarlos en hora local. La prueba convierte los minutos publicados a instantes UTC y verifica su presentación mediante la zona `America/Santiago`.

| Fecha | Orto / ocaso SHOA (UTC−4) | SHOA hora local | Cálculo local | Diferencia absoluta |
|---|---|---|---|---|
| 20/03/2026 | 06:46 / 18:53 | 07:46 / 19:53 | 07:45:57 / 19:53:35 | 3 / 36 s |
| 21/06/2026 | 07:46 / 17:42 | 07:46 / 17:42 | 07:46:31 / 17:42:32 | 32 / 32 s |
| 22/09/2026 | 06:32 / 18:39 | 07:32 / 19:39 | 07:32:01 / 19:39:10 | 1 / 11 s |
| 30/12/2026 | 05:35 / 19:55 | 06:35 / 20:55 | 06:34:56 / 20:55:26 | 4 / 27 s |

Las ocho diferencias no superan 36 segundos al redondearlas. Las cuatro referencias se incorporan a la prueba existente como datos fijos independientes, con tolerancia de un minuto; se conservan las cinco de USNO. **SHOA se utiliza solo como comprobación cruzada**, no como proveedor de datos en ejecución. No se añade ninguna consulta de red ni dependencia de SHOA al CI. Si su sitio cambia o deja de responder, el tema y las pruebas reproducibles siguen funcionando sin conexión.

Para contrastar una fecha nueva, seleccionar Santiago y la fecha, leer orto y ocaso en UTC−4 y comparar los instantes UTC con el cálculo. Si la discrepancia supera un minuto, revisar primero el huso, las coordenadas, el redondeo y el criterio de horizonte.
