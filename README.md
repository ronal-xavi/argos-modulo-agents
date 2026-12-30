# Agents para Argos Core

Primera versión de consulta y revisión. Requiere Codex CLI o Claude Code ya autenticado en el Mac y accesible en el PATH del Core. Usa las sesiones de las CLI. No solicita claves en el módulo.

En Extensiones, instala el paquete .argos desde archivo y concede lectura del workspace, procesos y red. Abre Agents en un workspace de confianza. Elige el proveedor y una conversación del módulo o crea una nueva. El campo de modelo admite un identificador del proveedor. Vacío usa el predeterminado de la CLI. Enter envía y Mayús + Enter añade una línea.

Tras enviar el primer mensaje, usa Delegar en el orquestador para crear una subtarea. Solo se envía su instrucción. El resultado vuelve al borrador del orquestador cuando lo solicitas. Revísalo antes de enviarlo. Las CLI reciben el directorio del workspace y pueden enviar contenido al proveedor y consumir cuota. Codex se lanza con sandbox read-only y sin configuración de usuario. Claude recibe Read, Grep y Glob como herramientas incorporadas y no carga servidores MCP externos. Estos ajustes no sustituyen el aislamiento del sistema operativo.

El historial se guarda en texto plano en ~/.argos-core/datos/argos.agents/ws-<id hexadecimal>/, además del historial propio de cada CLI. Cerrar una pestaña conserva la conversación. El estado de las pestañas se guarda en el almacenamiento local de la vista. No importa conversaciones externas. Los resultados aparecen al terminar cada turno, con límite de diez minutos.

## Desarrollo

Ejecuta npm install en la raíz para obtener la CLI del SDK. Después usa npm run preparar, npm run build, python3 prueba.py y npm run validar. La prueba usa ejecutables temporales de ambos proveedores y datos aislados. npm run empaquetar requiere firma local.
