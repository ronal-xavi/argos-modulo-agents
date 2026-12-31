# Agents 0.7.8 para Argos Core

Módulo Angular con un sidecar Rust. Usa la autenticación de las CLI instaladas en el Mac. En Extensiones, elige instalar desde archivo y selecciona el paquete firmado de tu arquitectura. El módulo solicita lectura y escritura del workspace, procesos, red y terminal. Usa workspaces de confianza.

## Conversaciones

Abre Agents, elige proveedor y crea o reanuda una conversación. El botón + de la barra superior vuelve al historial. Cerrar una pestaña conserva la conversación guardada. Las pestañas se arrastran como en Archivos: para ordenarlas, moverlas a otro grupo o dividir la pantalla al soltarlas cerca del borde derecho o inferior. Las subpestañas hacen lo mismo dentro de la pestaña de su orquestador. El menú contextual también permite dividir, fijar y cerrar varias. Monitor muestra el estado de los procesos del sidecar sin compartir sus mensajes.

| Capacidad | Codex | Claude Code | Gemini CLI | OpenCode |
| --- | --- | --- | --- | --- |
| Modelos | app-server | Inicialización de la CLI | Predeterminado o ID manual | opencode models |
| Esfuerzo | Según modelo | Según modelo | Gestionado por la CLI | Gestionado por la CLI |
| Historial | Agents y CLI | Agents y CLI | Agents | Agents |
| Adjuntos | Texto e imagen | Texto e imagen | Texto | Texto |
| Cuotas | Ventanas informadas por la cuenta | Sin datos si no se informan | Sin datos | Sin datos |

El menú Modelo acepta un identificador manual. El predeterminado deja la elección a la CLI. Las cuotas son las que la CLI de Codex devuelve al abrir la sesión, finalizar un turno o actualizar Uso. Un porcentaje ausente no equivale a saldo cero. En Uso puedes cambiar de proveedor copiando solo el borrador a otra conversación.

El historial externo se limita a la raíz del workspace. Codex consulta hasta 100 hilos y Claude lee los registros locales JSONL del proyecto. Una sesión de Claude pertenece al workspace donde empezó y se importa entera, aunque después trabajara en otras carpetas. Se copian mensajes visibles al importar. El botón Terminal permite continuar con el identificador de sesión si la CLI lo admite. No trabajes simultáneamente sobre el mismo hilo en terminal y chat. Las intervenciones hechas en terminal no se reflejan en vivo. En Claude se añaden al abrir la conversación desde el historial.

## Nombres e historial

Haz doble clic en una pestaña o pulsa F2 con la pestaña enfocada. Enter o salir del campo guarda el alias de Agents en el workspace. Escape cancela. También puedes usar `/rename nombre`. En una conversación ya iniciada de Claude Code, Agents espera la confirmación de Claude. En Codex el alias se aplica en Agents.

En Codex, Archivar y Restaurar mueven el hilo entre Activas y Archivadas mediante la CLI. Si aún no existe un hilo, solo cambia su estado en Agents. En Claude Code, Eliminar borra el registro JSONL local del hilo seleccionado, la carpeta con sus subagentes y resultados de herramientas y, si se abrió en Agents, su copia y las copias locales de sus subtareas. Los registros de las subtareas en sus respectivas CLI se conservan. Cierra primero cualquier sesión externa abierta sobre el mismo hilo. Las acciones requieren confirmación y bloquean conversaciones con turnos en curso en Agents.

## Flujo de trabajo

