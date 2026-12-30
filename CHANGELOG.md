# Cambios

## 0.4.2

- Las conversaciones con Claude Code muestran cuánto queda de las 5 horas y de la semana, como las de Codex. También aparece en Consumo, con la hora de renovación.

## 0.4.1

- Las conversaciones ocupan más ancho: 1100 px en vez de 800. En Configuración → Agents puedes elegir Normal, Amplio o Completo.
- El estilo de lectura «Claude» solo cambia el tamaño, el color de letra y el formato de las respuestas. El fondo, los bordes y la fuente vuelven a heredarse del tema de Argos.

## 0.4.0

- Nuevo estilo de lectura «Claude», activo de fábrica: letra del sistema más grande, columna de 800 px, tablas con líneas horizontales, fondo neutro claro u oscuro y bloques de código coloreados con su botón de copiar. El acento sigue siendo el de Argos.
- En Configuración → Agents puedes volver al estilo Argos y elegir letra pequeña, normal o grande.
- La actividad de cada turno aparece encima de la respuesta y se despliega al pulsarla.

## 0.3.0

- Las pestañas funcionan como en Archivos: se arrastran para reordenarlas, llevarlas a otro grupo o dividir la pantalla al soltarlas cerca del borde derecho o inferior. Cada grupo tiene su conversación y su editor completos, y los separadores cambian el tamaño.
- Las subpestañas se arrastran igual. Fuera de su barra se abren como pestaña propia y vuelven al orquestador al devolverlas o cerrarlas.
- Menú contextual en las pestañas (cerrar varias, fijar, dividir, renombrar) y atajos ⌘W, ⌘⇧T y ⌃Tab. Los grupos se recuerdan por workspace.
- Se retiran el botón Dividir vista y el panel Paneles.
- La lupa del buscador queda centrada.
- Vuelven a aparecer, y se pueden importar y eliminar, las sesiones de Claude Code cuyo registro empieza en una subcarpeta del workspace.

## 0.2.4

- Las respuestas de los agentes se muestran con formato: títulos, listas, tablas, citas, enlaces y bloques de código con «Copiar». Pulsar un enlace lo copia.
- Importar una sesión de Claude Code trae todos sus mensajes. Antes omitía los escritos mientras Claude trabajaba en otra carpeta, y esas sesiones tampoco se podían eliminar.
- Eliminar una sesión de Claude Code borra también sus subagentes y resultados de herramientas.
- Cancelar o fallar el primer turno ya no pierde el contexto de la conversación.
- Adjuntar una imagen en una conversación de Codex ya iniciada, con el modelo predeterminado, la continúa en vez de abrir otra.
- Un proceso que el agente deja en segundo plano ya no mantiene el turno «En curso». Se cierra al terminar el turno.
- Una conversación dañada no impide abrir las demás. Agents avisa de cuál es.
- Se puede archivar o eliminar una conversación cuyo worktree ya no existe.
- La carpeta del worktree nuevo aparece en Permisos al crearlo.
