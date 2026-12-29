# Importación automática de PO DTPM

## Consolidado ordinario

`Actualizar PO oficial DTPM` localiza el enlace oficial **Consolidado PO vigente**, revisa ETag + SHA-256, y ejecuta el motor de RED-TS-Updater-GO en Linux sin interfaz. El motor está fijado al commit `c5faafb4ff01612da2293394b479135a40735774` de [RED-TS-Updater-GO](https://github.com/xDraker/RED-TS-Updater-GO/tree/c5faafb4ff01612da2293394b479135a40735774) (MIT). No se duplica la conversión de Anexo 4, recuperación de Código Usuario, exclusión de FS ni manejo de inyectados. Se generan dos Excel dentro de un ZIP: Anexos 1 consolidados y Anexos 8 (U2–U5 originales, restantes convertidos desde Anexo 4).

El ZIP se conserva como artefacto de Actions durante 14 días; no se suben Excel brutos al repositorio. Los conversores de Horarios usan ambos libros para actualizar `po-data.json`, `redts-data.json.gz.b64` y `bus-data.json.gz` contra el GTFS vigente, sin sustituir el GTFS ferroviario. Un marcador guarda el SHA-256, URL, unidades y motor utilizados. Se valida una vez la nómina independiente de las 15 unidades y la vigencia de cada una; cambios de nómina necesitan revisión explícita. El histórico previo se conserva con sus fechas reales. La generación ocurre en staging y no se llega al commit ante errores. El grupo de concurrencia `excel-publish` se comparte con los importadores manuales y la actualización GTFS de main; un push concurrente se rechaza sin forzar.

La ejecución manual tiene `dry_run=true` por defecto: produce ZIP y verifica todos los datos, sin publicar. `force=true` permite revalidar el mismo origen. La ejecución diaria programada publica únicamente los datasets validados si hay modificación. El flujo normal de Excel permanece disponible.

## Prueba de extremo a extremo antes de publicar

El CI `Probar actualización PO oficial` descarga el PO real, ejecuta el motor y el importador en un checkout aislado sin permisos de escritura, prepara un commit local con los datos y versiones de caché, repite la importación para verificar idempotencia y publica el ZIP, datasets, marcador y SHA-256 como artefacto. No realiza push ni modifica producción. Después de autorizar el merge, la primera ejecución manual con `dry_run=false` verificará el commit remoto y el despliegue publicado; no se considerará validada la publicación web por el artefacto solamente.

## Días especiales: alcance distinto

La fuente [Días Especiales Programados 2026](https://www.dtpm.cl/index.php/programas-de-operaciones/dias-especiales-programados-2026) no es el consolidado. Se comprobó el ZIP Navidad/Apoyo U8–U9 24–25/12/2026 y el Año Nuevo 01/01/2026 (histórico): los miembros de un mismo ZIP pueden repetirse por unidad y anexo con fechas diferentes, incluir archivos de paradas que también se llaman Anexo 4, y algunos Anexos 8 conservan fechas internas antiguas (por ejemplo U4 del 25/12/2026). También faltan Anexos 1 para determinadas unidades/días. A 29/12/2026 no se encontró el ZIP oficial específico de Año Nuevo 2027.

El siguiente PR debe separar por fecha efectiva, validar correspondencia entre índice, nombre y metadatos de cada Excel, conservar procedencia y discrepancias, distinguir Anexo 4 de tabla horaria de Anexo 4 de paradas, convertir solo los anexos aplicables para cada unidad y fecha. Los horarios especiales y primeras/últimas salidas se publicarán en un conjunto fechado independiente, sin extender la vigencia ordinaria, sin asumir que una unidad ausente suspende su servicio, y sin inventar horarios o códigos de paradero. Las fechas discordantes requieren resolución verificable; un boletín sin Excel solo justifica un aviso. No se activa esa publicación en este PR.