- Enter envía y Mayús + Enter añade una línea. Durante un turno, Enter encola texto. Un error detiene el avance de la cola. Las respuestas se muestran con formato Markdown. Pulsar un enlace lo copia. En Configuración → Agents puedes elegir el estilo de lectura (Claude o Argos), el tamaño de letra y el ancho (Normal, Amplio o Completo). Detener cancela la CLI en curso. Cada respuesta lista los archivos que modificó. **Ver cambios** abre un panel con el antes y el después, de esa respuesta o de toda la conversación. **Deshacer** devuelve los archivos a como estaban antes de la respuesta y **Rehacer** los recupera; los que cambiaron después no se tocan. En Acceso completo, con MCP y con las demás CLI que pueden editar se comparan los repositorios Git del workspace antes y después del turno, así que también cuentan los cambios hechos por comandos y los que otra persona o programa haga mientras tanto.
- Adjunta texto UTF-8 hasta 48 KB por archivo. El límite total de la instrucción es 64 KB. Para Codex y Claude, arrastra o pega imágenes PNG o JPEG, las que quieras hasta unos 18 MB por mensaje. Las que pasan de 2000 píxeles de lado o de 3,5 MB se reducen. Agents guarda una copia junto a la conversación y la borra al eliminarla. Revisa el contenido antes de enviarlo.
- Elige Consultar, Planificar, Revisar o Implementar. Los tres primeros usan la política de consulta de cada CLI. Implementar, Acceso completo, MCP y las CLI externas requieren aprobación por turno o una sola para la conversación, que termina al cambiar de modo, de carpeta, de workspace o de MCP, o al cerrar Argos. El modo elegido se conserva en cada conversación, también al reabrir Argos. Las capacidades dependen del proveedor. Codex usa workspace-write, Claude permite Write y Edit, Gemini usa auto_edit y OpenCode usa build. Acceso completo, solo con Claude, añade la terminal: tras aprobarlo, Claude puede ejecutar cualquier comando sin volver a preguntar, durante una hora como máximo por turno. Los modos de CLI no son una frontera de seguridad equivalente a un contenedor.
- En Permisos, elige un directorio dentro del workspace antes del primer turno. Crear worktree genera una rama argos/<id> desde HEAD en un directorio nuevo. No copia archivos modificados sin commit ni integra cambios automáticamente. Cambios muestra el estado de Git y el diff local completo de archivos rastreados frente a HEAD, incluidos cambios previos. Los archivos protegidos se excluyen del diff.
- Escribe / para abrir los comandos del módulo y ver referencias a los recursos locales. Los comandos propios de Claude dependen de su soporte en ejecución no interactiva. Skills permite crear y editar SKILL.md en .agents/skills o .claude/skills. Los recursos personales solo se referencian. Prompts admite las variables {{workspace}} y {{agente}}.
- Activar MCP habilita la configuración de la CLI para ese turno y requiere confirmación. Codex muestra los servidores configurados. No se guardan credenciales MCP en Agents.

## Orquestación

La pestaña principal es el orquestador. Tras la primera instrucción usa Delegar, un rol de Equipo o escribe @claude, @codex, @gemini o @opencode seguido de la tarea. Cada subtarea recibe su propia instrucción y parte en modo consulta. No hay memoria compartida automática.

Al escribir `@` en una conversación iniciada, elige un subagente del equipo o indica un nombre con el formato `@proveedor-nombre`. Por ejemplo, `@codex-swagger revisa el contrato` crea un hilo de Codex llamado `codex-swagger` y las siguientes menciones lo reutilizan. El alias admite letras latinas sin tilde, números y guiones, hasta 32 caracteres en total. Si renombras el hilo, cambia también su alias.

Si quieres que el orquestador redacte el encargo con contexto, escribe por ejemplo `Mándale a @codex que revise si el Swagger está en Git`. Revisa y edita el borrador antes de enviarlo. Puedes crear el subagente si no existe o elegir un hilo abierto de ese proveedor. Esta petición no requiere activar las propuestas de delegación.

Desde el orquestador, escribe `@` y elige un integrante para continuar su conversación sin cambiar de pestaña. Si hay un solo Claude, `@claude revisa los cambios` continúa su hilo. Si hay varios, usa el alias sugerido. Si aún no hay ninguno, se crea uno. Usa `/delegar Claude revisa los cambios` para crear otra subtarea. Con `@todos` se confirman los destinatarios del equipo actual antes de enviar. Cada turno consume la cuota de su proveedor y mantiene sus permisos.

