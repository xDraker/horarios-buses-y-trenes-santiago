# Dependencias y revisión defensiva

Dependabot prepara propuestas mensuales para GitHub Actions y las dependencias directas del backend en la rama por defecto. No se autoriza auto-merge. El workflow de auditoría consulta avisos del ecosistema Python y falla de forma visible cuando detecta vulnerabilidades; un fallo de red no prueba vulnerabilidad. No inspecciona secretos ni entra en Render.

El backend fija las dependencias directas. Las transitivas no están bloqueadas por hash; preparar un lock reproducible tras elegir la rama canónica de backend y comprobar sus versiones en CI. ESLint, globals y Playwright se instalan solo para CI y todavía no forman un paquete Node con lockfile. No congelar transitivas vulnerables ni forzar actualizaciones mayores sin pruebas.

Para el frontend, clasificar los puntos de renderizado HTML antes de imponer CSP: distinguir plantillas constantes de datos del proveedor, contenidos importados y entradas de usuario. Preferir textContent y APIs del DOM para contenido variable; no cambiar plantillas en bloque sin pruebas. Evaluar CSP inicialmente en reporte para las conexiones a Render, fuentes de datos y orígenes de producción y preview. No se modifica CSP, permisos de GitHub, secretos ni infraestructura.
