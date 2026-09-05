# Mentu en sesión: estado de ejecución

Estado: **en progreso; tres pasos completados de diez**.
Autorización vigente en [el registro de aprobación](session-mentu-approval.md).

Run real: `run_20260904200537_7FFF4D25`.
Los registros originales de run/state/events no se modificaron manualmente.

- Preflight y evaluación upstream: `success`.
- Superficie de sesión, segundo intento: `success`, salida 0, verificación sin
  errores ni advertencias; commit `eae79c310dd6af6bd16aa7387881db6fbcee6c0f`.
  El registro declara 38 archivos, sin rutas inesperadas ni cuarentena.
- Ejecución autorizada, primer intento: detenido deliberadamente al inicio,
  salida 15 a los diez segundos, sin cambios de código. Se hizo para incorporar
  la nueva decisión de alcance y el runtime 0.4.0 antes de continuar.
- Preparación del harness, aceptación determinista, Pi/Spark, revisión, cierre
  y comparación: pendientes. No son funcionalidad ya validada.

El paso de superficie sobrevivió una interrupción de conectividad y terminó
normalmente. Su duración de reloj incluye esa pausa; no equivale a tiempo de
cómputo activo. Las comprobaciones de desarrollo del agente no sustituyen la
aceptación final con un build fresco y el recorrido real en Spark.

## Actualización upstream

PR #8 fue incorporado directamente por el mantenedor y publicado en 0.4.0,
con sus ajustes posteriores. PR #9 quedó rebasado, sin conflictos, limitado
al adaptador de Pi y tokens. PR #10 corrige el aviso de cuarentena sin cambiar
límites de escritura. No se hizo merge de PRs desde esta tarea.

La revisión combinada `35656eb84639711fbfbfa739661c3cab63e1cb91` pasa
82 pruebas, incluidas ocho con Pi real y proveedor HTTP simulado; hash/versión
están en [el lock](../mentu-runtime-lock.json). No hay `inference_budget` en
este runtime. La instrumentación comparativa sigue siendo parte de las pruebas,
no una capacidad pendiente de agregar al producto.

La aceptación completa y la comparación no han consumido inferencia todavía.
El checkout original permanece intacto; se preservaron sus 33 cambios en el
snapshot inicial del worktree exclusivo. No se usó stash ni descarte.
