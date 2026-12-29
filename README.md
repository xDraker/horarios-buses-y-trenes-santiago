<p align="center">
  <img src="https://raw.githubusercontent.com/xDraker/horarios-buses-y-trenes-santiago/b4437f93773d0f30faa62dfbb68405be9a84defb/icon-512.png" alt="Icono oficial de Horarios de Buses y Trenes en Santiago" width="180">
</p>

<h1 align="center">Horarios de Buses y Trenes en Santiago</h1>

<p align="center">
  Consulta llegadas en vivo de buses RED y horarios programados de Metro, Tren Nos, Rancagua y San Fernando.
</p>

<p align="center"><a href="https://horariosbustrenmetrostgo.runs-on.dev/"><strong>Abrir la web de horarios</strong></a></p>

<p align="center">
  <a href="https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/workflows/validate.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/xDraker/horarios-buses-y-trenes-santiago/validate.yml?branch=main&amp;style=flat-square&amp;label=CI"></a>
  <a href="https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/workflows/build-gtfs.yml"><img alt="Actualización GTFS" src="https://img.shields.io/github/actions/workflow/status/xDraker/horarios-buses-y-trenes-santiago/build-gtfs.yml?branch=main&amp;style=flat-square&amp;label=Actualizaci%C3%B3n%20GTFS"></a>
  <a href="gtfs-source.json"><img alt="Fin de vigencia del GTFS integrado" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FxDraker%2Fhorarios-buses-y-trenes-santiago%2Fmain%2Fgtfs-source.json&amp;query=%24.feedEnd&amp;label=GTFS%20hasta&amp;style=flat-square&amp;color=blue"></a>
  <a href="https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/workflows/efe-daily.yml"><img alt="EFE Daily" src="https://img.shields.io/github/actions/workflow/status/xDraker/horarios-buses-y-trenes-santiago/efe-daily.yml?branch=main&amp;style=flat-square&amp;label=EFE%20Daily"></a>
  <a href="https://github.com/xDraker/horarios-buses-y-trenes-santiago/blob/main/efe-trips.json"><img alt="Fecha de horarios EFE" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FxDraker%2Fhorarios-buses-y-trenes-santiago%2Fmain%2Fefe-trips.json&amp;query=%24.date&amp;label=EFE%20fecha&amp;style=flat-square&amp;color=blue"></a>
</p>

<p align="center">
  <a href="https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/workflows/update-official-po.yml"><img alt="Actualización PO ordinario" src="https://img.shields.io/github/actions/workflow/status/xDraker/horarios-buses-y-trenes-santiago/update-official-po.yml?branch=main&amp;style=flat-square&amp;label=PO%20ordinario"></a>
  <a href="po-official-source.json"><img alt="Fecha de descarga del PO ordinario" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FxDraker%2Fhorarios-buses-y-trenes-santiago%2Fmain%2Fpo-official-source.json&amp;query=%24.downloadedAt&amp;label=PO%20ordinario%20descarga&amp;style=flat-square&amp;color=blue"></a>
  <a href="https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/workflows/update-special-po.yml"><img alt="Actualización PO especial" src="https://img.shields.io/github/actions/workflow/status/xDraker/horarios-buses-y-trenes-santiago/update-special-po.yml?branch=main&amp;style=flat-square&amp;label=PO%20especial"></a>
  <a href="po-special-source.json"><img alt="Fecha de la última descarga de PO especial" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FxDraker%2Fhorarios-buses-y-trenes-santiago%2Fmain%2Fpo-special-source.json&amp;query=%24.badgeDate&amp;label=PO%20especial%20descarga&amp;style=flat-square&amp;color=blue"></a>
</p>

