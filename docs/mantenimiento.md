# Manual de mantenimiento

El proyecto es una referencia independiente, no un servicio oficial de los operadores. Revisa el [aviso legal](../DISCLAIMER.md) y confirma los horarios de un viaje con la fuente oficial.

## Arquitectura y entornos

- [Web principal](https://horariosbustrenmetrostgo.runs-on.dev/): GitHub Pages sirve los archivos de `main`; `CNAME` configura el dominio. HTML, CSS y JS nativos; la PWA usa `manifest.json` y `service-worker.js`.
- [Backend RED](https://red-transporte-backend.onrender.com/health): Render ejecuta FastAPI/Uvicorn desde `backend/red-predictor`; confirmar la rama y el commit activo antes de intervenir. `/health` confirma que responde el proceso, no que funcione el proveedor. El predictor para buses usa `/api/predictions/{stop}`. No aplicar cambios de configuración sin autorización.
- [Preview web](https://horarios-transporte-preview.onrender.com/): sitio estático independiente. Su rama y commit se verifican en Render. Que el frontend cargue ahí no certifica un PR del backend.

## Cómo interpretar las fuentes

| Dato | Fuente y artefactos | Qué significa |
| --- | --- | --- |
| Calendarios, paradas y rutas | [GTFS DTPM](https://www.dtpm.cl/index.php/gtfs-vigente): `gtfs-source.json`, `gtfs-data.json`, `bus-data.json.gz` | Horarios programados para viajes con horas explícitas. Las frecuencias de Tren Nos y buses (`exact_times=0`) son estimaciones, no pasos confirmados. |
| Rancagua y San Fernando | [EFE](https://www.efe.cl/): `efe-trips.json` | Itinerarios para la fecha indicada. GTFS puede respaldar Rancagua, no implica cobertura de San Fernando. |
| Buses RED programados | Programa de Operación (`po-data.json`) y GTFS | Salidas de terminal del PO; paso por paradero estimado según el recorrido. |
| Tablas de referencia | Metro (`data.json`) y REDTS (`redts-data.json.gz.b64`) | Datos de los Excel; verificar la versión y los cambios de hojas o filas. No son telemetría. |
| Predicciones de buses | [RED Movilidad](https://www.red.cl/) vía backend Render | Predicción en vivo por paradero, no garantía. Indicar si el dato es estimado o de respaldo. |

En todas las comprobaciones operacionales, usar `America/Santiago`. Un día de EFE puede habilitar una fecha en la interfaz ferroviaria sin que el GTFS cubra ese día. Verificar RED, Metro y Tren Nos por separado tras un cambio de feed.

## Actualización de datos

1. **GTFS:** [workflow](../.github/workflows/build-gtfs.yml) a las 12:00 UTC, también manual. El actualizador en `tools/update_gtfs.py` selecciona un feed aplicable. Tras ejecutarlo, comparar fechas, versión y SHA del ZIP en `gtfs-source.json`; comprobar los datasets ferroviario y de buses. Un run verde puede conservar el último feed válido.
2. **EFE:** [workflow](../.github/workflows/efe-daily.yml) con 16 intentos locales en `America/Santiago` y ajuste automático de hora de verano; verifica `date`, cobertura y ambos sentidos en la web. Una ejecución programada puede omitir un día que ya tiene snapshot. No disparar otra ejecución si hay una en curso. Un aviso oficial fechado prima sobre una comparación anterior.
3. **PO:** [workflow](../.github/workflows/update-po.yml); usa el Excel de operación y `tools/update_po.py`. Comprobar servicios, sentidos y tipos de día antes de reemplazar datos.
4. **Metro y REDTS:** [Metro](../.github/workflows/update-metro.yml) y [REDTS](../.github/workflows/update-redts.yml) usan `tools/update_excel.py`. Probar con una copia de la entrada y comparar hojas previstas, filas, encabezados y tiempos con el origen. Los flujos con `--remove-source` retiran el Excel de entrada del árbol tras importar; conservar el original por separado.
5. Para validar localmente, revisar [CI](../.github/workflows/validate.yml) y los tests `tests/app-logic.test.js`, `tests/browser-smoke.test.js` y `tools/test_*.py`. Usar una copia o fixtures y evitar tráfico externo intensivo. Los contratos de transporte (incluido Excel) y las pruebas unitarias del predictor RED se ejecutan en el CI general. El [probe RED](../.github/workflows/red-predictor-probe.yml) se ejecuta manualmente: contacta al proveedor; no repetirlo como prueba de carga.

## Descarga manual offline

El botón de la cabecera descarga un paquete completo solo por acción explícita. El service worker usa una lista cerrada de archivos del mismo origen y dos espacios alternos de caché; publica la confirmación solo al validar todos los archivos. Si falla una descarga o la fuente cambia durante ella, no reemplaza el paquete completo anterior. El acceso conectado permanece red primero para datos y páginas. Ver [guía y prueba reproducible](offline-download.md). Ante un cambio de versión se debe preparar un nuevo paquete; la caché anterior no se considera válida en el nuevo código.

## Privacidad y recuperación

- Para validar un cambio, no registrar credenciales, tokens, coordenadas, direcciones IP ni consultas individuales. Revisar la red del navegador si se cambia la geolocalización, analítica o terceros. Configurar analítica y documentar su comportamiento solo después de aprobarla; este manual no declara aprobado un contador ni una política nueva.
- En un incidente, distinguir fallo del frontend, de Render, de RED o de datos vencidos. Registrar commit activo, fecha de cada fuente y últimos runs; un `/health` correcto no descarta una predicción fallida y un build verde no garantiza datos nuevos.
- Si cambia el frontend, conservar una copia de la versión anterior y comprobar una sesión limpia y otra con la PWA instalada. No usar un cambio de versión de caché como sustituto de probar las escrituras y la actualización del service worker.
- Recuperar con un PR de reversión hacia la rama afectada; no reescribir ramas públicas. Solicitar aprobación antes del merge o un rollback manual de Render. Confirmar después HTTPS, servicio, datos vigentes y que se recuperó la funcionalidad afectada. Para volver a publicar datos, validar el insumo y confirmar que no se volvería a un calendario vencido.

### Publicación y concurrencia

La actualización GTFS de `main` comparte la cola `excel-publish` con los importadores Metro, RED-TS, PO manual y PO oficial. Así, dos procesos no reemplazan simultáneamente `bus-data.json.gz`; el checkout se hace sobre la rama actual después de adquirir la cola. Se conserva la actualización de GTFS en la rama de pruebas por separado. Los pushes no se fuerzan. EFE publica su propio dataset, mantiene la comprobación de vigencia y los 16 intentos locales ya documentados en el README. El PO oficial conserva su prueba de integración aislada y los Excel manuales siguen siendo un mecanismo de respaldo.

Los antiguos workflows `qa99-po`, `qa99-redts` y `qa99-metro` ya no existen en `main`. Sus ejecuciones históricas de Actions no son una automatización vigente. No se modifica el CI propio de `backend/red-predictor`, GitHub Pages ni Dependabot.
