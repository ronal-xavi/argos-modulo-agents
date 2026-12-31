# Cambios

## 0.7.10

- Nuevo campo **Contexto** en el cuadro de escribir: cuántos tokens ocupa la conversación, que el agente relee en cada paso. Con Claude se actualiza mientras trabaja y con Codex al terminar cada respuesta. Cambia de color a partir de 100.000. Al pulsarlo se ve el gasto del último turno y se puede empezar otra conversación o, con Claude, compactar. Funciona con Claude y Codex, también en las conversaciones que ya tenías.
- Las conversaciones se compactan solas al acercarse a 150.000 tokens. Antes podían pasar de 350.000. El límite se elige en Configuración › Agents. Compactar resume lo anterior, así que puede perderse algún detalle; los mensajes siguen a la vista.
- Los encargos a otros agentes ocupan menos: las instrucciones son más cortas y se pide un informe breve, sin código copiado.
- Al elegir modelo en una conversación larga, Agents avisa de que cambiarlo la vuelve a cargar entera.
- Compactar ya no pide permiso, aunque la conversación esté en Implementar o Acceso completo.
- El resumen que deja Claude al compactar se ve plegado, no como un mensaje tuyo.

## 0.7.9

- Al mencionar a otro agente con `@`, tu mensaje ya no le llega tal cual. Lo recibe el agente con el que hablas, que redacta un encargo completo con el contexto de la conversación. Argos abre el subagente y se lo entrega. Funciona igual desde Claude, Codex, Gemini y OpenCode, y también en el primer mensaje.
- El informe del subagente ya no aparece como un mensaje tuyo sin formato. Se ve como una ficha plegada, con su formato y un botón para abrir la conversación. Los informes de versiones anteriores se ven igual.
- El informe llega entero al orquestador, que antes solo recibía 1.200 caracteres. Al responder puede leer archivos para comprobarlo, pero no editar.
- Si encargas algo a varios agentes a la vez, también con `@todos`, el orquestador responde una sola vez, cuando han terminado todos.
- La síntesis de un lote ya no hereda el modo de la conversación: siempre es de solo lectura.
- Solo reciben encargos los agentes que mencionas. Si el orquestador propone otro, queda como «Sin enviar» y decides tú.
- Se retira el borrador que había que aprobar en `Mándale a @codex que…`. El encargo se envía directamente y puedes leerlo en su ficha.

## 0.7.8

- Las conversaciones se abren por su último mensaje, también al arrancar Argos y cuando tienen imágenes. Antes podían quedarse arriba del todo.
- Al cambiar de pestaña y volver, cada conversación sigue donde la estabas leyendo. Deshacer cambios o terminar una respuesta ya no mueve la conversación si habías subido a leer.

## 0.7.7

- **Deshacer** en el cuadro de archivos modificados: los devuelve a como estaban antes de esa respuesta, y **Rehacer** los recupera. Un archivo que cambió después no se toca, y el cuadro dice cuáles y por qué. Tampoco toca archivos protegidos, binarios, enlaces ni nada fuera del workspace.
- Las líneas añadidas y quitadas del cuadro tienen color aunque no se haya abierto el panel de cambios, y quedan alineadas a la derecha.
- El cuadro de archivos modificados se lee mejor: letra más grande, que sigue el ajuste «Tamaño de letra».
- Pulsar un archivo del cuadro abre solo ese archivo en el panel. «Ver cambios» los muestra todos.
- El selector del panel de cambios tiene el aspecto del resto de Argos.

## 0.7.6

- El cuadro de archivos modificados aparece también en las respuestas pasadas de Claude, a partir de su registro. Ese registro no detalla lo que cambiaron los comandos, y el cuadro lo indica.
- El cuadro de archivos modificados es más compacto. «Ver cambios», o pulsar un archivo, abre un panel lateral con el antes y el después en dos columnas o en una. Marca lo que cambia dentro de cada línea e indica cuántas quedaron igual.
- El panel muestra una respuesta o toda la conversación, y su ancho se ajusta arrastrando el borde. Agents recuerda ese ancho y la vista elegida.
- Las imágenes ampliadas se abren en un diálogo con el estilo de Argos: cabecera, medidas y su botón de cerrar.

