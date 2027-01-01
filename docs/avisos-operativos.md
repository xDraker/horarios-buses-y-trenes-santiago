# Avisos operativos

La quinta categoría consulta un endpoint de solo lectura del backend existente,
`GET /api/notices`. No cambia GTFS, PO, EFE ni las predicciones.

- Metro: API oficial `https://www.metro.cl/api/estadoRedDetalle.php`. Una respuesta incompleta no confirma normalidad. Se registran las observaciones y las normalizaciones únicamente al pasar de un estado no operativo a normal, dentro de la memoria del proceso. No es un historial completo ni una hora oficial de inicio.
- RED: `https://www.red.cl/estado-del-servicio/`. Se conserva el texto publicado, fecha/rango y enlace; una fecha de término vencida no confirma que las obras estén resueltas. Los anuncios sin término se distinguen de la vigencia confirmada.
- EFE: solo estado general de Nos publicado por RED. Rancagua y San Fernando tienen enlaces a los canales oficiales, no un estado inferido. No se utiliza API de X ni servicios de pago. La pestaña no presenta historial de avisos finalizados.
- Actualización: al abrir la pestaña, botón manual o cada 120 segundos mientras está visible. El servidor comparte caché por fuente (Metro 120 s, RED 300 s) y limita el tamaño de la respuesta de origen. Si falla, se mantiene la última información con una advertencia de antigüedad.
- Presentación: avisos vigentes, anunciados o de vigencia no confirmada plegados, con título y estado visibles; se conserva su apertura entre filtros y actualizaciones. Incidencias activas de Metro y contingencias expresas de RED publicadas el mismo día permanecen desplegadas. RED no proporciona gravedad estructurada: no se interpreta una obra vigente como urgente ni se eleva un aviso guardado de RED a incidencia actual.
- Contexto Metro: las incidencias activas se muestran en llegadas de Metro, salidas de trenes y planificador/primeros y últimos trenes para hoy, y tablas Metro. Las consultas de fecha futura y los modos exclusivos de buses/EFE no muestran contingencias actuales. Se comparte la consulta ya existente y se identifica si está guardada; nunca altera el algoritmo de horarios.
- Offline: antes de consultar avisos desde una PWA controlada por el service worker se comprueba la conexión al origen con HEAD, que no usa la caché ni descarga horarios. Si la conexión no está disponible no se consulta el backend. El código de la pestaña se descarga con la PWA; si ya se consultaron avisos, se muestra la última instantánea local explícitamente como guardada.

## Despliegue

La web se despliega desde main, pero Render utiliza `backend/red-predictor`.
El adaptador se incluye en main para sus pruebas de contrato y debe integrarse
en un PR complementario de esa rama, sin reemplazar su motor de predicciones.
No activar el endpoint en producción hasta aprobar ese PR. Antes de fusionar
la pestaña, validar el endpoint de Render y el CORS de los orígenes autorizados.

### Mostrar y ocultar avisos

El título y el estado se mantienen visibles. Los avisos informativos (incluido el último tren desde las 22:00, Navidad y los ajustes de Línea 5) se muestran contraídos inicialmente. En Metro, el resumen recuerda que las 23:00 son una referencia de ingreso, no una garantía de embarque. Las incidencias activas y las contingencias urgentes se abren inicialmente y también pueden contraerse. Se identifican en rojo tanto en Avisos como en las consultas ferroviarias y el planificador; los avisos informativos mantienen el amarillo, en los dos temas. Los cambios de pestaña y las actualizaciones de resultados mantienen la elección; una nueva incidencia activa vuelve a tener prioridad visual. Los errores de consulta y la ausencia de resultados se mantienen visibles como estados, no como avisos desplegables.

Las fuentes, horarios, vencimientos, estados y advertencias se conservan. No se modifican los cálculos de horarios ni los criterios de activación de avisos.

Los avisos RED con estado publicado sin término e inicio explícito anterior a hoy forman un grupo inicialmente contraído, con contador y despliegue individual. Los avisos urgentes, iniciados hoy, con término conocido, futuros o fechas no interpretables permanecen fuera. Se distingue inicio del período de hora de consulta y no se presume vigencia ni gravedad. Se conserva la instantánea original, pero los avisos finalizados (normalización observada o fecha de término cumplida) nunca se muestran, ni al consultar sin conexión. También se descartan períodos RED con fecha de fin válida anterior al día actual de Santiago. El filtro de operador permanece disponible; no hay filtro histórico. El foco de resúmenes y enlaces se restaura por identidad al actualizar, sin desplazar la pantalla ni abrir un grupo cerrado; si el elemento desaparece, se enfoca su grupo o el filtro de operador.

Las incidencias activas de Metro de una misma línea se presentan juntas, con su número y color identificativo y un indicador de atención. El aviso de la línea y las estaciones afectadas permanecen visibles al entrar; las estaciones con el mismo mensaje y hora de observación se enumeran sin repetir tarjetas. El enlace para pasajeros abre el sitio de Metro, aunque la fuente técnica continúa siendo su API oficial. Si una consulta contextual falló o dejó información guardada, abrir Avisos permite reintentar sin esperar el intervalo periódico; se mantiene la protección contra peticiones simultáneas. El plazo de espera admite la latencia de arranque del backend, sin eliminar el aviso de datos guardados ante un fallo.
