# Mentu dentro de la sesión de Drogon

Estado: **aprobada y en progreso; preflight, evaluación y superficie completados**.
La autorización y el aislamiento del checkout constan en
[el registro de aprobación](../reports/session-mentu-approval.md).
El resultado real y los PRs están en
[el estado de ejecución](../reports/session-mentu-execution-status.md).

Recipe: `drogon-70-session-mentu-experience`. Es independiente de
`drogon-dev-day`, de su continuación y de la validación local anterior.
Crear o validar este JSON no autoriza ejecutarlo.

## Alcance aprobado

- Implementar Mentu dentro de la sesión, conservando la UI existente.
- Probar aprobación, ejecución, recuperación y evidencia reales con Pi y Spark.
- Después, ejecutar la comparación difícil con y sin Mentu: mismo modelo,
  tarea y presupuesto, sin inferencia de pago durante el experimento.
- La implementación usa Codex; la comparación y las pruebas con modelos usan Spark.
  No incluye rehacer Bots. Los PRs técnicos justificados en inglés y una revisión
  local fijada ya fueron aprobados; no se solicitan permisos repetidos para ello.

Ambas recipes están validadas. El worktree exclusivo conserva los cambios
originales y la superficie ya tiene un commit verificado; faltan ejecución
autorizada, harness y aceptación. Una expansión material del alcance requiere
discusión, no una nueva aprobación de decisiones ya autorizadas.

## Resultado esperado

Permanecer en la sesión actual y usar Mentu desde el panel derecho, junto a
Explorer, Agents, Source Control y Checks. El menú `+` abre el mismo flujo
en una pestaña nativa más amplia. No hay un segundo motor, formato o chat.

El Bot sigue siendo otra experiencia: conversación persistente, personalidad,
skills y harness elegido; sus automations y disparadores le pertenecen. Los
eventos se detectan con scripts deterministas, no con un modelo vigilando.
Construir ese subsistema de eventos o rehacer el chat de Bots queda fuera de
esta recipe. Pi es la ruta de aceptación local, no una restricción del producto
a un único harness.

La aclaración posterior de Bots como responsables que delegan en otras sesiones,
con triggers deterministas generados y visibles y análisis proactivo programado,
queda recogida en [la propuesta de responsabilidades](bot-responsibility-triggers.md).
Es una fase separada: documentarla no inicia vigilancia ni amplía esta recipe.

## Grafo propuesto

```mermaid
flowchart TD
  A[Confirmar aprobación y checkout limpio]
  U[Evaluar capacidades y mejoras upstream de Mentu]
  B[Panel Mentu y pestaña sobre el mismo estado]
  C[Aprobación y ejecución controlada]
  D[Preparar pruebas y adaptador de Pi]
  E[Validar interfaz, contratos y recuperación sin modelos]
  F[Probar el recorrido real con Pi y Spark]
  G[Revisar registros y capturas]
  H[Comprobar evidencia final]
  I[Comparar con y sin Mentu usando solo modelos de Spark]
  A --> U --> B --> C --> D --> E --> F --> G --> H --> I
```

Los pasos son seriales: el runner público comparte checkout y puede crear
commits. No hay aislamiento por paso. No ejecutar junto a otro agente que
escriba en el mismo checkout. No guardar, limpiar ni descartar cambios ajenos
para superar el preflight. Resolver primero la propiedad del workspace.

## Skills oficiales y fuentes

