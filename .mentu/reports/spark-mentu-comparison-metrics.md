# Comparación Spark: tiempos, intentos y trazabilidad

Suplemento determinista del 5 de septiembre de 2026. No se ejecutaron modelos,
se modificaron snapshots ni se repitió el experimento para producir este documento.
Los [resultados originales](spark-mentu-comparison/results.md) siguen intactos:
**ambos fallaron**, 20/44 tests, cero reparaciones. No hay ganador de calidad.

## Medidas observadas

| Medida                                                  |               Pi con Mentu |               Pi solo |
| ------------------------------------------------------- | -------------------------: | --------------------: |
| Tiempo del recorrido completo Electron/CDP              |                  122,371 s |             123,611 s |
| Espera acumulada de solicitudes Spark                   |                  104,323 s |             107,616 s |
| Tiempo restante del recorrido                           |                   18,048 s |              15,995 s |
| Duración del proceso de trabajo                         | 106 s, reloj del run Mentu | 108,396 s, proceso Pi |
| Invocaciones del agente                                 |                          1 |                     1 |
| Solicitudes de inferencia                               |                          7 |                     7 |
| Llamadas de herramienta con resultado observado         |                         19 |                    19 |
| Ejecuciones de tests visibles solicitadas por el agente |                          1 |                     1 |
| Ciclos de corrección de código                          |                          0 |                     0 |
| Reintentos de transporte o del runner                   |                          0 |                     0 |
| Uso de tokens reportado                                 |                     57.607 |                71.942 |
| Uso desconocido                                         |              0 solicitudes |         0 solicitudes |
| Archivos de solución modificados                        |                          0 |                     0 |
| PLAN.md / DELIVERY.md entregados                        |                    No / No |               No / No |

«Espera Spark» es la suma de `finishedAt - admittedAt` en los siete recibos
por condición. Incluye red, cola y generación; **no es tiempo puro de GPU**.
La concurrencia fue uno. «Tiempo restante» resta esa suma de `durationMs` del
recorrido: incluye arranque, UI, herramientas, capturas y cierre. No permite
aislar el coste de CPU de Mentu ni atribuirle la diferencia entre condiciones.
El run Mentu tiene timestamps con resolución de un segundo; su paso `analyze`
registra 105 segundos. No se equipara esa precisión a la del proceso Pi.

Los 19 resultados de herramientas se cuentan por `tool_call_id` único entre
los mensajes de las solicitudes registradas, no sumando las copias de contexto
en cada turno. Ambos agentes ejecutaron los tests visibles una vez; ninguno
escribió una reparación. Mentu corrigió dos rutas de lectura mal escritas,
lo que no se cuenta como autocorrección de código ni como reintento del runner.

## Qué aporta la evidencia, y qué no

- Con Mentu: run ID `run_D897CBD8D51242B6A90E01E3120F5EFE`, admisión, plan de
  ejecución, estado, eventos y un intento fallido de `analyze`. Los pasos
  `repair`, `verify` y `deliver` quedaron pendientes, sin intentos. El fallo no
  se convirtió en éxito por cerrar el proceso. El stdout del adaptador quedó
  vacío porque no hubo respuesta final; la traza de herramientas se conserva
  en el transporte externo, no se atribuye al stdout nativo de Mentu.
- Sin Mentu: stdout JSONL de Pi, invocación, resultado de proceso y los mismos
  recibos de transporte. Exit 0 con finalización `length` fue rechazado por el
  evaluador. No hay un run de Mentu inventado para esta condición.
- Recuperación de un paso: no se ejercitó dentro de este piloto. Sí se probó
  aparte en la aceptación determinista real, conservando el mismo run y el
  primer fallo. No se extrapola ese resultado a calidad de reparación.
- No se midió tiempo puro de modelo/GPU o CPU del runner. Esta limitación de
  instrumentación se conserva explícita; los tiempos de pared no la sustituyen.

## Fuentes reproducibles

Todos los tiempos y contadores se derivan del intento congelado
`run/attempt-1788609300370-c2a93df2-a1ab-4b18-aec8-3a82820b8542` bajo
`.mentu/reports/spark-mentu-comparison/`:

- `manifest.json`: dos comandos Playwright, en el orden congelado Mentu/Pi;
  `commands[].durationMs`, `inference.armSnapshots.*.receipts` y uso reportado.
- `mentu-exchanges.jsonl` y `baseline-exchanges.jsonl`: mensajes enviados,
  identificadores de herramientas y sus resultados, sin exponer aquí razonamiento.
- `mentu-result.json` y `baseline-result.json`: una invocación por condición,
  `solverSucceeded: false`, digest final idéntico al fixture roto.
- `mentu/run_D897CBD8D51242B6A90E01E3120F5EFE/run.json` y `state.json`: tiempos,
  intento fallido y pasos pendientes, sin inferir completitud de la UI.
- `baseline/pi-process-result.json` y `baseline/pi.stdout.jsonl`: duración,
  llamadas y finalización incompleta del proceso Pi.

El código evaluado fue `0e3bd7764480a1a65b3be9dee5619b85fc565883`; la
auditoría histórica final pasó con cero inferencia en
`historical/attempt-1788612502676-01b08e56-795e-4aca-9585-37201d9ce9ea/verification.json`.
El aviso ambiguo de la captura histórica («Mentu Recipes unavailable») se
corrigió después en `c539fe2d4` y se probó en la aceptación actual; la captura
original no se retocó. Esto no cambia las puntuaciones del experimento.
