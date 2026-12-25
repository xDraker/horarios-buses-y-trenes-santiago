# Preparar horarios para consultar sin conexión

En Safari o en la PWA instalada, pulsa **Descargar offline** junto a Recargar. Utiliza una conexión disponible y deja abierta la aplicación hasta ver la confirmación. La descarga es voluntaria; no se precargan todos los datos al abrir la portada. El botón pasa a «Actualizar offline» cuando existe un paquete completo.

![Descarga completa desde la cabecera, 390 px](audits/evidence/offline/complete-390.png)

El paquete ocupa unos 20 MB (25 archivos en la revisión probada), según el tamaño de las fuentes. La interfaz muestra el número de archivos descargados, tamaño, versión/intervalo GTFS y fecha EFE. Los datos conservan la vigencia de origen; no se convierten en información real del vehículo. Repite la descarga tras cambiar el GTFS/PO o actualizar la aplicación. Si el navegador libera parte de la caché, deja de indicar una descarga completa; si vencen los datos, se indica la fecha y la advertencia.

**Sin conexión:** consultas ferroviarias y de bus programadas/estimadas, planificador, primeras/últimas, PO, tablas Metro y RED, EFE del día descargado y aviso legal. Las predicciones RED en vivo, contador y enlaces externos requieren conexión. La aplicación no obtiene posiciones ferroviarias reales. Guardar la PWA en el iPhone y descargar dentro de la propia PWA permite comprobar su almacenamiento específico; Safari y una PWA instalada no necesariamente comparten la caché. No se garantiza persistencia ilimitada del almacenamiento del dispositivo.

## Diseño de caché

- Lista explícita de 25 recursos del mismo origen, incluyendo raíz, aviso legal, assets con versión, iconos, marcador GTFS, GTFS ferroviario, bus gzip, PO, EFE y tablas. Se guardan también los archivos auxiliares distribuidos de GTFS/REDTS. No se solicitan proveedores ni estadísticas para preparar el paquete.
- El service worker conserva el funcionamiento existente: red primero para datos y páginas, caché primero para assets versionados. Si la red falla, se usa la instantánea completa antes de la caché de uso parcial. Los 404/403 no se ocultan con una copia.
- Dos cachés alternas de la misma versión; la referencia al paquete se guarda después de validar los 25 archivos. Un HTTP fallido, archivo inválido, fallo de almacenamiento o cambio del marcador GTFS/HTML durante la descarga no activa el paquete parcial. El anterior se conserva hasta confirmar el nuevo si el dispositivo mantiene sus datos. Se comprueba coincidencia del marcador y cobertura ferroviaria/RED, incluida descompresión gzip y metadata de buses sin materializar todos los datos descomprimidos en memoria.
- Versión de la aplicación y del worker deben coincidir. Si hay un worker anterior esperando activarse, se solicita cerrar y volver a abrir las pestañas. La activación elimina cachés de versiones anteriores, así que el usuario debe descargar nuevamente después de un cambio de versión. No se mezcla la nueva aplicación con una caché de recursos de otra versión.

## Pruebas

Ejecutar `node tests/offline-download-browser.test.js` desde el checkout con Playwright. `TEST_ENGINE=chromium|firefox|webkit` selecciona motor. La suite crea su servidor local, parte desde un perfil nuevo, comprueba que no se precargan GTFS completo/RED/Excel y solicita los datos desde el botón. Comprueba los ocho modos, navegación, TS T469, encabezados Metro, tabla RED 211, EFE, aviso legal, y que la vigencia se respeta. Prueba fallo inicial, actualización fallida, cambio concurrente de marcador y pérdida parcial de almacenamiento. También prueba que los controles de cabecera caben entre 320 y 1440 CSS px, incluso con el botón de instalación visible.

En Chromium se corta la red del contexto y se exige cero solicitudes al servidor. En Firefox, la emulación de red aún permite intentos del service worker; el servidor rechaza todas las respuestas y se verifica que las consultas usan caché. En WebKit de Linux se usa origen indisponible (503) porque el modo offline del protocolo WPE aborta la navegación antes del worker; esto comprueba recuperación real de caché ante indisponibilidad, no equivale a una instalación en iPhone ni modo avión físico. Se exige cero respuestas satisfactorias de origen en los tres. Las pruebas no generan visitas en GoatCounter ni consultan RED.

La prueba se ejecuta en CI con las fuentes vigentes, no solo con los datos históricos congelados de otros escenarios. Debe seguir aprobada al actualizar GTFS a V173. La aceptación física en iOS permanece pendiente.

**Resultado local (24/12/2026):** Chromium 158, Firefox 144 y WebKit 26 completaron el paquete de 25 archivos (20.777.103 bytes con V171) y las consultas sin respuestas de origen. La misma suite Chromium en una copia de V173 (20.777.019 bytes) también pasó, sin publicar el feed anticipadamente. Se mantuvieron las regresiones existentes y las pruebas de accesibilidad. [Registro resumido](audits/evidence/offline/test-results.txt).
