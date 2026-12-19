# Visitas del sitio con GoatCounter

El candidato usa el código público `draker`, no una clave API. No aprueba ni ejecuta por sí solo el merge. En producción se desactiva mediante un PR autorizado dejando `data-goatcounter-site` vacío.

- Confirmar en GoatCounter: **Allow adding visitor counts on your website**, zona `America/Santiago` y [Sessions](https://www.goatcounter.com/help/sessions) habilitado. No hace falta publicar el tablero. Las cifras son visitas del período, no personas únicas ni todas las vistas de página; no se usa `count_unique`.
- Solo la portada del dominio de producción registra una visita por carga, deduplicada por la opción Sessions de GoatCounter. No se registran cambios de panel ni se incluye el paradero, parámetros de búsqueda, enlace de procedencia o credenciales. Se respeta DNT/GPC y no hay actividad en previews, iframes ni en el aviso legal.
- El [píxel oficial](https://www.goatcounter.com/help/pixel) se usa sin cargar JavaScript de terceros. Tanto el registro como el [contador público](https://www.goatcounter.com/help/visitor-counter) usan solo `/horarios-santiago/inicio`, nunca el agregado de toda la cuenta. Si el servicio falla, el portal sigue disponible.
- Aceptación: simulaciones sin tráfico de analítica para CI/Render QA; después de autorización de activación, comprobar una visita real en producción y que cambiar de panel no envía otra. Contrastarla con el tablero y el contador público, cuya caché puede tardar hasta cuatro horas.
