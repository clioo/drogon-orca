# Bots responsables: activación, delegación y seguimiento

Estado: **propuesta de producto y aceptación, no implementada ni activada**.
Fecha: 2026-09-05. Recoge la aclaración del maintainer sobre Bots reactivos y
proactivos. Complementa la [integración de Mentu en la sesión](session-mentu-experience.md),
pero no amplía silenciosamente su recipe ni inicia listeners o automations.

## Modelo de producto

El Bot conserva identidad, conversación, memoria y responsabilidad. Su harness
de coordinación interpreta la solicitud y organiza el trabajo; otras sesiones,
abiertas mediante las capacidades públicas de Orca, ejecutan la revisión,
investigación o cambio. Cambiar o reiniciar un harness no cambia al responsable.

El mismo Bot puede tener responsabilidades reactivas y proactivas. No son dos
clases excluyentes de Bot. La personalidad influye en el trato y estilo del
review, no en permisos, criterios de aceptación o interpretación de evidencias.

| Responsabilidad | Qué lo activa | Dónde interviene la IA |
| --- | --- | --- |
| Reactiva: «Cuando me mencionen en un PR, coordina un review» | Webhook verificado o polling programado; filtro y deduplicación deterministas | Tras un evento válido, el Bot delega y sigue el trabajo |
| Proactiva: «Cada mañana revisa nuestras entregas y la salud del MCP» | El scheduler existente, con horario y zona definidos | Al despertar, el Bot relaciona señales, decide si necesita investigar y delega |

Un cron siempre decide determinísticamente **cuándo** despertar. La diferencia
proactiva es el juicio sobre **qué investigar o hacer** después. También puede
usar comprobaciones deterministas de salud antes del análisis. No se requiere
un modelo vigilando permanentemente ni un nuevo scheduler.

```mermaid
flowchart TD
  R[Evento verificado] --> F[Filtro y deduplicación sin IA]
  F --> B[Bot responsable · harness coordinador]
  P[Horario existente] --> J[Bot analiza señales del ámbito configurado]
  J -->|Requiere trabajo| B
  J -->|Sin acción necesaria| N[Registrar comprobación · no interrumpir]
  B --> D[Delegar mediante Orca · sesión, harness y skills]
  D --> M[Trabajo directo o recipe Mentu verificable]
  M --> E[Leer resultado y evidencias reales]
  E --> B
  B --> C[Responder, continuar seguimiento o escalar]
```

## Configurarlo sin escribir scripts

La entrada principal será una frase: **«¿De qué quieres que se encargue?»**.
Plantillas pequeñas: «Responder a menciones», «Revisar solicitudes de review»
y «Comprobar entregas y servicios». Los nombres son propuestas de copy, no
comandos ya disponibles.

Una skill propuesta, `drogon-bot-responsibilities`, convierte esa intención en
una configuración revisable. Debe reutilizar conectores y plantillas declarativas
probadas antes de generar código. Cuando haga falta un script específico,
lo genera, versiona y prueba; el usuario no tiene que escribirlo ni mantener
una copia desconectada de la configuración del Bot.

El flujo de esa skill será:

1. Resolver conexión, repositorios o servicios, host de ejecución, identidad
   mencionada y resultado esperado. Un handle del Bot no equivale automáticamente
   a una cuenta del proveedor.
2. Elegir webhook cuando la instalación lo soporte o polling del scheduler
   existente. Mostrar la opción efectiva y su frecuencia, no inventar conectividad.
3. Preparar conector, filtro, script si corresponde, fixtures y manifiesto.
   No incluir secretos: referenciar credenciales del host con alcance mínimo.
4. Configurar harness coordinador, harness de trabajo y skills; heredar los
   valores del Bot salvo un override explícito de la responsabilidad.
5. Probar detección y delegación sin publicar comentarios ni cambiar repositorios.
   Mostrar «Se habría activado por esta mención» con su evidencia.
6. Activar bajo la política previamente autorizada. Una nueva conexión o capacidad
   de escritura fuera de esa política requiere decisión; no pedir aprobación en
   cada evento cuando ya está autorizado.

La skill es una herramienta de autoría, no un demonio vigilante ni una garantía
de cumplimiento. El runtime valida el manifiesto y aplica permisos, estados y
deduplicación aunque un agente no siga las instrucciones de la skill.

## Cambio concreto sobre la pantalla actual

Tres prioridades: sustituir campos técnicos por intención, hacer visible qué
activa cada responsabilidad y enlazar el trabajo delegado con su resultado.

- Cabecera compacta del Bot: retrato y nombre existentes, función en una línea,
  «Conversar» y «Añadir responsabilidad». Eliminar la gran separación vacía;
  mover «Eliminar Bot» al menú secundario.
- Formulario corto: objetivo, «Cuando ocurra algo» / «En un horario», fuente o
  ámbito y condición legible. Pedir horario solo cuando haga falta; usar selectores
  de proyecto y conexión, no IDs, event keys o RRULE como campos principales.
- Resumen antes de activar: «Cuando mencionen a @cuenta en estos repositorios,
  Tyrion coordinará el review con Pi y estas skills». Mostrar permisos efectivos.
- Lista de responsabilidades con nombre, condición, estado real y última
  actividad; acciones «Probar», «Pausar» y «Detalles».
- Detalle dividido en activación y trabajo: última comprobación, último evento
  aceptado, próxima ejecución cuando corresponda, motivo, sesiones delegadas,
  harness/modelo efectivos, resultado y evidencia de Mentu cuando exista.
- «Configuración avanzada» muestra conector o script real, propósito, ruta,
  revisión/hash, filtros, permisos, host y logs. La ausencia de script personalizado
  se muestra como «Conector integrado», no como un archivo ficticio.