## 0.7.5

- Ir a otro módulo y volver ya no recarga Agents: aparece al instante y como lo dejaste, con borradores, imágenes, cola, punto de lectura y lo que lleva la respuesta en curso.
- Los mensajes en cola se siguen enviando mientras estás en otro módulo. Una solicitud de permiso espera tu respuesta en vez de denegarse sola.
- El cuadro de archivos modificados incluye los cambios hechos por comandos de la terminal. En Acceso completo casi todos lo son, y por eso no aparecía. Para saberlo, Agents compara los repositorios Git del workspace antes y después de la respuesta, sin tocarlos. También cuenta lo que cambies tú mientras tanto.
- Con Codex se ven las líneas, no solo los nombres. Los archivos borrados se marcan como «Eliminado».

## 0.7.4

- El modo que eliges se queda en la conversación hasta que lo cambies, también Implementar y Acceso completo, aunque salgas de Agents o cierres Argos.
- «Permitir en esta conversación» y MCP se mantienen al ir a otro módulo y volver. Al cerrar Argos o cambiar de workspace, MCP se apaga y el permiso se pide otra vez.

## 0.7.3

- Debajo de cada respuesta aparecen los archivos que modificó, con las líneas añadidas y quitadas. Al pulsar un archivo se ven sus cambios en color. Queda guardado en cada respuesta y funciona en cualquier carpeta, también si es otro repositorio.
- Con Codex se muestran solo los nombres. Lo que cambie un comando de la terminal no aparece. De los archivos protegidos, como `.env`, no se guardan las líneas.
- «Permitir en esta conversación» aparece siempre que Agents pide permiso, también en Acceso completo, con MCP y con las CLI externas. Dura hasta que cambies de modo, de carpeta, de workspace o de MCP, o salgas de Agents. En Acceso completo significa que Claude puede ejecutar cualquier comando en esa conversación sin preguntarte.
- Mientras el agente trabaja, su icono gira encima del cuadro de escribir, junto a lo que está haciendo. Antes el aviso quedaba al final de la conversación y no se veía.
- La conversación baja sola con el texto nuevo si estás al final. Si has subido a leer, no se mueve.
- Se quita el botón Pausar de la cabecera: para detener un turno está el botón del cuadro de escribir. Los subagentes se siguen pausando desde Equipo.

## 0.7.2

- Nuevo modo Acceso completo para Claude: lee, edita y usa la terminal, así que puede compilar, probar y publicar. Pide permiso en cada turno, se distingue por su color y vuelve a Consultar al reiniciar Agents. Cada turno puede durar hasta una hora.
- En Implementar puedes elegir «Permitir en esta conversación» para que no pregunte en cada mensaje. Dura hasta que cambies de modo, de workspace o de carpeta, o salgas de Agents. Acceso completo pregunta siempre.
- El selector de modos explica qué permite cada uno.
- Las conversaciones largas de Claude se importan enteras. Antes se perdía lo más reciente cuando el registro pasaba de 32 MB, por ejemplo con muchas capturas.
- Al abrir una conversación de Claude desde el historial se añade lo que falte, incluido lo que hablaste en la terminal. Los turnos escritos en Agents se conservan.
- `/compact` y otros comandos que terminan sin texto ya no aparecen como un error.
- Puedes adjuntar varias imágenes en un mensaje, sin límite de cantidad mientras no pasen de unos 18 MB en total. Las grandes se reducen solas. Antes solo se admitía una de hasta 2 MB.
- Las imágenes que envías se ven en tu mensaje, también al volver a abrir la conversación. Un clic las amplía.
- El corrector de macOS ya no cambia ni sugiere palabras mientras escribes un mensaje.
- Al escribir un mensaje ya no aparece un segundo borde de color dentro del cuadro, ni en la oficina ni en las conversaciones.

## 0.7.1