<p align="center">
  <a href="https://horariosbustrenmetrostgo.runs-on.dev/"><img alt="GitHub Pages" src="https://img.shields.io/badge/GitHub%20Pages-web-222222?logo=githubpages&amp;style=flat-square"></a>
  <a href="docs/mantenimiento.md"><img alt="Backend RED alojado en Render" src="https://img.shields.io/badge/Backend%20RED-Render-46E3B7?style=flat-square"></a>
  <a href="https://github.com/xDraker/horarios-buses-y-trenes-santiago"><img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-nativo-F7DF1E?logo=javascript&amp;logoColor=black&amp;style=flat-square"></a>
  <a href="https://github.com/xDraker/horarios-buses-y-trenes-santiago/tree/main/tools"><img alt="Python" src="https://img.shields.io/badge/Python-3-3776AB?logo=python&amp;logoColor=white&amp;style=flat-square"></a>
  <a href="LICENSE"><img alt="Licencia MIT" src="https://img.shields.io/badge/Licencia-MIT-green?style=flat-square"></a>
  <a href="https://github.com/xDraker/horarios-buses-y-trenes-santiago"><img alt="PWA" src="https://img.shields.io/badge/PWA-compatible-5A0FC8?logo=pwa&amp;style=flat-square"></a>
  <a href="docs/contador-visitas.md"><img alt="Estadísticas de la web con GoatCounter" src="https://img.shields.io/badge/Visitas-GoatCounter-475569?style=flat-square"></a>
</p>

---

## Qué hace el proyecto

Web independiente, instalable como PWA, para consultar transporte público de Santiago. El frontend se publica en GitHub Pages y el predictor de buses RED se consulta mediante un backend alojado en Render.

## Secciones

- **Próximas llegadas:** consulta buses RED por paradero, con predicciones en vivo y la opción de ver también los horarios programados (PO + GTFS). Si falla una actualización de RED, las predicciones anteriores se identifican como guardadas junto con la hora de la última respuesta. Ambas fuentes comparten fila cuando se confirma que corresponden al mismo recorrido, destino y sentido. Metro y trenes muestran salidas programadas, no posiciones en tiempo real.
- **Salidas programadas del día:** consulta Metro y trenes por estación, y buses RED por recorrido o paradero. La búsqueda por ubicación muestra paraderos cercanos si se concede permiso.
- **Planificador:** itinerarios de Metro y trenes por fecha y hora, con margen de transbordo configurable.
- **Primeras y últimas salidas:** trenes por estación, línea y sentido; buses por parada o recorrido.
- **Tablas Excel:** 15 hojas del libro de Metro y tabla RED-TS de referencia.

## Uso sin conexión

En la cabecera, pulsa **Descargar offline** con conexión, desde Safari o desde la PWA instalada, y espera el mensaje de descarga completa (aprox. 20 MB, según las fuentes vigentes). Guarda la aplicación, las tablas, GTFS ferroviario y RED, PO y EFE. Puedes consultar horarios programados y estimados, primeras/últimas salidas y el planificador sin red. Predicciones RED en vivo, estadísticas y enlaces externos requieren conexión. Comprueba las fechas guardadas, no confundas datos cacheados con información actual y utiliza **Actualizar offline** al renovarse los datos. El navegador puede liberar el almacenamiento; si hay una versión nueva de la aplicación, prepara nuevamente la descarga. [Guía y pruebas offline](docs/offline-download.md).

## Contador de visitas

