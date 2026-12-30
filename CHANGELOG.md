# Cambios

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
