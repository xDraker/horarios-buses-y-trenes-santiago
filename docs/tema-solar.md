# Tema automático por posición solar

La preferencia inicial es **Automático**: claro desde el amanecer y oscuro desde la puesta de sol en Santiago. El botón compacto muestra el sol o la luna y la letra A cuando está en automático. Al abrirlo se puede seleccionar Automático, Claro u Oscuro. La selección manual prevalece y se conserva; las preferencias `light` o `dark` de versiones anteriores siguen siendo manuales. El aviso legal usa la misma preferencia.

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