- El historial y las pestañas de Claude usan el nombre que le pusiste a la conversación o el título que generó Claude. Si faltan, se busca la primera petición visible. Los nombres puestos en Argos tienen prioridad.
- Los errores de Agents salen como los demás avisos de Argos, abajo a la derecha. Antes ocupaban una franja que empujaba la pantalla.
- Si falta el permiso de escritura, el aviso dice en qué workspace y dónde activarlo.
- Los botones de color ya no pierden el borde inferior al pasar el mouse.

## 0.7.0

- Las respuestas tienen un formato más visible: pasos numerados en recuadros, viñetas de color, títulos de sección y rótulos en negrita. Los datos «Nombre: valor» seguidos pasan a un cuadro.
- Archivos, ramas, commits, comandos, nombres de código y textos entre comillas se resaltan aunque el agente no los marque. Un clic en una ruta la copia completa.
- Tablas con encabezado de color, filas alternas y etiquetas de estado (Sí, Pendiente, Falló…).
- Los bloques de código muestran su lenguaje o archivo. Los cambios se ven por archivo, con líneas numeradas, colores y cuenta de añadidas y quitadas, tanto en la conversación como en Herramientas → Cambios.
- La actividad indica qué archivo leyó o modificó cada agente y qué comando ejecutó, también con Claude Code.

## 0.6.3

- Al terminar un encargo individual, el orquestador retoma su conversación y responde con un informe breve, incluso si estás en otra pestaña de Agents.
- Equipo permite desactivar la respuesta automática. Cada retorno usa un turno adicional con hasta 1.200 caracteres de resultado y 180 de tarea.
- Se respetan los borradores y la cola del orquestador. Las cancelaciones, los fallos, las difusiones y los avisos duplicados no generan turnos de retorno.

## 0.6.2

- El menú de menciones permite seleccionar subagentes y crear hilos con nombre como `@codex-swagger` en el equipo del orquestador.
- «Mándale a @codex que…» abre un borrador editable preparado por el orquestador. Argos envía el encargo solo al aprobarlo. Las menciones al inicio siguen siendo directas.
- Durante la redacción, Argos desactiva las herramientas internas de Claude y mantiene la sesión en modo de consulta.

## 0.6.1

- La Oficina queda centrada al cambiar el ancho de los paneles.
- Alrededor del edificio se ve el fondo del tema de Argos, claro u oscuro.

## 0.6.0

- Equipo permite cerrar y reabrir subpestañas, detener tareas, archivar, restaurar y eliminar la copia local de una subtarea.
- El orquestador puede enviar mensajes a hilos existentes mediante menciones y confirmar envíos a todo el equipo. Se conservan los borradores y los permisos de cada sesión.
- Los informes pendientes aparecen en un aviso descartable y se revisan desde Equipo u Oficina.

## 0.5.1

- En la Oficina, el chat se abre pegado a la derecha y su ancho se cambia arrastrando el borde. Solo flota en ventanas muy estrechas.
- Las pestañas y las herramientas siguen a la vista con la Oficina abierta. Su botón la abre y la cierra.
- El selector de tema usa el estilo de Argos en vez del menú del sistema.

## 0.5.0

- Las subpestañas ya no salen a la barra principal: se ordenan, se agrupan y dividen la pantalla solo dentro de la pestaña de su orquestador. Las que estaban fuera vuelven a su sitio.
- «Orquestador» es una subpestaña más, siempre la primera de su grupo, así que puede verse al lado de sus subtareas.
- El menú de las subpestañas incluye «Reunir en un grupo».
- Nueva vista «Oficina»: cada agente es un robot que va a la sala que corresponde a lo que hace de verdad. Trabaja en su escritorio, coordina en la sala de reuniones y se acerca a tu mesa cuando necesita permiso, trae un informe o algo falló.
- Desde la oficina se abre un chat ligero para enviar mensajes e imágenes, responder permisos y aprobar informes sin salir de ella.
- Los agentes saludan, se enfadan si los molestas y se arrastran entre salas. Hay 24 trajes y temas según la fecha.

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
