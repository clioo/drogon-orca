# Preparación offline de la comparación v2 (Sonnet, developer)

Fecha: 2026-09-05. Alcance: preparación estática y de código únicamente. Esta
sesión no hizo llamadas de red ni de modelo, no lanzó Electron, no reconstruyó
ni reinstaló nada, y no ejecutó ningún brazo del experimento (baseline ni
Mentu). Toda inferencia real del experimento sigue siendo exclusivamente Pi +
DGX Spark; esta tarea es trabajo de developer (Claude Sonnet), no inferencia
de experimento.

## Por qué existe v2

El piloto v1, ya ejecutado y verificado (`.mentu/reports/spark-mentu-comparison/results.md`),
no muestra que Mentu carezca de valor: ambos brazos agotaron los 8.192 tokens
de salida del perfil `writePiProfile` compartido y terminaron en
`finish_reason: length` con `reasoning: false` fijo, sin producir una entrega.
Esto es evidencia retenida de una generación truncada, no una comparación de
calidad completada. `run_20260904200537_7FFF4D25` (recipe 70, padre) está
completo y no debe reanudarse; v2 es un experimento nuevo y explícito, no una
corrección de ese run.

## Qué se preparó

- `config/scripts/drogon-spark-mentu-comparison/policy.mjs`: añade
  `COMPARISON_GENERATION_PROFILE_V2` (modelo `qwen3.6-35b-a3b-nvfp4-fast`,
  `contextWindow: 131072` observado del catálogo, `maxOutputTokens: 32768`,
  `reasoning: true`, `thinkingFormat: 'qwen-chat-template'`, `thinkingCli: 'off'`)
  como literales propios del experimento, sin importar las constantes del
  módulo de preflight de generación: si ese módulo cambia sus valores por
  defecto para otro propósito, este policy no debe arrastrarse con él.
  También añade `COMPARISON_PINNED_RUNTIME_V2` (`pi: '0.84.1'`,
  `mentu: '0.4.0'`, `runtimeRevision: 'b72a1203d46c1d930be1aead65388ddfbe9a8fc4'`,
  `runtimeSha256` del ejecutable `mentu-recipes` pineado) porque v2 reutiliza
  el mismo entorno local exacto que el v1 ya ejecutado; solo cambia el perfil
  de generación, no el entorno. `COMPARISON_POLICY_V2` (`schemaVersion: 2`)
  conserva sin cambios los mismos controles externos del experimento que v1:
  128 solicitudes/brazo, 257 totales, 1 concurrente, 0 reintentos, 90
  minutos/brazo y los mismos techos de bytes de entrada/acumulados.
  `assertComparisonPolicy` ahora despacha por `schemaVersion`: v1 se valida
  exactamente como antes (evidencia vieja sigue aceptándose bajo su esquema
  original); v2 valida además que el perfil de generación y la identidad de
  runtime pineada coincidan exactamente con lo congelado. Un `schemaVersion`
  desconocido lanza error explícito. `comparisonReportRoot(policy)` separa
  la raíz de evidencia: `.mentu/reports/spark-mentu-comparison/` para v1 sin
  cambios, `.mentu/reports/spark-mentu-comparison-v2/` para v2.
- `config/scripts/drogon-spark-mentu-comparison/generation-profile.mjs`
  (nuevo): perfil privado de Pi para v2. Reutiliza
  `buildSparkGenerationModelsConfig` del generador de preflight de generación
  (`drogon-spark-generation-preflight.mjs`, solo importado, sin editar) en vez
  de adivinar un campo privado o tocar el `writePiProfile` compartido (que
  sigue sin control explícito de Qwen y sin cambios). Rechaza cualquier perfil
  que no coincida exactamente con `COMPARISON_GENERATION_PROFILE_V2`.
