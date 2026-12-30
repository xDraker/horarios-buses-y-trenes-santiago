# Cuarta auditoría frontend: corrección de Avisos

Fecha: 30/12/2026, Santiago. Informe recibido sobre `8c43bb26affb7e9937cbac26d92993db52e0d2d8`; base inmediata `78ec46bc372e7d4a6cd0b4bb345c8f071008b630` (#152, tema solar). Se verificó la publicación de la base (seis recursos idénticos y CI main 52707766835 aprobado). Los resultados siguientes corresponden a la versión candidata local, no a producción.

## Hallazgos y solicitudes

| Caso | Base inmediata (Chromium 143) | Candidato |
|---|---|---|
| B01: foco del enlace oficial de aviso RED agrupado al perder conexión | `A · Ver aviso oficial` → `BODY` | El enlace equivalente conserva el foco y su posición visual al desconectar, reconectar y actualizar automáticamente. Si desaparece, foco en el grupo superviviente o en Operador. |
| B02: selector Estado a 320 px | 126 px de ancho interior frente a 135,95 px de texto, antes de margen y flecha | Se retira Estado por el alcance vigente de avisos. Operador conserva Todos, Metro, EFE y RED Movilidad sin recorte, con botón y selector de al menos 44 px. |
| Avisos finalizados | Filtro Finalizados y opción Todos permitían mostrarlos | No existen en el DOM los registros `resolved` ni `scheduled-ended`, en consulta fresca, caída de red o restauración de instantánea. Vencen también los períodos RED finitos válidos anteriores al día de Santiago. |
| Títulos metodológicos | Dos preguntas sin signos; «Importante» | «¿Cómo interpretar los datos?», «¿Cómo se calculan las conexiones?» y «¿Cómo se calculan las primeras y últimas salidas?». Se preservan los textos y el título descriptivo «Horarios programados GTFS / EFE». |

La conservación de la instantánea completa permite validar el esquema recibido sin cambiar el backend ni el registro del proveedor. Se conservan los avisos sin fecha de término, estados no confirmados, próximos, urgentes, orden de operadores, agrupación y fuentes. Los avisos de Año Nuevo mantienen sus límites temporales. No se modifica GTFS, PO, EFE, cálculo solar, horarios ni planificador.

## Pruebas locales

- `notices-browser.test.js`: 320, 360, 375, 390, 412, 430, 640, 768 y 1440 px; claro/oscuro, nombres completos, control de foco, apertura independiente, renovación automática 120 s, actualización manual, desconexión, reconexión, arranque con caché, desaparición del aviso y del grupo, fecha Santiago desde Honolulu. En cada ancho se comprueba ausencia de errores del navegador. Capturas locales revisadas a 320 claro y 390 oscuro.
- `frontend-audit-regression.test.js`: 12 anchos × 9 modos, títulos y contenido desplegable, navegación y tabla RED en caché real.
- `newyear-notices-browser.test.js`: 320/390/1280, fuentes, operador, fecha, cambio de hora y expiración sin conexión.
- `solar-theme-browser.test.js`: fronteras solares, preferencias manuales y aviso legal.
- `offline-download-browser.test.js`: 29 recursos (22.977.006 bytes), ocho modos, descarga inicial y actualización fallidas no destruyen el último paquete válido. ESLint, sintaxis JS y `git diff --check` aprobados.

Estas ejecuciones se hicieron con Chromium 143.0.7499.0; CI 52709817783 aprobó las regresiones históricas, Chromium y Firefox. WebKit reprodujo un desplazamiento de 18 px al cambiar de altura el mensaje de estado sobre la lista (foco conservado). Se corrige compensando el cambio del mensaje antes de renderizar: WebKit 26 local aprobó los nueve anchos sin alterar la aserción de posición visual (tolerancia 2 px). CI repite las regresiones en Chromium, Firefox y WebKit. La anchura de 640/320 representa el espacio CSS disponible al ampliar una ventana de 1280 al 200/400%; no se certifica el zoom nativo, NVDA, VoiceOver, TalkBack ni horarios efectivamente operados.

## Impeccable

Paquete oficial `impeccable@4.13.22` (repositorio `pbakaus/impeccable` y ejecutable `cli/bin/cli.js`). Se sirvieron base y candidato localmente con el mismo Chromium 143 y se ejecutó `detect --viewport 1280x800` y `detect --viewport 390x844`. Las cuatro ejecuciones finalizaron con código 2 (análisis con detecciones).

| Resolución | Base | Candidato |
|---|---:|---:|
| 1280 × 800 | 3 + 0 avisos | 3 + 0 avisos |
| 390 × 844 | 3 + 0 avisos | 3 + 0 avisos |

Persisten `side-tab`, `nested-cards` y `overused-font`; no se cambian el borde funcional de los avisos, los contenedores semánticos ni Arial para perseguir cero detecciones. La revisión Web AI Slop y No AI Slop se concentra en la lectura completa de controles y la redacción interrogativa; no introduce estilos, tarjetas, fuentes o iconos nuevos. Los dos problemas de interacción requieren pruebas del DOM y no son detectados por el escaneo de portada.

El PR #71 sigue como borrador; el lanzamiento v1.0.0 depende de la cobertura del PO ordinario de enero y de la aprobación explícita del propietario.
