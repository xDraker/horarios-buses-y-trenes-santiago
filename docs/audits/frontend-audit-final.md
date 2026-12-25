# Validación integral de las auditorías frontend

Fecha: 24/12/2026, Santiago de Chile. Base auditada: `cc7bcd8760c40b0a3d889164ea03d935867494b9`. Revisión publicada comprobada: `977650ac7b24c10269cecf3d8efe1d1a9aa60453` (PR #113). El candidato de esta etapa añade exclusivamente pruebas, CI y documentación/evidencia: no cambia aplicación, caché, datos, backend, configuración de Render ni decide el lanzamiento v1.0.0.

## 1. Resultado de las correcciones H01–H11

| Hallazgo | PR | Verificación |
|---|---:|---|
| H01 — búsqueda RED | [#107](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/107) | 211 parcial: 8; exacta: 6; variante 211c: 2; 21:15: 0; oráculo independiente del Excel. |
| H02/H04 — encabezados y semántica | [#108](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/108) | 15 hojas Metro, índices y asociaciones de tabla, encabezados y datos conservados; Los Héroes conserva sus sentidos. |
| H03 — últimos trenes | [#109](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/109) | Aviso nocturno sin garantizar embarque; fuentes y excepciones navideñas diferenciadas. |
| H08/H09 — contexto y vigencia | [#110](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/110) | PA1 cuando es RED; estación cuando es ferroviario. Predicciones guardadas diferenciadas de en vivo, fecha/fuente de RED precisa y 1.982 registros. |
| H05/H06 — contraste y legibilidad | [#111](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/111) | Cabecera 4,26→5,62:1; texto de planificación 4,02→6,06:1; método 3,97→5,69:1; tabla Metro móvil 10→13 px. Identidad y colores de rutas expresas conservados. |
| H07/H10 — navegación e iconos | [#112](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/112) | Cuatro categorías, ocho modos, SVG locales, respaldo sin app.js, teclado y control activo; 390 px, menú 241→60 px. |
| H11 — contador | [#113](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/113) | HTTP 404 parcial: «Sin datos»; cero real: 0; 14 escenarios simulados, sin contabilizar visitas de prueba. |

PR #106 de la primera auditoría eliminó la jerarquía redundante antes del orden H01–H11. Todos los PR de corrección anteriores fueron autorizados, fusionados y verificados en producción. [Seguimiento consolidado con referencias CI y evidencia por etapa](frontend-audit-consolidated.md).

### Correspondencia con producción

Se descargaron nuevamente 11 recursos de la web publicada y se compararon byte a byte con main. Todos respondieron HTTP 200 y coincidieron, incluyendo HTML, CSS, JS, manifest, service worker, contador, Excel Metro y RED, marcador GTFS, PO y EFE. [Hashes SHA-256](evidence/final/production-sha256.json). Los datos GTFS, bus, PO y Excel del commit auditado coinciden con los archivos actuales; EFE es una fuente que se actualizó entre revisiones y no se fuerza su identidad con un archivo anterior. No se verificó un tren o bus físico. El GTFS V171.20261114 aún declara fin 31/12/2026: conservar advertencia de cobertura y seguimiento independiente de renovación.

## 2. Impeccable: repetición con la misma versión

Se verificó el paquete npm oficial (4.13.20, repositorio pbakaus/impeccable, ejecutable impeccable). Los dos comandos solicitados se ejecutaron sobre la URL de producción:

```sh
npx --yes impeccable@4.13.20 detect https://horariosbustrenmetrostgo.runs-on.dev/
npx --yes impeccable@4.13.20 detect --viewport 390x844 https://horariosbustrenmetrostgo.runs-on.dev/
```

La primera ejecución directa encontró ERR_EMPTY_RESPONSE; se resolvió configurando el proxy y su certificado de confianza en un navegador temporal, sin desactivar la validación TLS. Se bloquearon las solicitudes de estadísticas y del predictor para no contaminar visitas ni datos de terceros. Ambas ejecuciones posteriores finalizaron con código 2 (análisis terminado con detecciones, no error de ejecución).

| Método | Escritorio 1280×800: principales / avisos | Móvil 390×844: principales / avisos |
|---|---:|---:|
| Informe original aportado, fecha 24/12 | 11 / 2 | 14 / 3 |
| Reproducción local de la base exacta | 11 / 2 | 13 / 3 |
| Reproducción local de producción | 2 / 1 | 2 / 3 |
| URL pública, repetición final | 2 / 1 | 2 / 3 |

Comparación original→URL pública: 9 detecciones menos en escritorio (81,8%) y 12 menos en móvil (85,7%). La comparación local con idéntico entorno y sin proveedores reproduce 11→2 y 13→2. La diferencia de una alerta móvil en la base es compatible con la ausencia del pie de GoatCounter en reproducción local: no se inventa ni se equipara el conteo. No son porcentajes de calidad, rendimiento ni accesibilidad. [Salida resumida verificable](evidence/final/impeccable-results.txt).

Las únicas detecciones principales restantes son `overused-font` (Arial) y `nested-cards`. La primera es una decisión explícita: fuente del sistema, disponible inmediatamente. La segunda describe contenedores que separan consulta, resultados, avisos y explicaciones de fuentes; se redujo la jerarquía sobrante sin eliminar esos límites. Se conservan por su función. Los avisos restantes son palabras aisladas al final de párrafos (escritorio: «Movilidad.»; móvil: «estación.», «variar.», «Movilidad.»). No son un recorte y varían con fuente y viewport; conservar el texto y no imponer saltos artificiales. El detector no reportó los antetítulos, texto diminuto, líneas largas ni bajo contraste de la portada en esta repetición. No certifica todos los estados renderizados.

## 3. Web AI Slop y No AI Slop

Revisión cualitativa nuevamente sobre HTML, CSS, JS, README/guías y capturas de ambas versiones. Se conserva un producto centrado en consultar viajes, no una portada promocional. No se observan gradientes decorativos, bento genérico, glassmorphism, tipografía descargada nueva ni nuevas dependencias de ejecución. Colores Metro/RED/EFE y rojo/verde expreso identifican servicios. Los pictogramas de las cuatro categorías son coherentes y llevan texto visible. No existe `transition: all`; las animaciones de carga tienen reglas de movimiento reducido. Hay cinco variables CSS distintas; la cascada aún contiene reglas históricas, por lo cual una consolidación global no se justifica sin otro alcance. Las tablas sostienen el significado de cada columna y muestran desplazamiento interno cuando se necesitan varias columnas. No se considera defecto el aislamiento visual de avisos operacionales.

No AI Slop: desaparecieron las repeticiones globales del nombre y la instrucción inicial contradictoria de RED; los títulos y acciones describen consultas concretas. README/guía del contador coinciden en UTC. La documentación de fuentes y la advertencia de proyecto independiente aportan información; no eliminarla para acortar la interfaz. Revisión residual, con evidencia en el código actual:

- A/H10: `app.js:392,405` aún imprime «itinerario(s) encontrado(s)», «transbordo(s)», «tramo(s)». Hallazgo editorial bajo; usar singular/plural natural en un PR específico si se autoriza.
- A/H11: `app.js:1441,1444` mantiene «Consultando RED…» y «Buscando próximas llegadas en [paradero]…». El segundo mensaje aporta el paradero pero ambos comunican carga. Riesgo bajo de redundancia; un lector de pantalla físico no fue comprobado. La recuperación de errores y predicciones guardadas sí se corrigió y se prueba.
- A/H06 y A/H07: se redujeron estilos/iconos repetidos en la navegación, pero quedan reglas históricas y símbolos fuera de ella (por ejemplo, intercambiar origen/destino). No son regresiones demostradas. A/H08: se mejoró la jerarquía y formato de las horas; no se afirma uniformidad total de todos los minutos/tamaños en todos los estados.

Estos puntos de la primera auditoría se mantienen registrados; no son nuevos fallos críticos de los once hallazgos consolidados ni se modifican en un PR de pruebas.

## 4. Capturas y matriz

Portada de la misma revisión inicial y actual, en el mismo navegador local y sin tráfico externo:

| | Antes | Después |
|---|---|---|
| Móvil 390×844 | [captura inicial](evidence/final/baseline-home-390.jpg) | [captura final](evidence/final/current-home-390.jpg) |
| Escritorio 1440×900 | [captura inicial](evidence/final/baseline-home-1440.jpg) | [captura final](evidence/final/current-home-1440.jpg) |

En el ensayo A/B de 390 px el borde inferior del CTA pasa de y=978 a y=570 (medido desde arriba). El informe inicial midió el borde superior en y=934; son coordenadas distintas. Menú 241→60 px. La captura final muestra el formulario completo y mantiene identificación del operador, búsqueda por código, geolocalización y actualización manual. [Metro filtrado](evidence/final/chromium-sheets-390.jpg) y [RED filtrado](evidence/final/chromium-redts-390.jpg) conservan encabezados y recuento.

La suite `tests/frontend-audit-regression.test.js` verifica Chromium, Firefox y WebKit en 320,375,390,430,600,601,768,1024 y 1440 CSS px (72 combinaciones por motor); 8 vistas visibles exclusivamente, estado activo accesible, ausencia de desbordamiento horizontal global, altura de controles ≥44 px, CTA visible en portada, resultados RED con oráculo de fuente y encabezados Metro asociados. Chromium verifica también el ciclo real del service worker, recarga sin conexión y consulta de tabla cacheada. Las pruebas bloquean peticiones a terceros; no contactan al predictor ni estadísticas reales.

- Chromium 158.0.8127.0: 72/72 combinaciones, sin excepciones JS; caché offline aprobada. [Resultados](evidence/final/browser-chromium.jsonl).
- Firefox 144.0.2: 72/72 combinaciones sin excepciones JS después de configurar caché de fuentes temporal. [Resultados](evidence/final/browser-firefox.jsonl).
- WebKit 26.0: 72/72 combinaciones sin excepciones JS. Se resolvieron las bibliotecas faltantes con paquetes Debian firmados extraídos en un directorio temporal, sin modificar el sistema ni la aplicación. [Resultados](evidence/final/browser-webkit.jsonl). La ejecución WPE en Linux no equivale a Safari ni a un iPhone real.
- Total de la nueva matriz: 216/216 combinaciones aprobadas; el CTA en 390 px queda en y=570, 572 y 578 respectivamente, dentro de 844 px de pantalla.
- 320 CSS px comprueba reflujo equivalente a 640 CSS px al 200%; no sustituye la ampliación de texto de iOS o zoom físico. No se certifica WCAG completa ni lectores de pantalla físicos.
- No existe tema oscuro implementado. A/H12: el HTML mantiene meta theme-color #c62828, manifest theme/background #142846 y lang es-CL frente a es en HTML. Esto no impide cargar la PWA ni evidencia por sí mismo un defecto en iPhone; verificar intencionalidad de color de arranque y barra del sistema en PWA instalada antes de modificarla. No añadir un tema ni tocar identidad en este PR.

## 5. Regresión funcional y rendimiento

Se repitieron las 35 suites JS preexistentes; las 35 pasaron. GTFS startup inicialmente no pudo arrancar por retiro del enlace al ejecutable local durante instalación de otros navegadores; se repitió con el ejecutable restaurado y pasó íntegramente. 37 pruebas Python (31 herramientas, 3 activos, 2 backend, 1 Excel), ESLint sobre los cuatro JS, pruebas de lógica y navegador: [registro](evidence/final/regression-status.txt). La nueva suite suma una suite a las 35 existentes. La matriz de navegadores se integra en Validate application code; el CI del PR se comprueba por SHA antes de autorizar una fusión. El workflow subirá capturas como artefactos durante 7 días; actionlint deberá ejecutarse en CI (el entorno local no disponía del Go requerido). No se altera la automatización de actualización de datos.

Se conservaron las validaciones de carga diferida GTFS/EFE, calendario navideño y cambio de año, expedición posterior a medianoche, Tren Nos, Rancagua/San Fernando, primeras/últimas, rutas roja/verde, alternativas y transbordos, consulta RED en vivo/programada/guardada (proveedor simulado), 60 segundos y foco, geolocalización emulada y paraderos cercanos, TS incluidos T469 y sufijos, 15 hojas de Metro, consulta RED 211 y variantes, anexos Excel PO/REDTS/Metro, PWA, contador y protección del backend. La suite de contraste comprueba mismas filas, etiquetas, colores y resultados de datos reales/fixtures con los escenarios de #111. No se anuncian horarios reales del vehículo, no se exige al proveedor que responda en una prueba simulada.

### A/H13: medición repetida de arranque

Chromium 158, localhost, tres cargas en contextos fríos por versión/ancho, sin throttling, terceros bloqueados, muestras tomadas a los 2,3 s después de DOMContentLoaded. Las mediciones incluyen bytes de transferencia de navegación y recursos; se mantienen las versiones de datos comparadas sin carga GTFS pesada de arranque. Medianas:

| Ancho | Bytes iniciales antes → después | DCL antes → después | LCP antes → después |
|---:|---:|---:|---:|
| 390 | 1.978.601 → 1.997.213 | 53,9 → 53,1 ms | 56 → 52 ms |
| 1440 | 1.978.601 → 1.997.213 | 57,9 → 56,7 ms | 72 → 44 ms |

[Doce muestras y recursos](evidence/final/startup-samples.jsonl). +18.612 B (+0,94%): se conserva PO de carga inicial; el GTFS ferroviario pesado no se descarga hasta que sea solicitado. Son mediciones de laboratorio sin limitación de red, no LCP de campo ni nueva calificación Lighthouse. Las diferencias temporales pequeñas no prueban rendimiento mejor en dispositivos reales. No se introduce optimización especulativa. Para medir nuevamente, abrir ambas revisiones con un servidor HTTP local, interceptar solicitudes fuera de su origen, medir `performance.getEntriesByType('navigation')`, `resource` y Largest Contentful Paint con PerformanceObserver, tres contextos nuevos en cada ancho y el mismo intervalo.

## 6. Dictamen y límites

Los once hallazgos B tienen corrección publicada y verificaciones de regresión; los hallazgos A comunes permanecen vinculados al consolidado. No perseguir cero detecciones automáticas: Arial y las superficies de consulta conservan una razón funcional. Los puntos pequeños de redacción/cascada y la intención del color de manifest quedan documentados. La auditoría visual no es una certificación de horario real, accesibilidad ni disponibilidad de terceros. Queda revisar una PWA instalada en iPhone/Android real, confirmar vigencia futura GTFS, y ejecutar la revisión de lanzamiento #71 por separado. No se etiqueta ni publica v1.0.0. El PR de validación requiere CI satisfactorio y autorización explícita de fusión.
