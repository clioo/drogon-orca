# Mentu en sesión: estado de ejecución

Estado al 2026-09-05 12:48:31 UTC: **recipe completada; diez pasos finalizados**.
Autorización vigente en [el registro de aprobación](session-mentu-approval.md).

El run `run_20260904200537_7FFF4D25` terminó con `outcome: ok`. Los últimos
resultados de los diez pasos tienen salida 0 y verificaciones sin errores ni
advertencias. Se conservan los intentos anteriores fallidos y los resultados
`warn_bookkeeping: no changes`; no se reescribió el historial del runner.

- Aceptación fresca: 83 tests Node, 124 Vitest y dos recorridos Electron;
  recuperación explícita, persistencia e identidad compartida verificadas.
- Recorrido real Drogon → Mentu → Pi → Spark: aprobado desde la UI y verificado;
  cuatro solicitudes, 3.039 tokens reportados y cero fallback/reintentos.
- Comparación difícil: finalizada con ambos resultados fallidos, 20/44 tests y
  ninguna reparación; 129.549 tokens exclusivamente en Spark. La auditoría final
  reutilizó el experimento congelado sin volver a inferir.
- Runtime local actual: `b72a1203d46c1d930be1aead65388ddfbe9a8fc4`, Mentu 0.4.0,
  Pi 0.84.1. Incorpora los PRs autorizados localmente sin esperar su merge.
- Quedan separados: app empaquetada/instalada, aceptación de otras plataformas,
  decisiones upstream y revisión independiente. Los triggers de Bots siguen
  siendo propuesta, no scripts activos.

Evidencia vigente: [revisión de cierre](session-mentu-readiness.md) y
[métricas comparativas](spark-mentu-comparison-metrics.md). Este cierre prevalece
sobre los estados históricos pendientes de los planes y checkpoints siguientes.

## Historial de checkpoints anteriores al cierre

El resto de este documento conserva el estado observado durante el desarrollo;
sus palabras «pendiente» o «no ha consumido inferencia» no describen el estado actual.

Entrega posterior: se instaló una vista previa independiente, sin reemplazar
Orca. Compilación, firma y Mentu fijado verificados; su arranque visual está
bloqueado en el Llavero de macOS. Todavía no está aceptada como lista para usar.
Véase [el checkpoint del paquete](mentu-local-preview-delivery.md).

Run real: `run_20260904200537_7FFF4D25`.
Los registros originales de run/state/events no se modificaron manualmente.

- Preflight y evaluación upstream: `success`.
- Superficie de sesión, segundo intento: `success`, salida 0, verificación sin
  errores ni advertencias; commit `eae79c310dd6af6bd16aa7387881db6fbcee6c0f`.
  El registro declara 38 archivos, sin rutas inesperadas ni cuarentena.
- Ejecución autorizada, primer intento: detenido deliberadamente al inicio,
  salida 15 a los diez segundos, sin cambios de código. Se hizo para incorporar
  la nueva decisión de alcance y el runtime 0.4.0 antes de continuar.
- Ejecución autorizada, segundo intento: detenido deliberadamente a las
  06:13:22 UTC del 5 de septiembre, salida 15 tras 50m04s. Los procesos propios
  fueron confirmados terminados antes de intervenir. Se preservó todo el borrador;
  no hubo restauración ni edición manual de run/state/events. El evento 63 registra
  `config/electron-builder.config.cjs` fuera del límite original; se conserva y se
  declara expresamente para el siguiente intento, sin ocultar el registro anterior.
- Ejecución autorizada, tercer intento: `success`, salida 0, verificación sin
  hallazgos; commit `2485042a20e6`. Su agente reportó 132 pruebas enfocadas.
- Preparación del harness, primer intento: detenido al inicio a las 07:08:40 UTC
  para corregir la cancelación de Mentu/Pi antes de continuar. Salida 15, sin cambios.
- Aceptación determinista, Pi/Spark, revisión, cierre y comparación: pendientes.
  No son funcionalidad ya validada.