- `fairness.mjs`, `arm-execution.mjs`, `drogon-spark-mentu-comparison.mjs`:
  `policy` pasa a ser un parámetro explícito en `prepareComparison`,
  `verifyPrepared`, `runComparisonArm`, `providerRecipe`, `runComparison`,
  `reportComparison` y `verifyComparison`, todos con default `COMPARISON_POLICY`
  (v1) para no cambiar el comportamiento de la recipe `drogon-80-spark-mentu-comparison`
  ya aprobada. `runComparisonArm` elige `writeComparisonGenerationProfile`
  cuando `policy.generationProfile` existe (v2) y conserva `writePiProfile`
  en caso contrario (v1); también graba `runtime: { revision, sha256 }` por
  brazo. El CLI raíz acepta `--policy-version 2`. `verifyComparison` mantiene
  el anclaje exacto a las versiones de Pi/Mentu observadas en el v1 completado
  (`0.84.1`/`0.4.0`) cuando `policy.schemaVersion === 1`; para v2 exige la
  identidad pineada completa y exacta (`pi`, `mentu`, `runtimeRevision`,
  `runtimeSha256`) tanto en `exactVersions` del manifest de ejecución como en
  cada brazo por separado — un string no vacío ya no basta, corregido tras
  revisión del coordinador (ver más abajo).
- `.mentu/recipes/drogon-81-spark-mentu-comparison-v2.json` (nuevo): recipe
  real de Mentu (no simulada), estructura idéntica a `drogon-80-spark-mentu-comparison`
  (prepare/run/report → verify, mismos gates de aceptación de sesión, mismos
  `git_clean_outside` por raíz de evidencia), añadiendo `--policy-version 2`
  a cada invocación del CLI y apuntando a la raíz de evidencia v2. Validada
  con el binario pineado del checkout,
  `.mentu/runtime/b72a1203d46c1d930be1aead65388ddfbe9a8fc4/bin/mentu-recipes`
  (no `npx`, no `/opt/homebrew/bin`): `check` → OK; `doctor --strict` →
  score 100, sin hallazgos. La recipe v1 no se tocó.
- Tests: `config/scripts/drogon-spark-mentu-comparison-v2.test.mjs` (nuevo, 12
  casos) sin tocar los 11 casos existentes de
  `drogon-spark-mentu-comparison.test.mjs`. Ningún test abre red; `node --test`
  sobre ambos archivos: 23/23 en verde. Casos cubiertos: evidencia v1 vieja
  sigue aceptándose bajo su esquema original; perfil v2 es byte-idéntico
  para baseline y para Mentu (mismo escritor, misma llamada); configuración de
  modelo faltante o alterada se rechaza (`assertComparisonPolicy`,
  `writeComparisonGenerationProfile`); identidad de runtime pineada faltante o
  alterada se rechaza tanto a nivel de política (`assertComparisonPolicy`)
  como de manifest de ejecución y por brazo (`verifyComparison`, con Pi
  incorrecto, `runtimeRevision`/`runtimeSha256` incorrectos o ausentes);
  perfil/orden congelado alterado se rechaza (`verifyPrepared` con
  `expectedPolicy` cruzado v1/v2); la compuerta de aceptación de fuente
  (`assertAcceptanceEvidence`) no se tocó y sigue siendo obligatoria en ambas
  versiones; `run/report/verify` rechazan una versión de política desconocida
  antes de tocar disco o red; verificación estática de que el entrypoint y
  `arm-execution.mjs` no contienen un tercer brazo, un bucle de reintento ni
  un reseteo de presupuesto.

## Qué se reutilizó sin tocar (límite del coordinador)

- `writePiProfile`, `buildPiChildEnvironment`, `writePiLauncher`,
  `validatePiProfileDirectory` (`pi-isolation.mjs`, genérico/compartido): sin
  cambios; v2 los evita para el perfil de modelo y solo reutiliza
  `validatePiProfileDirectory` de forma directa.
- `drogon-spark-generation-preflight.mjs` (módulo de prueba de generación,
  compuerta del coordinador): solo se importa su función constructora
  `buildSparkGenerationModelsConfig`, sin ninguna edición. Las constantes de
  ese módulo (`PRE_FLIGHT_CONTEXT_PREFERRED`, `PRE_FLIGHT_MAX_OUTPUT_TOKENS`)
  no se importan: v2 fija sus propios literales (131072/32768) en
  `policy.mjs` para no depender de valores que ese módulo pueda cambiar
  después por un motivo ajeno a este experimento.
- `assertAcceptanceEvidence`, `startCountedSparkProxy`, `startComparisonProxy`,
  `assertBudgetSnapshot`, `assertComparisonBudgetSnapshot`: sin cambios;
  `budget.mjs` y `transport.mjs` ya recibían `policy` como parámetro genérico,
  así que v2 los reutiliza sin ninguna edición.
