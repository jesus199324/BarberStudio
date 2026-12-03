# Guía de Cortes y Barbas – diseño

## Intención
Que IKONOSTUDIO sea también un espacio de referencia de barbería y cuidado masculino: el visitante se informa, se inspira y termina en la reserva existente ("Quiero este estilo").

## Objetivos
- Pantalla propia `#/guia` con 4 categorías: Cortes (18), Barbas (11), Tipos de cabello (4 + densidad/grosor), Cuidados (8 artículos).
- Ficha por corte: nombre, imagen, descripción, características, técnica, cabello y rostro recomendados, mantenimiento y frecuencia, "qué pedirle al barbero".
- Estética premium con los colores del tema activo (Clásico = #0B0B0B / #2A2A2A / #B99A65), animaciones sutiles, hover en tarjetas, responsive.
- Agregar un estilo nuevo = agregar un bloque en `guia-data.js`.

## No objetivos / anti-objetivos
- No tocar el sistema de reservas ni el panel. No agregar dependencias. No redes sociales que no existan. No pasar imágenes de IA por trabajos reales de la barbería.

## Enfoque (elegido: opción 1)
Las ~33 imágenes las genera Jesús con IA a partir de prompts que se preparan por estilo (misma iluminación y encuadre), se guardan en `frontend/guia/` en WebP optimizado y con carga diferida. Se reemplazan de a poco por fotos propias. Descartadas: generación desde Vercel (costo/calidad sin probar), fotos reales de entrada (requiere modelos y tiempo).

## Decisiones (mías, corregibles)
- Fichas en un diálogo al tocar la tarjeta; el botón "Quiero este estilo" cierra y baja a la reserva, con el estilo mencionado en Comentarios.
- Nota fija "Imágenes ilustrativas" en la guía.
- Contenido escrito en español rioplatense, sin afirmaciones médicas.
- Hasta que haya imágenes, tarjetas con placeholder elegante para validar diseño.

## Fases
1. Estructura, diseño, datos y textos (con placeholders).
2. Archivo de prompts para generar imágenes.
3. Integración y optimización de imágenes.

## Para el constructor
Tests/Playwright de navegación y del botón de reserva; no se valida nada del backend.
