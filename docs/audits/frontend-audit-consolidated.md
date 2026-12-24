# Saneamiento frontend: auditorías consolidadas y seguimiento

- Auditoría A: [Web AI Slop / No AI Slop de Fase 0](web-ai-slop-audit.md), realizada el 23/12/2026 hora de Santiago, commit `cc7bcd8760c40b0a3d889164ea03d935867494b9`. Evidencia de navegador, código, pruebas, contrastes y capturas en el documento original.
- Auditoría B: informe final del 24/12/2026 aportado por el propietario del repositorio, mismo commit auditado, con Impeccable 4.13.20, Web AI Slop, No AI Slop, inspección de código y navegador. El informe aportado registró 11 detecciones principales + 2 avisos en escritorio, 14 + 3 en móvil y consolidó 11 hallazgos (3 altos, 6 medios, 2 bajos). Estos son sus recuentos originales, **no** una nueva ejecución de Impeccable ni una puntuación general.
- PR 1 de la auditoría A, [#106](https://github.com/xDraker/horarios-buses-y-trenes-santiago/pull/106), fusionado (main `70fa78c6782f9f8460e3ad91ffc0ab6d23f684e7`), [CI main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51489692929) y [Pages](https://github.com/xDraker/horarios-buses-y-trenes-santiago/actions/runs/51489690035) aprobados. Producción: índice, CSS, manifest, service worker y app.js coinciden byte a byte con el candidato publicado. Mejora CTA 390 px: y934→699. Se conservan los ocho modos.
- El propietario autorizó el 23/12/2026 23:15 el orden B y pidió combinar las dos auditorías, sin duplicar hallazgos. Los IDs H01-H11 corresponden a la auditoría B; las referencias A/Hxx corresponden al informe A, donde los IDs tienen significados diferentes. Las observaciones adicionales conservan su identificación para no perderlas.

## Orden de saneamiento autorizado

| Etapa | Rama | Hallazgos de B y correspondencias de A | Estado |
|---:|---|---|---|
| 1 | `fix/red-service-search` | H01: búsqueda de servicios de tabla Excel RED. Hallazgo nuevo funcional. | Candidato H01, CI pendiente y sin merge autorizado. |
| 2 | `fix/excel-table-semantics` | H02: Metro pierde encabezados al filtrar; H04: semántica de tablas Excel. Potenciar A/H04, legibilidad sin eliminar columnas. | Pendiente; comprobar las 15 hojas y RED; no modificar datos/importación. |
| 3 | `fix/metro-last-train-consistency` | H03: contradicción entre aviso general, GTFS de estación y tabla Excel; conservar advertencias A/§4. | Pendiente; no sustituir fuente ni garantizar embarque; validar especial, horario nocturno y fecha/sentido. |
| 4 | `fix/transport-microcopy` | H08: ayuda inicial RED solicita estación (A/H05, A/H11); H09: denominaciones, metadatos y fecha (A/H05, A/H10). Incorporar como alcance a revisar la marca de predicciones guardadas A/H01 y los estados duplicados A/H11. | Pendiente autorización específica; sin alterar matching ni semántica de la fuente. |
| 5 | `fix/ui-contrast-legibility` | H05/H06: contraste, jerarquía y lectura (A/H03, A/H04, A/H08; A/H06 tokens y estilos repetidos con alcance acotado). | Pendiente; preservar colores y Arial. Medir texto, horas, zoom, tablas 320+; limitar longitud de prosa. |
| 6 | `refactor/mobile-navigation` | H07/H10: compactar navegación e iconografía (A/H02, A/H06, A/H07); #106 ya eliminó redundancias y mejoró CTA. | Parcial por #106; queda breakpoint, textos de botones, iconos. Presentar prototipos antes de cambiar la agrupación de ocho vistas. |
| 7 | `fix/visitor-counter-fallback` | H11: distinguir datos indisponibles de cero real (A/H09, discrepancia README UTC vs UI). | Pendiente; preservar independencia y privacidad del contador; corregir documentación sin cambiar fechas de forma arbitraria. |
| 8 | `test/frontend-audit-regression` | Validación integral de B + A/H12 (tema PWA/manifest como verificación, no agregar modo oscuro) + A/H13 (rendimiento, no optimización especulativa). | Pendiente; repetir Impeccable 4.13.20 mismo viewport/URL, Web AI Slop, No AI Slop, pruebas Chromium/Firefox/WebKit, iPhone/Android reales si disponibles, CI y evidencias comparables. |

### Hallazgo adicional de A que no debe perderse

**A/H01, alto – estado de actualidad de RED:** cuando el proveedor falla tras devolver «En menos de 4 min», la tabla conserva el ETA anterior y el encabezado «EN VIVO · RED» aunque el status advierte que son predicciones guardadas. La señal se atenúa pero la etiqueta no cambia. [Evidencia original](evidence/fixture-red-stale-390.png). Se propone resolverlo dentro de etapa 4 (o PR dedicado si se autoriza adelantar), usando flag de actualidad y hora de la respuesta. Deben permanecer diferenciados datos reales, guardados y programados/estimados. Sin modificar el algoritmo de grupo ni backend.

Los problemas de contraste, etiquetas, iconos, densidad y tablas aparecen en ambas fuentes; no se contabilizan dos veces. La alerta de GTFS del 31/12/2026 y vigencia de PO, EFE y otros archivos permanecen en seguimiento separado. No certificar como obsoleta una fuente a partir de su nombre o de su fecha de descarga. No se incorpora rediseño completo, fuentes externas, ni dependencias de producción.

## Etapa 1 H01: búsqueda de servicio RED

### Estado inicial y causa reproducida

Base actual `70fa78c6782f9f8460e3ad91ffc0ab6d23f684e7` (después del PR 1 A). Datos del fixture idénticos a la revisión auditada: SHA-256 de redts-data.json.gz.b64 `d4d02fbac68d77291b41bf16ce768d33aca02f2d177c883d3f9b3c3c6dabff6e`.

La hoja contiene 1.984 filas físicas: una fila de metadatos, una de encabezados, **1.982 registros de servicio**. En la versión anterior, configureRedtsColumns buscaba encabezados que contenían «codigo», «usuario» o «servicio»; así incluía Unidad de Servicio, Hora Inicio Servicio y Hora Término Servicio. La función redtsNorm retiraba puntuación de la hora, convirtiendo 21:15 en 2115. El resultado original para 211 fue **29 de 1.983 filas**, con 21 registros ajenos al código. Reproducido a 390 y 1440 CSS px.

### Solución

- Reconocer explícitamente encabezados de código mediante aliases conocidos; se prioriza Código Usuario Servicio sobre encabezados menos específicos y se detecta contexto de la fila. Mismos campos al reordenar columnas; si hay ambigüedad o encabezado desconocido, no buscar horas ni elegir al azar.
- Usar la celda original por índice identificado, no buscar en todas las columnas renderizadas. Normalizar espacios y capitalización; permitir alfanuméricos; no convertir signos de puntuación a caracteres de un código.
- Coincidencia parcial por defecto. Opción «Coincidencia exacta del código» sin modificar la entrada. Limpiar sigue limpiando el término de búsqueda; conservar día seleccionado y los sentidos de las filas. Actualmente la tabla Excel tiene selector por día, no un filtro separado por sentido; no se añade uno sin necesidad ni se alteran filtros de los otros paneles.
- Encabezados visibles; metadatos conservados en hoja completa y excluidos de búsqueda/conteo de registros. Los datos fuente, colores, estilos de celdas, horas, formatos y hojas no cambian. El contador informa registros, no todas las filas físicas.
- 211 parcial: 8 registros (6 código 211, 2 variante 211c); exacta: 6; 211c: 2. Códigos que contienen horas como 313e eliminados de esa búsqueda. Sin coincidencias, consulta vacía, G09, mayúsculas, espacios y tipos de día probados. Fixture sintético reordena columnas, cambia encabezado, prueba metadatos y falla de forma cerrada si falta la columna de código.

### Evidencia antes / después

![Antes, 29 filas y servicios ajenos](evidence/h01-before-partial-390.png)

![Después, 8 coincidencias de código](evidence/h01-after-partial-390.png)

![Exacta, 6 registros](evidence/h01-after-exact-390.png)

[Variante 211c](evidence/h01-after-variant-390.png). [Antes, escritorio](evidence/h01-before-partial-1440.png) · [después](evidence/h01-after-partial-1440.png). [Recuento y filas antes](evidence/h01-before-partial-390.json) · [parcial después](evidence/h01-after-partial-390.json) · [exacta después](evidence/h01-after-exact-390.json).

### Pruebas, alcance y riesgos

- Nueva suite browser RED: Playwright con Chromium, fuente real exacta y fixtures aislados; activa desde el workflow de validación. Prueba 320/390/1280; código parcial/exacto, variante, espacios, mayúsculas, G09, hora inválida, cero, vacío/limpiar, filtros combinados de día y conservación del sentido, columnas reordenadas, encabezados desconocidos o ambiguos y restauración de coincidencia exacta/día tras recarga.
- Local: 30 suites JavaScript (incluida la nueva suite con fuente real y fixture reordenado), 37 pruebas Python, ESLint y sintaxis aprobados. CI de GitHub pendiente en el candidato.
- Cambio acotado a código de búsqueda Excel RED, control de coincidencia, prueba y activación de CI, versión de caché y documentación. Sin cambios backend, GTFS, PO, EFE, Excel ni otros algoritmos; no rediseño ni eliminación de funciones.
- Riesgo medio: alias de encabezado futuro no previsto, casos de columnas duplicadas y estado al recargar. Se protege contra falso positivo y se preserva hoja si no se puede identificar la columna; probar futuros formatos antes de ampliar aliases; no inventar datos.
- El estado de CI se verifica contra el SHA del PR; el informe no anuncia aprobación antes de que GitHub finalice. No merge ni próxima etapa sin autorización explícita.

## Validación final

En la última etapa, con aprobación de merge de todas las anteriores y el nuevo dominio servido, repetir sin correcciones automáticas:

```sh
npx --yes impeccable@4.13.20 detect https://horariosbustrenmetrostgo.runs-on.dev/
npx --yes impeccable@4.13.20 detect --viewport 390x844 https://horariosbustrenmetrostgo.runs-on.dev/
```

Comparar principales/avisos por regla con 11/2 y 14/3 del informe B, sin atribuir defectos automáticamente. Repetir Web AI Slop y No AI Slop; comparar matriz, datos, accesibilidad y funciones con la primera auditoría A. No perseguir cero detecciones sacrificando utilidad. Mantener ambos informes originales como evidencia histórica.
