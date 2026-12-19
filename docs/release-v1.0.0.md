# Candidato v1.0.0: auditoría y control de salida

**Estado: no publicar.** Auditoría del 19 de diciembre de 2026, hora de Santiago. El commit auditado no es el candidato definitivo. Este PR es de documentación: no autoriza merge, cambios en Render, etiqueta, GitHub Release ni anuncio.

## Segundo corte: pruebas finales, 19 de diciembre de 2026 (Santiago)

**No publicar.** Frontend verificado en la web principal con `app.js?v=20261219-po-ts-short`, correspondiente a `2e03870`. Los resultados de este corte sustituyen los estados de backend, Firefox y Lighthouse del primer corte, sin certificar los puntos pendientes.

| Prueba | Resultado |
| --- | --- |
| Backend Render y RED real | [PR #96](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/96) fusionado en la rama de Render; despliegue automático activo en `947e38b3004b3b957977bb8158db0210bc2a18dd`. `/health` respondió `ok`; el [CI del backend](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50529995275) pasó 13 pruebas con RED simulado y auditoría de dependencias sin vulnerabilidades conocidas. Una consulta manual en producción a PC495 mostró predicciones en vivo de 501 y 518 junto a sus horarios programados. 504 conservó los programados sin buses en vivo. Se limpió la consulta para detener el refresco; no acredita todos los paraderos ni disponibilidad continua. |
| Firefox ESR 140.0 | Web principal: panel inicial, `T469` y `G09` devuelven la misma tabla, y el aviso legal abre correctamente. Anchos reales de ventana headless: 450 y 1280 px; sin desbordamiento horizontal global en estos casos. Firefox no aceptó un ancho de ventana de 390 px en este entorno. |
| Actualización y modo sin conexión | Chromium 131, perfil persistente, servidor local: HTML y JS exactos del frontend anterior `2c3252e` → `2e03870`, con service worker idéntico entre ambos. Se verificó la carga del script nuevo con conexión, su copia exacta en caché y que Inicio actualizado y Aviso legal seguían siendo páginas distintas sin red. No equivale a comprobar icono de pantalla de inicio ni actualización de una PWA instalada en iOS. |
| Lighthouse móvil sobre producción | Lighthouse 12.6.0 / Chromium 131, tres navegaciones con caché fría, con GoatCounter excluido para no sumar visitas al contador. Performance **89/88/86** (mediana **88**, meta **90**); LCP **2,32/2,19/2,19 s** (mediana **2,19 s**, meta **≤2,5 s**); CLS 0 en las tres; TBT mediano 374 ms. Accesibilidad 96, buenas prácticas 96 y SEO 100 en las tres. Se repitieron los avisos de contraste y nombre accesible del enlace de marca. No se midió INP de usuarios reales; TBT no lo sustituye. |
| Enero y validación física | El marcador de `main` conserva GTFS `V171.20261114` hasta 2026-12-31 y el índice de DTPM consultado sigue mostrando el del 14/11. Sin GTFS sucesor ni PO de enero verificados. Safari en un iPhone y actualización de la PWA desde el icono instalado siguen pendientes. |

Recomendación: resolver el rendimiento inicial y los avisos de accesibilidad en un cambio acotado, repetir la misma batería y validar la transición a enero. En iPhone, abrir la web en Safari y también desde una instalación de la pantalla de inicio, comprobar que `T469` muestra G09 tras cerrar y reabrir, y verificar el aviso legal previamente visitado sin conexión. Todavía no se designa candidato ni se crea etiqueta o GitHub Release.

## Primer corte: línea base histórica

### Identidad exacta de este corte

- **Frontend:** `2e03870da055d25e3896a2a7ce95c3a0fe04b784`. [Validación de main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50528135359) y [Pages](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50528134038) aprobados. La [web principal](https://horariosbustrenmetrostgo.runs-on.dev/) respondió HTTPS 200; HTML y JS versionado coinciden byte a byte con este commit.
- **Backend:** Render ejecuta `backend/red-predictor` en `e0f846ef4fbae1c56d0e268d4f7e48ac01762b81`. El código, las dependencias y las pruebas no son los mismos que en main. No cambiar la rama de Render a main como atajo: se perderían controles propios de la rama desplegada.
- **Datos:** GTFS `V171.20261114`; [marcador exacto](https://github.com/xDraker/horarios-buses-y-trenes-santiago/blob/2e03870da055d25e3896a2a7ce95c3a0fe04b784/gtfs-source.json). EFE, PO, Excel de Metro y REDTS son fuentes independientes.

## Requisitos de salida

1. **Vigencia.** El [índice oficial de DTPM](https://www.dtpm.cl/index.php/gtfs-vigente?width=wide), comprobado por HTTPS, sigue enlazando [el archivo del 14 de noviembre](https://www.dtpm.cl/descargas/gtfs/GTFS_20261114_v2.zip). El dataset de buses y el ferroviario vencen el **31 de diciembre**. No se ha verificado un sucesor. Validar que el nuevo ZIP, una vez publicado, realmente cubra enero y que el sitio muestre datos del nuevo feed en RED, Metro y Nos, de forma independiente. 146 de 436 registros del PO declaran término el mismo día; verificar el PO de enero por separado.
2. **Backend desplegado.** La evidencia de dependencias de main no cubre el entorno que sirve Render. La comprobación de salud no quedó acreditada en este corte. Los nueve tests de la rama desplegada pasaron localmente con el proveedor simulado, sin acceso por red y con un entorno de laboratorio distinto del de Render; no certifican producción. Siguiente paso: actualizar y auditar las dependencias resueltas de la rama desplegada en un PR separado, preservando los controles de concurrencia, caché, CORS y recuperación. Cualquier despliegue necesita aprobación.
3. **Firmar el candidato definitivo.** Cuando cambie código, datos o servicios, registrar el nuevo SHA de cada componente y repetir las pruebas afectadas. No preparar ni mover una etiqueta sin autorización explícita. La comprobación no equivale a lanzar públicamente.

## Matriz de aceptación

| Área | Evidencia de este corte | Estado |
| --- | --- | --- |
| Aplicación y dominio | HTTPS y coincidencia exacta de artefactos; CI de aplicación y Pages aprobados. | Verificado para este SHA |
| Horarios y PWA | Chromium a 390/1280 px: TS T469 y G09 muestran la misma tabla; Los Héroes y el bus 506 aplican la lógica referencial de Navidad. Inicio y aviso legal conservan páginas distintas al recargar sin conexión con caché preparada. Pasaron lógica y contratos. No es confirmación oficial del 25/12 ni una prueba desde una PWA instalada anterior. | Verificación parcial |
| Contador y privacidad | Confirmado visible por el usuario en web y PWA tras #92. Pruebas automatizadas de privacidad, preview y degradación; no se generaron visitas nuevas en esta auditoría. Un replay del dominio con respuestas simuladas mostró total y día UTC; una contabilización y dos lecturas interceptadas, ninguna solicitud real. | Verificación parcial |
| Seguridad y backend | La [auditoría de dependencias](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50455714917) con las mismas versiones directas de main fue verde, pero no cubre el build de Render. No hubo verificación nueva de secretos publicados ni del inventario completo de avisos del backend. | Bloqueado |
| Datos y automatizaciones | EFE: [ejecución](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50529303461) verde y artefacto con 50 viajes reconstruidos para el 19/12, no para fechas posteriores. Última publicación del Excel de Metro 10/12 (15 hojas); PO y REDTS Excel 09/12; auxiliar REDTS fechado 29/11. Fechas de publicación no certifican vigencia. | Bloqueado para enero |
| Compatibilidad, accesibilidad y consola | Chromium 390/1280 px sin errores JavaScript ni desbordamiento general en los recorridos comprobados. Firefox y WebKit no estaban instalados; Safari nativo y dispositivos físicos no probados. Lighthouse señaló dos contrastes de texto por debajo de 4,5:1 y un nombre accesible que no coincide con el texto visible en el enlace de marca. | Verificación parcial |
| Rendimiento | Lighthouse 12.6.0, Chromium 131, navegación móvil simulada contra servidor local, tres ejecuciones sin solicitudes externas. Medianas: rendimiento 91 (83/93/91), accesibilidad 96, buenas prácticas 96, SEO 100, LCP 2,554 s (2,553–2,555), CLS 0 y TBT 298 ms. El LCP excedió 2,5 s en las tres; no se reprodujeron la compresión ni la caché de producción. INP y rendimiento de usuarios reales no medidos. | LCP no alcanzado en laboratorio; campo pendiente |
| Reversión | [Manual](mantenimiento.md). Se invirtió #95 en copia local: cuatro archivos idénticos a `2c3252e` y prueba TS anterior aprobada. No se ejecutó rollback en producción ni se intervino Render. | Simulación frontend verificada |

## Rendimiento y cobertura

Objetivos móviles: Performance ≥90, Accessibility/Best Practices ≥95, SEO ≥90, LCP ≤2,5 s y CLS ≤0,1. INP ≤200 ms es un objetivo de campo; el laboratorio no lo mide. No usar TBT ni el benchmark interno como sustituto de INP o de la experiencia real. La optimización #73 redujo la mediana del cálculo local de cuatro índices fríos aproximadamente un 78 %; no mide la carga de la página. Ver [evaluación](timetable-performance.md).

## Pasos para cerrar la auditoría

- Verificar la transición de fuentes: ZIP, fechas y artefactos reales; no basta un workflow verde. Repetir días hábil, sábado, domingo/festivo, medianoche, avisos y transbordos con datos válidos.
- Validar el predictor en su propia rama y en una versión del entorno aprobada. Probar fallos y concurrencia con proveedores simulados; si se autoriza una consulta real, que sea única y acotada.
- Completar accesibilidad y actualización desde una PWA instalada; validar Safari/Firefox y un dispositivo móvil real. Revisar los objetivos no medidos o no cumplidos e identificar excepciones aprobadas.
- Reunir las notas definitivas y el procedimiento de reversión para cada servicio. Un PR de reversión necesita autorización y verificación posterior; nunca reescribir ramas públicas. No revertir datos a un calendario vencido. No desplegar ni publicar la v1.0.0 sin aprobación explícita.
