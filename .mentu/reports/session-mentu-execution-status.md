# Mentu en sesión: mejoras upstream aprobadas y en implementación

Estado: **IN PROGRESS — autorización upstream concedida**.

El usuario aprobó explícitamente los PRs, su redacción en inglés y la revisión
local fijada. Se creó el fork `clioo/mentu-recipes`; la base upstream
`0e9f3d6c04597babb9c4543f92eeee4228662f27` pasa sus 42 pruebas. Ya está abierto
el [PR de aprobación y recuperación](https://github.com/mentu-ai/mentu-recipes/pull/8),
con 60 pruebas locales pasando, y el [PR de Pi y límites](https://github.com/mentu-ai/mentu-recipes/pull/9)
con 56 pruebas. La revisión combinada instalada de forma aislada pasa 76 pruebas;
las cinco carencias upstream están resueltas para continuar la implementación.
Eso no completa la UI ni su aceptación. La evaluación que sigue documenta
el punto en que se detuvo la primera ejecución, no una nueva solicitud de permiso.

La aprobación del usuario permitió ejecutar la recipe real en un worktree
aislado. El chequeo inicial pasó y la evaluación upstream terminó con cinco
propuestas pendientes. No se ejecutaron los ocho pasos posteriores: todavía
no hay implementación nueva de la sesión, pruebas funcionales ni comparación
con modelos locales. No se hizo inferencia en Spark durante esta ejecución.

## Decisión propuesta

Se agrupan las mejoras en dos PRs en `mentu-ai/mentu-recipes`, con contratos
aditivos y pruebas. Aprobación y recuperación se revisan juntas porque una
reanudación no puede eludir la garantía de ejecución aprobada:

| Entrega | Alcance | Criterio principal |
| --- | --- | --- |
| Aprobación, ejecución única y recuperación | Plan resuelto ligado a la aprobación; idempotencia, huellas e identidad padre/hijo. | Un cambio invalida la aprobación; repetir o reanudar no duplica trabajo completado. |
| Pi y límites verificables | Adaptador explícito de Pi, proveedor/modelo exactos y presupuestos compartidos. | Cada petición real queda acotada antes de enviarse; sin fallback a nube. |

Recomiendo mantener compatible la ejecución legacy y usar el nuevo modo
controlado en Drogon. No añadir el Commitment Protocol, un ledger, un segundo
scheduler ni nuevos servicios remotos como parte de estos cambios.

La nueva autorización incluye implementar y abrir esos PRs, y probar una
revisión local fijada antes de retomar Drogon. El informe estructurado se
actualizará únicamente cuando existan cambios integrados y pruebas reales.

## Precisiones de la revisión del informe

- El adaptador de Pi necesita políticas configurables: lectura para el smoke
  test, y edición/herramientas autorizadas para reparar el fixture comparativo.
  Una primera versión exclusivamente de lectura no completa el plan aprobado.
- Una invocación de Pi puede enviar varias solicitudes al modelo. El contador
  debe controlar cada solicitud real, no solo cada proceso, turno o paso de Mentu.
  Reintentos, procesos hijos y reanudaciones comparten el presupuesto persistente.
- El límite de salida debe traducirse al campo que soporte cada API/modelo;
  no se debe enviar indiscriminadamente `max_output_tokens` a Chat Completions.
  Las pruebas deben comprobar el cuerpo efectivo y el límite del proveedor.
- La huella aprobada debe corresponder a las entradas congeladas que realmente
  se ejecutan; releer prompts mutables después de comprobar la huella deja una
  carrera. No se presenta esto como autenticación criptográfica ni sandbox de SO.
- La serialización debe proteger escrituras en el mismo workspace incluso entre
  sesiones distintas. La clave de deduplicación y el bloqueo de escrituras cumplen
  funciones diferentes; no se bloquean otros repositorios sin necesidad.
- Los estados `live`, `unverifiable`, `exited` son el contrato de host de Drogon,
  no una capacidad remota ya implementada por el runner público de Mentu.
  El runner instalado es macOS; rutas no soportadas deben seguir no disponibles.
- El usuario amplió expresamente los presupuestos: 16 solicitudes para
  aceptación y hasta 128 por condición para la comparación posterior. Siguen
  separados e iguales entre condiciones; no cambian después de ver resultados.

## Evidencia revisada

- [Evaluación detallada](session-mentu-upstream.md) y
  [registro estructurado](session-mentu-upstream.json): cinco carencias pendientes.
- [Run real](../runs/run_20260904200537_7FFF4D25/run.json),
  [estado de pasos](../runs/run_20260904200537_7FFF4D25/state.json) y
  [eventos](../runs/run_20260904200537_7FFF4D25/events.jsonl).
- Preflight: `success`. Evaluación: proceso con salida cero, pero sin palabra
  de finalización porque quedaban decisiones pendientes. El runner registra
  `failed`; no es un éxito funcional ni un fallo de Spark.
- Ocho pasos posteriores sin iniciar; ningún archivo fuera del límite declarado
  en la evaluación y ninguna cuarentena. No hubo reintento del paso.
- Ambas recipes pasaron `check` y `doctor --strict`; eso valida el contrato,
  no la implementación. Los informes se conservan sin alterar los run records.
- Los avisos de autenticación de conectores ajenos a esta tarea no fueron la
  causa del bloqueo; no se cambiaron sus permisos ni configuraciones.

El runner informó 4.914.024 tokens de entrada y 45.217 de salida para el paso
Codex de evaluación. Son contadores del runner, no una factura ni tokens únicos
de contexto; no permiten calcular coste o descuento por caché. Esta fase usa la
cuenta Codex autorizada para implementación. El consumo de Spark en esta fase
es cero y no constituye aún evidencia del experimento con/sin Mentu.

El checkout original permanece fuera de esta ejecución. El snapshot inicial
conservó sus 33 archivos pendientes; los nuevos informes viven en el worktree
de implementación. No se hizo stash, descarte, publicación, instalación ni merge
en la carpeta original.
