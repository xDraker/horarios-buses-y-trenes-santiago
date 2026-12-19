# Candidato v1.0.0: control de salida

**Estado: borrador no publicable.** Este documento prepara la auditoría; ninguna casilla se da por cumplida antes de verificar el candidato integrado. No hay etiqueta, GitHub Release ni anuncio autorizados.

## Orden y trazabilidad

1. Revisar cada PR por separado. Confirmar el CI del SHA exacto y la autorización antes de fusionar. Si un PR se apila sobre otro, revisar el diff independiente y retargetear tras el merge anterior cuando corresponda.
2. El contador (PR 01) se prepara al final del trabajo previo al lanzamiento. No se declara correcto sin verificar la integración autorizada. Las mejoras 16–18 corresponden a una etapa posterior, aunque tengan borradores técnicos.
3. En cada fusión aprobada, verificar despliegue y funcionalidad. Registrar los commits de frontend, backend y los identificadores de datos que se probaron.
4. Auditar el candidato completo en el ambiente autorizado. Si se produce un cambio de código, datos o servicios durante la auditoría, identificar qué pruebas quedaron obsoletas y repetirlas.
5. Solo con aprobación explícita de publicación, preparar la etiqueta anotada `v1.0.0` sobre el commit aprobado y publicar la GitHub Release para ese mismo SHA; nunca mover o reutilizar una etiqueta publicada. Un borrador no autoriza lanzar.

## Matriz de aceptación

| Comprobación | Evidencia requerida | Estado |
| --- | --- | --- |
| Contador y privacidad | Una visita de prueba no duplicada por navegación; preview excluido; fallo del proveedor sin impacto. Identificar la métrica real. | Pendiente |
| Backend y concurrencia | Salud, origen y formato de una consulta real autorizada; fixture lento/rápido, singleflight, límite y degradación con proveedor simulado. | Pendiente |
| Seguridad | CI con permisos mínimos, dependencias y secretos; ningún hallazgo crítico sin mitigar; no publicar material sensible. | Pendiente |
| Automatizaciones | GTFS, EFE, PO, Metro y REDTS: comparar ejecuciones con los artefactos y fechas publicadas. No basta un run verde. | Pendiente |
| Vigencia y exactitud | Comparar feed y fechas con las fuentes oficiales; RED, Metro y Tren Nos validados independientemente de EFE. Confirmar ambas direcciones y respaldos por tipo de día. | Pendiente |
| Planificador y avisos | Itinerarios y transbordos, primeras/últimas, medianoche, avisos desde las 22:00, domingo y festivo con fixtures verificables. | Pendiente |
| PWA y caché | Instalación, actualización, Home/aviso legal sin conexión y datos vencidos identificados; sesión limpia y una actualización desde instalación previa. | Pendiente |
| Compatibilidad y accesibilidad | Chrome, Safari y Firefox; móvil, tablet y escritorio; controles de teclado, foco, contraste y consola. | Pendiente |
| Dominio y despliegue | HTTPS y origen esperado; comprobar frontend, backend y el commit en Render; no asumir que el preview prueba el backend. | Pendiente |
| Documentación y reversión | [Manual](mantenimiento.md) vigente; registrar el commit funcional anterior y verificar el procedimiento sin intervenir servicios productivos sin permiso. | Pendiente |

## Rendimiento

Para Lighthouse móvil registrar URL, SHA, navegador, perfil, fecha y mediana de al menos tres ejecuciones de laboratorio. Objetivos: Performance ≥90, Accessibility/Best Practices ≥95, SEO ≥90; LCP ≤2,5 s y CLS ≤0,1. INP ≤200 ms es un objetivo de campo: documentar si no hay muestra de usuarios; no inferirlo de Lighthouse/TBT. Las métricas no medidas quedan pendientes, nunca como cero o aprobadas. Verificar por separado la actualización automática cada 60 s y que no solape consultas.

## Notas de versión por completar

- **Incluido:** enumerar únicamente PR fusionados y comprobados en el candidato.
- **Restricciones:** fuentes, horarios estimados y disponibilidad de predicciones.
- **Despliegue:** identificar commits de cada servicio y artefactos activos.
- **Reversión:** seguir el manual, solicitar autorización y verificar el estado tras revertir.

## Primer corte de evidencia · 19 de diciembre de 2026

Base auditada: `9ce2aac55111b898805bd5b2fa4e548147b66926`. No es el SHA definitivo de lanzamiento.

- **Frontend:** [CI de main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50451269217) y [despliegue Pages](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/50451268219) aprobados. El PR #89 se verificó en el sitio publicado con PC467 a 320, 390 y 1280 px: 3 recorridos y las mismas 242 salidas. Es una regresión puntual, no una auditoría de todos los recorridos.
- **GTFS:** el [índice oficial de DTPM](https://www.dtpm.cl/index.php/gtfs-vigente) enlaza `GTFS_20261114_v2.zip`, la misma versión registrada en `gtfs-source.json`. Vence el **31 de diciembre de 2026**. No se verificó un sucesor. La alerta separada RED «vigencia distinta» se reprodujo en la base y desapareció con el diff del PR #80 (5 pruebas); el aviso de vencimiento real permanece.
- **Contador:** el PR #74 está en producción. Falta verificar el conteo público real y su visibilidad en la web; una prueba con datos simulados no cierra esta casilla.
- **CI:** en esta base, el bloque «Check source hygiene» interpreta cuatro líneas de Node como un solo comando. Se ejecutaron por separado y pasaron `po-nearby`, `scheduled-window` y `visitor-counter`; esas ejecuciones locales no reemplazan reparar la cobertura del workflow.

Pendiente: revisión completa de datos, navegador y rendimiento, backend desplegado y recuperación. Este corte no autoriza merge ni publicación.