El paso de superficie sobrevivió una interrupción de conectividad y terminó
normalmente. Su duración de reloj incluye esa pausa; no equivale a tiempo de
cómputo activo. Las comprobaciones de desarrollo del agente no sustituyen la
aceptación final con un build fresco y el recorrido real en Spark.

## Correcciones del coordinador antes del tercer intento

Las primeras pruebas independientes con el CLI fijado reprodujeron incompatibilidades
del borrador que los mocks no mostraban. Quedaron corregidas las rutas de prompts
de `.mentu/prompts`, los proveedores con `api: pi`, los planes hijos recursivos,
las claves nuevas para nuevas ejecuciones y la vinculación de aprobación a bytes
reales de skills/perfil e identidades de Pi/Node. Un hash enviado por el cliente
no sustituye esas comprobaciones.

Además, seis pruebas fallaron antes de corregir el gate de doctor: un proceso
estricto fallido podía volverse warning y un informe inválido podía aparecer como
success. Ahora bloquean, incluso con el CLI real. Se limitó el tiempo de validación,
se propagó la cancelación a la revalidación y un registro anterior exitoso ya no
reemplaza el fallo o la falta de salida del proceso actual. Una nueva revisión
lee cambios sin exigir un intento fallido para invalidar la caché.

Verificación del checkpoint del 5 de septiembre, sin inferencia:

- 60 pruebas enfocadas, ocho archivos, cero fallos; incluye ocho casos que realmente
  ejecutaron el Mentu fijado, no pruebas omitidas ni modelos simulados presentados
  como Spark. El recorrido shell exige salida 0, evidencia y warning de folder.
- Typecheck Node y web: correctos; se corrigió el import omitido en la carga de sesión.
- Calidad, calidad con tipos y React Doctor: cero hallazgos nuevos en 47 archivos
  respecto de `67744ac112fb`; formato y `git diff --check` correctos.
- Empaquetado ejecutable, Electron/CDP y recorrido live: todavía pendientes. La
  recipe conserva esos requisitos; los tests de servicio no prueban la UI.

El tercer intento finalizó el código preparado y el empaquetado del runtime.
La propuesta de responsabilidades de Bots permanece como documento separado,
sin activar vigilancia.

## Actualización upstream

PR #8 fue incorporado directamente por el mantenedor y publicado en 0.4.0,
con sus ajustes posteriores. PR #9 quedó rebasado, sin conflictos, limitado
al adaptador de Pi y tokens. PR #10 corrige el aviso de cuarentena sin cambiar
límites de escritura. No se hizo merge de PRs desde esta tarea.

PR #11 corrige la propagación cooperativa de cancelación a los procesos de
agentes. La revisión combinada `8b0f3fedfea72bd553916b64e259c0be574c44c9` pasa
86 pruebas, incluidas ocho con Pi real y proveedor HTTP simulado; hash/versión
están en [el lock](../mentu-runtime-lock.json). No hay `inference_budget` en
este runtime. La instrumentación comparativa sigue siendo parte de las pruebas,
no una capacidad pendiente de agregar al producto.

La prueba del coordinador con el mecanismo real de cancelación de Drogon y el
Mentu de distribución pasó: Pi y su herramienta se detienen, no hace falta
limpieza manual y se conserva un intento fallido. Los casos de reanudación
explícita pasan en desarrollo y distribución. Véase
[la evidencia de cancelación](upstream-cancellation-validation.md).

Después de fijar el nuevo runtime, 55 pruebas de servicio/UI y siete de
empaquetado pasaron independientemente. El primer intento de lanzar el test de
empaquetado usó por error el runner de Node; se corrigió a Vitest, sin modificar
el test ni omitirlo. Calidad incremental: cero hallazgos nuevos.

La aceptación completa y la comparación no han consumido inferencia todavía.
El checkout original permanece intacto; se preservaron sus 33 cambios en el
snapshot inicial del worktree exclusivo. No se usó stash ni descarte.