Cerrar una subpestaña con la × o ⌘W conserva el trabajo en curso. En **Equipo** puedes reabrirla, detener la ejecución, enviar mensajes, revisar informes y pedir cambios. Si está ocupada, el mensaje queda en cola. Si deniegas el permiso, recupera el texto en Equipo. Las colas y borradores son temporales. Archivar retira al agente de las menciones hasta restaurarlo. Eliminar de Agents borra su copia local tras confirmar y conserva los archivos del proyecto y el historial propio de la CLI.

**Equipo → Respuesta automática** se activa por defecto por workspace. En encargos individuales, incluidas las menciones directas, el primer turno de una nueva subtarea y los mensajes de Equipo, el orquestador responde al finalizar el trabajo. Argos comparte hasta 180 caracteres de la tarea y 1.200 de la respuesta final con el proveedor del orquestador. Si el resultado es largo, conserva el inicio y el final. El informe completo queda en la subtarea. No adjunta archivos, actividad ni transcripciones. Se consume un turno adicional en modo consulta y la CLI puede contabilizar el contexto de la sesión. Los proveedores externos mantienen su confirmación.

El retorno espera si el orquestador está ocupado y conserva sus borradores. Funciona mientras Agents sigue abierto en el mismo workspace. Los mensajes posteriores escritos directamente dentro del chat del subagente y las difusiones a `@todos` no activan el retorno. Los lotes conservan su síntesis conjunta. Si cierras la aplicación o cambias de workspace, puedes usar «Enviar al orquestador» desde la subtarea.

Con las propuestas activas, el orquestador recibe los alias del equipo y sus proveedores. Puede proponer `/mensaje @alias texto` para un hilo existente. Revisa y confirma antes de enviar.

En Equipo, activa propuestas de delegación para pedir al orquestador líneas con el formato /delegar Claude tarea. Puedes ejecutar cada una o aprobar un lote de hasta cuatro. El lote autorizado devuelve las respuestas al orquestador para sintetizarlas. Si existe un borrador o el orquestador está ocupado o fuera de modo consulta, la síntesis queda en la cola. Si alguna subtarea falla no se genera una síntesis parcial automática.

## Oficina

El botón **Oficina** muestra al equipo en una oficina de pixel art. Aparecen las conversaciones con pestaña abierta, sus subtareas pendientes y todo lo que esté en marcha (hasta 24).

- La sala indica el estado: Programadores, turno en curso; Sala de reuniones, espera a sus subtareas; Tu oficina, te necesita (permiso, informe o fallo); Cafetería y Descanso, sin turno activo.
- Un clic abre su chat, con mensajes e imágenes PNG o JPEG de hasta 2 MB. Lo que escribas durante un turno queda en cola.
- Pasear, arrastrar, reunir o molestar a un agente es solo visual: nunca detiene ni cambia su trabajo.
- Los paneles laterales cambian de ancho al arrastrar su borde. El tema, los trajes y los anchos se guardan en este equipo.

## Datos y límites

El texto se guarda sin cifrado en ~/.argos-core/datos/argos.agents/ws-<id hexadecimal>/, además de los registros que mantenga cada proveedor. La CLI puede enviar contenido del proyecto y consumir cuota. Preferencias, roles, plantillas y pestañas se guardan en la vista por workspace. Los borradores, las colas y la coordinación de lotes están en memoria. Mantén abierto el módulo y el workspace durante el lote. Los turnos tienen un límite de diez minutos. La cancelación no revierte archivos.

## Desarrollo y pruebas

Instala las dependencias con npm install en la raíz y npm run preparar. Ejecuta npm run build y python3 prueba.py. La prueba usa CLI de prueba, un repositorio Git temporal y un HOME aislado. Abre tests/interfaz.html después de compilar para comprobar el flujo Angular con una API local de prueba. npm run validar comprueba el manifiesto y npm run empaquetar requiere una clave de firma local.