Estados legibles: «Falta conectar», «Sin probar», «Activo», «Pausado» y «Requiere
atención». Guardar un formulario no basta para mostrar «Activo». «Sin novedades»
es un resultado fechado de una comprobación real; no demuestra que el servicio
siga sano ahora. Separar fallos del detector de fallos de una sesión de trabajo.

Mantener el sistema visual de Drogon: tokens y primitivas existentes, temas
claro/oscuro, filas compactas y detalle progresivo. No copiar Hermes ni crear
otro dashboard. Al añadir, enfocar el objetivo; Esc cancela. Una responsabilidad
ya configurada debe poder probarse o pausarse directamente desde su fila. Los
errores de conexión deben ofrecer reconectar y conservar los datos escritos.

## Contrato mínimo de ejecución

- Manifiesto persistente y versionado: Bot/responsabilidad, propósito, fuente,
  ámbito, condición u horario, host, permisos, implementación efectiva y prueba.
- Cursor y recibos durables: registrar aceptación y trabajo pendiente antes de
  delegar. Distinguir duplicados de comentarios editados o eventos nuevos.
- Recuperar pendientes tras reinicio sin lanzar sesiones duplicadas. Los efectos
  externos requieren claves o recibos propios cuando el proveedor los permita;
  no prometer exactamente una ejecución de un efecto externo no idempotente.
- Backoff, límites de consultas y concurrencia de responsabilidades. Evitar bucles
  por respuestas del propio Bot, tormentas de eventos y reintentos ilimitados.
- Tratar comentarios, diffs y respuestas de MCP como datos no confiables; nunca
  convertirlos directamente en comandos, cambios de permisos o instrucciones de
  mayor autoridad. Verificar autenticidad y ámbito de los eventos.
- Leer, preparar review, publicar, hacer merge y desplegar son capacidades
  distintas. Un responsable puede preparar un resultado sin estar autorizado
  para publicarlo o aplicarlo.
- El host de ejecución conserva procesos, cursores, credenciales y comprobaciones.
  Una desconexión SSH es `unverifiable`, no evidencia de que el trabajo terminó.
  Mostrar dónde vive la vigilancia y si depende de mantener Drogon abierto.
- El Bot mantiene los vínculos evento → responsabilidad → sesión → evidencia.
  Delegar no cierra la responsabilidad: debe leer resultados, comprobar criterios,
  seguir o escalar y comunicar el desenlace sin inventar éxito.
- Medir tokens reportados por intento del coordinador y de los trabajadores sin
  duplicar contadores padre/hijo. Consumo desconocido no es cero. No añadir
  `inference_budget`; los límites del experimento siguen siendo externos.

## Reutilización y estado comprobado

El contrato actual distingue responsabilidades `reactive` y `scheduled`, pero
el disparador reactivo solo contiene un nombre de evento. La creación en
`src/main/bots/bot-service.ts` lo guarda; esa ruta no instala un listener. La
ejecución manual reactiva exige un adaptador de eventos conectado y falla si
se intenta usarla como si fuera una automation. Por eso la captura no demuestra
que las menciones estén siendo vigiladas.

Las responsabilidades programadas ya delegan al scheduler existente. Conservar
esa integración, `bot-automation-dispatch-context.ts`, la identidad y memoria del
Bot, y extender el contrato de historial; no crear sistemas paralelos. Revisar
el CLI y las skills oficiales de Orca/orchestration antes de implementar sesiones
delegadas. Aislar adaptadores específicos de GitHub/GitLab y soportar folder
workspaces, git worktrees y hosts mixtos sin asumir un repositorio local.

Mentu organiza trabajo repetible, condiciones y evidencia; no necesita ser dueño
de los conectores de eventos de Drogon. Si falta una capacidad reutilizable de
Mentu, justificarla con reproducción y pruebas y seguir la vía upstream aprobada:
PR en inglés, revisión local fijada y probada, sin esperar su merge ni fusionarlo
por nuestra cuenta. Usar `writing-recipes` y `reading-run-records` para una futura
recipe de esta fase; este documento no sustituye esa recipe.

## Pruebas necesarias para darlo por usable

1. **Sin modelos:** eventos válidos, fuera de ámbito, falsos, duplicados y editados;
   ausencia de eventos; reinicio entre aceptación y delegación; desconexión, cursor,
   errores de credenciales, pausa, colas y límites del proveedor. Cero llamadas al
   modelo durante la vigilancia reactiva sin coincidencias.
2. **Generación:** una instrucción natural produce un manifiesto y pruebas;
   la UI muestra la implementación que realmente se ejecuta. Detectar drift entre
   script probado y script activo. Un fallo de prueba impide activación.
3. **Delegación real en Spark:** una mención de prueba crea una única sesión de
   trabajo con el harness y las skills elegidos; el Bot recoge el resultado y la
   evidencia. Probar fallo, recuperación y reemplazo de sesión conservando identidad.
4. **Proactividad real en Spark:** fixture de entregas y servicio sano/degradado;
   el horario dispara análisis, el Bot delega una investigación cuando corresponde
   y no crea trabajo o avisos innecesarios cuando no hay cambios relevantes.
5. **Interfaz Electron/CDP:** configuración sin scripts manuales, prueba/activación,
   pausa, detalle de código y sesiones, errores recuperables, ambos temas, teclado,
   ventana estrecha y latencia remota. Un servicio no disponible debe verse como tal.

Todas las inferencias de estas pruebas deberán usar Pi/modelos locales de la
DGX Spark, sin fallback de pago. Los fixtures no publican reviews ni modifican
servicios reales. Conservar transcripciones, tokens reportados y verificaciones;
no confundir una propuesta, un mock o una prueba HTTP con el recorrido completo.