El pie de la [web de horarios](https://horariosbustrenmetrostgo.runs-on.dev/) muestra **Visitas totales** y **Visitas hoy** cuando GoatCounter devuelve cifras para la portada. Son visitas agregadas, no personas únicas. El día del contador corresponde a UTC, independientemente de la zona horaria de las consultas de transporte. Si una cifra no está disponible, aparece «Sin datos»; un cero solo indica que GoatCounter devolvió un cero. Si ninguna cifra está disponible, el panel no aparece. GitHub y los previews no registran visitas. Consulta la [guía del contador](docs/contador-visitas.md) y el [aviso legal de la web](https://horariosbustrenmetrostgo.runs-on.dev/aviso-legal.html).

## Datos
- `data.json`: libro Excel Metro.
- `gtfs-data.json`: datos completos compactos para planificador y últimas salidas ferroviarias.
- `redts-data.json.gz.b64`: tabla RED-TS comprimida.
- `bus-data.json.gz`: índice GTFS de paraderos, recorridos, primeras/últimas salidas y patrones para estimar horarios por paradero.
- `po-data.json`: salidas programadas del Programa de Operación (Anexo N.º 8).
- [Automatización del PO ordinario y especial DTPM](docs/po-automatico.md): consolidación de Anexos 1 y 8 mediante RED-TS Updater GO y publicación de datos validados. Las insignias indican la descarga real del consolidado y la última descarga especial, no la vigencia de todos los servicios. El marcador especial se obtiene de los documentos publicados.
- `efe-trips.json`: itinerarios de EFE publicados para la fecha indicada en la insignia EFE.
- `tools/build_gtfs.py` y `tools/build_bus_data.py`: conversores de datos.
- `.github/workflows/build-gtfs.yml`: reconstruye ambos datasets desde el ZIP GTFS de DTPM y actualiza los archivos generados.

## Vigencia y criterios
Consulta la versión y fechas del feed integrado en [`gtfs-source.json`](gtfs-source.json). La insignia «GTFS hasta» indica la fecha final declarada: un workflow verde no certifica por sí solo la vigencia de los datos. Metro usa horarios por viaje; Tren Nos y los buses se publican mediante frecuencias con `exact_times=0`, por lo que esas salidas se presentan como estimaciones derivadas de los intervalos, no como horas exactas de paso. La web ofrece predicciones en vivo para buses RED; Metro y Trenes EFE no muestran posición, retraso ni operación en tiempo real. La disponibilidad y el origen de cada resultado se indican en la consulta.

La consulta de buses considera los calendarios y excepciones del GTFS. La búsqueda acepta el identificador de parada `stop_id` (por ejemplo PA1) o el código/nombre de servicio (por ejemplo 506).


## Calidad y mantenimiento

Para mantener, diagnosticar o recuperar el servicio, consulta el [manual de operación](docs/mantenimiento.md).
- **ESLint:** `npx eslint app.js service-worker.js` detecta identificadores no definidos.
- **Pruebas de lógica:** `node tests/app-logic.test.js` verifica fechas de Santiago, calendarios GTFS, servicios después de medianoche y rutas de estaciones.
- **Pruebas de navegador:** `node tests/browser-smoke.test.js` ejecuta recorridos de navegación, planificador, llegadas, primeros/últimos trenes y buses con Playwright.
- **Pruebas GTFS:** `python -m unittest discover -s tools -p "test_*.py"`.
- **Versiones de caché:** `python tools/bump_version.py` actualiza las referencias `?v=` y la caché del service worker en un solo paso.
- **Actualización GTFS:** el actualizador prioriza feeds cuya fecha de inicio ya llegó, usa la fecha de Santiago y conserva los últimos datos válidos si DTPM no publica un feed vigente. La web advierte cuando esos datos han vencido.

- **Actualización EFE:** intentos a las 00:30, 01:30, 02:30, 03:30, 04:00, 04:30, 05:00, 05:30, 06:00, 07:00, 08:00, 10:00, 12:00, 15:00, 18:00 y 21:00 (Santiago), sujetos a disponibilidad de GitHub Actions. Objetivo de publicación: 05:30, antes de la primera salida de las 05:45. A partir de las 05:30, si no existen datos vigentes, se abre una incidencia automática que se cierra al recuperar los horarios. Las ejecuciones automáticas omiten fechas ya publicadas; la ejecución manual fuerza una extracción. La insignia de fecha muestra el día del itinerario publicado, no el estado operativo en vivo.

## Desarrollo asistido por IA

<p align="center">
  <a href="https://ai-label.org/index_es.html"><img src="ai-label-assisted-es.svg" alt="Con asistencia de IA" width="180"></a>
</p>

Desarrollado por **xDraker** con asistencia de inteligencia artificial. Etiqueta original de AI Label (CC0).

## Licencia

El código propio de la aplicación, el backend y los scripts de actualización se distribuyen bajo la [licencia MIT](LICENSE), © 2026 xDraker.

La licencia MIT no concede derechos sobre datos, marcas, logotipos, imágenes, bibliotecas ni otros recursos de terceros. Los datos GTFS de DTPM, los horarios de EFE y las predicciones de RED, incluidos sus derivados, están sujetos a las condiciones y derechos de sus respectivos proveedores. Las dependencias conservan sus licencias originales. La etiqueta AI Label se distribuye bajo CC0. No se presume autorización de redistribución de recursos externos por su inclusión en este repositorio.

## Aviso legal

Proyecto independiente de carácter informativo, no afiliado a los operadores de transporte. Los horarios y predicciones pueden diferir de la operación real. Consulta los canales oficiales antes de viajar.

[Leer aviso legal y exención de responsabilidad](DISCLAIMER.md) · [Versión web](https://horariosbustrenmetrostgo.runs-on.dev/aviso-legal.html).
