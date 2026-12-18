# Protección y recuperación del repositorio

La auditoría del ruleset [Protect main](https://github.com/xDraker/horarios-buses-y-trenes-santiago/rules/28790004) observó que protege la rama por defecto contra eliminación y actualizaciones no fast-forward. Este ruleset no exige PR ni comprobaciones obligatorias. No se modificó ninguna configuración de GitHub, Actions, Pages ni Render.

## Recomendación para revisión posterior

1. Verificar los contextos reales de la validación antes de hacerlos obligatorios. Si el check usa filtros de rutas, no marcarlo obligatorio sin un check de entrada que se emita también para cambios de datos.
2. Exigir PR/revisión humana para código y decidir por separado cómo conservar las actualizaciones automáticas de datos en main. No imponer una política que bloquee a los productores GTFS, EFE, Metro, PO o REDTS.
3. Validar scopes mínimos con una prueba en repo de ensayo; reservar escritura a publicación. Conservar la concurrencia compartida de las tres publicaciones Excel y no cancelar escritores activos.
4. Revisar que la rama vinculada a Render sea la base correcta; nunca vincular ramas de trabajo ni activar previews en servicios productivos sin aprobación.

## Recuperación

- Capturar run, commit, rama, archivo y timestamp de la última publicación válida.
- Descargar y verificar el artefacto en espacio separado; comparar metadatos y checksum antes de considerar una reapertura.
- Para código, preparar un PR de reversión y solicitar autorización. Para datos, no sustituir la publicación hasta comprobar vigencia y procedencia.
- Ejecutar la verificación funcional y de salud después del cambio aprobado. Distinguir un workflow verde de un cambio de datos efectivo.