- No se propuso ni se necesitó ninguna API compartida aditiva nueva: la
  reutilización existente (perfil de preflight + parámetros ya genéricos de
  budget/transport) fue suficiente.

## Revisión del coordinador, atendida

Tres mensajes del coordinador llegaron durante esta preparación (ver inbox
completo del run, `run_e41c5ec94083`):

1. *"Real generation preflight accepted; your task remains offline only"* — el
   coordinador corrió un preflight real (`run_20260905172550183_54afb996`,
   `.mentu/reports/spark-generation-preflight-live/`) confirmando que el
   perfil privado con `max_tokens: 32768`, `enable_thinking: false`,
   `preserve_thinking: true` y catálogo `131072` funciona de verdad en Spark.
   No cambia el alcance de esta tarea (sigue offline); no se ejecutó ningún
   brazo aquí como resultado. `preserve_thinking` lo añade el propio
   `buildSparkGenerationModelsConfig` reutilizado; no había que declararlo
   aparte.
2. *"Review: keep exact runtime pins for v2; non-empty versions are not
   enough"* — corregido: `COMPARISON_PINNED_RUNTIME_V2` fija los literales
   exactos (`0.84.1`/`0.4.0`/revisión/sha256 del ejecutable pineado),
   `assertComparisonPolicy` los valida byte a byte, `verifyComparison` exige
   la coincidencia exacta en `exactVersions` y en cada brazo (antes aceptaba
   cualquier string no vacío), y el perfil de generación quedó con literales
   propios en vez de reexportar constantes de otro módulo. Añadidas
   regresiones para versión incorrecta e identidad ausente.
3. *"Use pinned local Swift Mentu executable, not npx"* — el `mentu-recipes
   check`/`doctor --strict` original se corrió con `/opt/homebrew/bin/mentu-recipes`
   tras un intento fallido de `npx mentu-recipes` (404 de registro, sin
   consecuencia real ya que solo consultó npm, no instaló nada). Repetido con
   el binario pineado del checkout,
   `.mentu/runtime/b72a1203d46c1d930be1aead65388ddfbe9a8fc4/bin/mentu-recipes`;
   mismo resultado (check OK, doctor score 100).

## Límite conocido, no resuelto aquí

El arnés no confirma cómo el runtime nativo de Mentu traduce el paso de
generación del brazo Mentu a las banderas CLI de Pi (`--thinking off` está
confirmado solo para el brazo baseline directo en `runComparisonBaseline`).
Ambos brazos reciben el mismo `models.json`/`settings.json` congelados vía
`writeComparisonGenerationProfile`, así que el control de Qwen es igual para
los dos; pero verificar que el runtime de Mentu también pase `--thinking off`
(o equivalente) al ejecutar sus pasos es responsabilidad de Main durante la
ejecución real, no algo que esta preparación offline pueda confirmar sin
ejecutar el brazo Mentu.

## Orden de compuertas para la ejecución real (Main, después de esta revisión)

1. `assertComparisonPolicy(COMPARISON_POLICY_V2)` — perfil de generación
   congelado aceptado, cualquier alteración rechazada.
2. `assertAcceptanceEvidence` — aceptación de sesión vigente (fresca, PASSED
   determinística y en vivo), igual que v1, sin excepción para v2.
3. `prepareComparison({ policy: COMPARISON_POLICY_V2 })` — congela fixture,
   orden sorteado por bit criptográfico único y perfil de generación en el
   manifest, con hash de pre-registro, antes de cualquier inferencia.
4. `runComparison({ policy: COMPARISON_POLICY_V2 })` — ambos brazos una vez,
   en serie, cero reintentos automáticos; una falla del primer brazo no
   suprime al segundo (estructura de `try/catch` por brazo sin cambios).
5. `reportComparison` / `verifyComparison({ policy: COMPARISON_POLICY_V2 })` —
   evaluación determinista contra las 44 pruebas congeladas; tokens reales
   informados o explícitamente desconocidos, nunca estimados como reales.

## Pendiente

Ejecución real en Spark de ambos brazos v2 (`drogon-81-spark-mentu-comparison-v2`),
propiedad de Main tras revisión de este arnés. Esta preparación no adelanta
esa ejecución ni predetermina un ganador.
