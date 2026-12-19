# Operación y salud del backend RED

## Estado y validación

- Producción usa la rama `backend/red-predictor` de este repositorio. `main` publica el frontend, pero contiene una copia anterior del backend. La diferencia previa entre los dos `backend/main.py` era el CORS para previews; las mejoras PR 02–04 aún no están en producción.
- El preview estático existente es distinto del backend. No se mueve de rama ni se toca su configuración con este PR. No habilitar previsualizaciones pagadas.
- `GET /health` es una prueba de vida local: debe responder 200 con `{"status":"ok"}`, incluso cuando RED falla o está saturado. No llama al proveedor. Proponer `/health` como health check de Render mediante aprobación separada. No sustituye una comprobación puntual de predicciones.
- El evento JSON `red_prediction_response` incluye estado HTTP y duración en milisegundos; no incluye servicio, parada, IP, encabezados, tokens ni respuesta RED. El access log propio de Uvicorn/Render es independiente; revisar y, con aprobación, considerar deshabilitarlo o acortar retención si expone rutas o IP.
- Probar localmente: `python -m pip install -r backend/requirements.txt httpx==0.28.1`, luego `python -m unittest discover -s backend/tests -v`. El CI prueba ASGI de forma aislada, sin llamar al proveedor. Arranque local desde la raíz: `python -m uvicorn backend.main:app`.

## Consolidación y rollback propuestos

1. Después de la aprobación y verificación de PR 02–04, copiar la versión verificada de `backend/` y del adaptador `scripts/probe_red_predictor.py` a `main` mediante otro PR, preservando los orígenes del preview. Comparar archivos de ambas ramas y ejecutar CI antes de cambiar la fuente.
2. En una ventana autorizada, guardar rama, revisión, plan y configuración actuales de Render (sin copiar secretos), cambiar únicamente la rama fuente a `main` y verificar despliegue, `/health`, CORS para frontend y preview, una consulta RED no intensiva y el evento JSON. Evaluar previamente auto-despliegues por workflows de datos; configurar filtros de compilación o despliegue manual solo con aprobación.
3. Ante fallos, restaurar la rama/configuración previas, recuperar el despliegue conocido funcional y verificar salud y una consulta. No borrar la rama anterior durante la transición.
4. `render.yaml` sigue siendo una opción, no una configuración aplicada: adoptarlo solo tras conciliar la administración del servicio existente y confirmar que no crea servicios duplicados/costos. Mantener el plan gratuito y los previews existentes mientras sean viables.

PR 04 no ejecuta el cambio de rama, el health check, la transición a Blueprint ni el rollback.

## Actualización de dependencias: verificación previa

- La actualización va contra `backend/red-predictor`; no cambia la rama, la configuración ni el plan de Render. Las versiones de API y servidor se fijan explícitamente en `backend/requirements.txt`, incluidas las del framework importado de forma transitiva.
- El CI de la rama instala esas dependencias con Python 3.12, comprueba consistencia, ejecuta contratos ASGI y el parser con datos simulados, y audita dependencias de producción. Ninguna de estas pruebas necesita una solicitud al proveedor.
- **Atención:** Render tiene despliegue automático para commits en esta rama. Dejar este PR sin fusionar hasta contar con autorización explícita de merge y despliegue. Si se autoriza, verificar el deploy exacto y sus versiones, confirmar `/health` y CORS de forma acotada y revisar errores; una consulta real de predicciones requiere autorización y no forma parte del CI. Ante problemas, seguir el procedimiento de reversión aprobado.