- [writing-recipes](https://github.com/mentu-ai/mentu-recipes/blob/main/plugins/mentu-recipes/skills/writing-recipes/SKILL.md): contratos, límites de escritura, dependencias, check y doctor estricto.
- [reading-run-records](https://github.com/mentu-ai/mentu-recipes/blob/main/plugins/mentu-recipes/skills/reading-run-records/SKILL.md): resultados por paso, verificación, advertencias, intentos y cuarentena.
- Mentu Navigator: localizar implementaciones y leer las fuentes antes de extenderlas.

Se usa la revisión 0.4.0 fijada en `.mentu/mentu-runtime-lock.json`, no el runner
global 0.3.0. Su implementación distingue
advertencias de errores: un resultado global `ok` puede contener
`warn_bookkeeping`. Los criterios obligatorios se comprueban con comandos
que fallan, no solo con búsquedas de texto o palabras de finalización.
Los registros de ejecución no se presentan como el Commitment Protocol.

## Evolucionar Mentu, no limitar el producto a la versión instalada

El maintainer de Drogon también participa como maintainer de Mentu. Una
limitación actual del runner no obliga a reducir la experiencia acordada ni
a reproducir esa capacidad dentro de Drogon. Primero se investiga; después se
conversa con el maintainer y se propone el cambio en el repositorio de Mentu
que realmente sea dueño de esa capacidad.

La evaluación upstream es un paso obligatorio antes de implementar. Revisa
aprobación ligada al contenido, ejecución única, resultados estructurados,
recuperación, integración de Pi y uso observable. Estas dependencias ya están
resueltas en la revisión fijada, con evidencia actualizada. El usuario retiró
expresamente `inference_budget`: no implementar un subsistema de presupuestos
en Mentu ni una UI de límites en Drogon. El experimento conserva controles
externos iguales para ambas condiciones y medición real por intento.

Para cada carencia, el agente presenta:

1. Qué experiencia o garantía está afectada y una reproducción o evidencia.
2. Qué corresponde a Drogon y qué es una capacidad reutilizable de Mentu.
3. Repositorio y cambio mínimo propuestos; alternativas y sus compromisos.
4. Pruebas, compatibilidad y cómo se integraría una revisión o versión concreta.
5. La decisión que necesita del maintainer antes de modificar/publicar upstream.

Una carencia pendiente pausa los pasos dependientes y queda documentada como
`needs-maintainer-decision`; no se disfraza de éxito, ni se borra el requisito.
La autorización posterior permite forks, PRs técnicos justificados en inglés
y una instalación local fijada para este objetivo, en checkouts separados y
con pruebas. No permite fusionar PRs, descartar datos ni ampliar materialmente
el objetivo sin discusión. La evidencia, no otro permiso técnico, habilita
continuar las dependencias ya aprobadas.

Un PR abierto no significa que la capacidad esté disponible. Para continuar,
registrar la decisión real y la versión/revisión integrada y probada. Una
revisión aún no publicada puede usarse solo si el maintainer lo aprueba
explícitamente, fijándola y comprobando compatibilidad. Un puente temporal en
Drogon requiere explicar sus límites, aprobación y criterio de retirada; no
es la elección automática frente a mejorar Mentu.

La evaluación queda en `.mentu/reports/session-mentu-upstream.md` y su registro
estructurado `.mentu/reports/session-mentu-upstream.json`. Las instrucciones de
cada paso reabren esa consulta si aparece una carencia nueva. Estos son
registros de decisión del proyecto, no un ledger formal ni una prueba
criptográfica de consentimiento.

## Contrato de experiencia

- Conservar el shell, tokens, tipografía, temas y componentes existentes.
- Panel compacto: Plan, Evidencias, fuente del contexto y configuración avanzada.
- `+ → Mentu` y «Abrir en pestaña» conservan selección, borrador, ejecución y foco.
- La asociación distingue workspace, sesión y recipe. Dos sesiones del mismo
  workspace no comparten un borrador accidentalmente; un reinicio conserva la asociación.
- Una sugerencia contextual es descartable y no roba el foco. Preparar un
  borrador con IA exige una acción del usuario o una política explícita previa.
  No hay vigilancia con inferencia, reintentos infinitos ni ejecución implícita.
- Antes de ejecutar: objetivo, pasos, fuentes, host, harness, proveedor y modelo
  efectivos por paso, permisos, comandos de verificación y límites reales.
- «Aprobar y ejecutar» valida la recipe y el entorno antes de iniciar procesos.
  La aprobación corresponde al contenido aprobado, incluidos prompts y recipes
  hijas resueltos; cambiarlo invalida la aprobación. El backend revalida para
  evitar que otro acceso eluda el control. No se promete un sandbox de SO.
- Mostrar ejecución, verificación y revisión humana como estados diferentes.
  No inferir éxito de una palabra del agente, un exit code aislado o una desconexión.
- Reintentar explica qué se repetirá y posibles efectos. Nada de ejecuciones
  duplicadas por doble clic, dos superficies o reconexión.
- Distinguir `live`, `unverifiable`, `exited` para ejecución remota. Un host o
  backend no soportado se muestra como no disponible, sin ejecutarlo localmente.
- Compatibilidad con folder workspaces, git worktrees y versiones remotas mixtas.

## Implementación y pruebas: rutas diferentes

La implementación usa el backend Codex instalado, como las recipes existentes.
Eso puede consumir la cuenta configurada de Codex. Las pruebas del producto
que requieren inferencia usan exclusivamente Pi en el Mac y el modelo local
en la DGX Spark; no se sustituyen por Codex, Claude u otro proveedor de pago.

La revisión fijada declara un adaptador nativo `pi` probado con Pi real y
proveedores HTTP deterministas. No sustituirlo por un puente `shell` ni llamar
Pi a una petición HTTP sin el agente. Usar su perfil explícito y contadores
de uso por invocación; consumo desconocido no equivale a cero. No sumar un
registro padre y sus hijos o intentos repetidos como tokens únicos.

## Aceptación obligatoria

### Sin inferencia

Pruebas unitarias, typecheck, calidad y Electron/Playwright CDP. Deben probar:
accesos lateral y `+`, estado compartido sin duplicar la ejecución, aislamiento
entre sesiones, reload/reinicio, temas claro/oscuro, teclado, tamaños estrechos,
unknown JSON fields, ciclos, runtime ausente, aprobación inválida tras edición,
overrides de proveedor por paso, doble clic, cuarentena y advertencias.

Incluir un fallo controlado de verificación y recuperación de ese paso con el
runner real y comandos deterministas. Las pruebas de host remoto desconectado,
eventos repetidos y concurrencia se simulan sin enviar solicitudes a Spark.
No marcar estas pruebas como validación de un modelo real.

### Con Pi y Spark reales

- Usar la configuración local existente, sin copiar claves al repositorio ni
  cambiar el proveedor global del usuario.
- Confirmar salud, catálogo de modelos y coincidencia exacta de `id`, no una
  coincidencia de texto. Modelo previsto: `qwen3.6-35b-a3b-nvfp4-fast`.
- Una petición breve de chat, una comprobación breve de Pi y un único recorrido
  desde la UI aprobando una recipe real que invoque Pi. Ese último caso debe
  ejercitar una herramienta de solo lectura sobre un fixture pequeño.
- Verificar el artefacto resultante de forma determinista y mostrar su run ID
  real en panel y pestaña. No falsear el harness ni sustituir el último caso por
  mocks, contratos o una llamada de chat independiente.
- Límite total: 16 solicitudes de inferencia como máximo, una concurrente,
  cero reintentos automáticos, hasta 2.048 tokens de salida por solicitud y
  entrada acotada a 64 KiB por solicitud / 1 MiB acumulado. Tiempo máximo del
  conjunto: veinte minutos. Ampliación autorizada en el registro de aprobación.
  El límite de salida no es un presupuesto total de tokens; registrar consumo
  solo cuando el proveedor lo informe. Usar fixture mínimo y desactivar
  razonamiento adicional cuando el backend realmente lo soporte.
- Contar y hacer cumplir esos límites en la ruta real de prueba. Si no se puede
  observar o limitar una ruta, bloquearla; no afirmar que está protegida.
  Son controles del harness externo de pruebas, no `inference_budget` del
  producto. Capturar cada solicitud/intento con la misma instrumentación que
  se usará en ambos brazos del experimento, sin credenciales de otros proveedores.
- Si falla salud, autenticación, catálogo, chat o Pi: registrar bloqueo y detener
  las inferencias. Nada de fallback a nube ni recuperación exploratoria automática.
- Se permite el consumo amplio autorizado, sin obligación de agotarlo.
  Contexto máximo, benchmark fuera de la comparación aprobada, carga, stress,
  concurrencia de modelos y tormentas de reintentos: `SKIPPED_LOCAL_SPARK`.

### Evidencia de cierre

Capturas antes/después, comandos y exit codes, resultados por prueba, versión
del runner/Pi, modelo exacto, ruta de ejecución, IDs y rutas reales de los runs,
verificaciones, advertencias y cuarentena. No registrar claves o prompts privados.
Manifest determinista con digest del código probado y de los artefactos; rechazar
evidencia anterior, incompleta, con pruebas omitidas o que no corresponda al build.
Cambios posteriores solo en documentación no invalidan el digest del producto.

El resumen final debe distinguir PASSED, FAILED, BLOCKED y SKIPPED_LOCAL_SPARK.
No declarar «listo para usar» si falta la prueba real de UI con Pi, la recuperación
o una verificación obligatoria. Un reporte escrito por un agente no reemplaza las pruebas.

## Aprobación de ejecución

Después de la aceptación funcional se ejecuta la comparación difícil solicitada
por el usuario, descrita en [el plan comparativo](spark-mentu-comparison.md).
Es una fase distinta, con presupuesto mayor pero acotado e igual por brazo;
no aumenta los límites del smoke test ni requiere que Mentu obtenga mejor
puntuación para considerar válido el experimento. Toda inferencia de ambos
brazos se queda en Spark. La preparación de su harness es parte del paso D.

Antes de lanzar, revisar este plan y el JSON, guardar los cambios en un checkout
limpio y exclusivo, y obtener autorización explícita. El guard exige además la
variable `DROGON_MENTU_SESSION_APPROVED=yes`, suministrada solo después de esa
autorización; no es un mecanismo criptográfico ni sustituye el consentimiento.
No ejecutar la recipe desde la conversación que solo solicita su creación.

## Validación de la propuesta

- `mentu-recipes check drogon-70-session-mentu-experience`: correcto; diez pasos.
- `mentu-recipes doctor drogon-70-session-mentu-experience --strict`: sin hallazgos.
- `mentu-recipes check drogon-80-spark-mentu-comparison`: correcto; tres pasos.
- `mentu-recipes doctor drogon-80-spark-mentu-comparison --strict`: sin hallazgos.
- La validación inicial fue de autoría. Después se resolvieron las dependencias
  upstream y se completó la superficie de sesión, commit `eae79c310`. El paso
  siguiente fue pausado al inicio para migrar al runtime reducido y retomará
  la ejecución autorizada. La aceptación final y la comparación siguen pendientes.
