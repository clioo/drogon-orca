# Comparación local: con Mentu y sin Mentu

Estado: **aprobado; no ejecutado**. El usuario solicitó ejecutar esta comparación
después de completar y verificar la integración de Mentu en la sesión. No se
adelanta a esa dependencia. La aprobación y ampliación de presupuesto están
registradas en `.mentu/reports/session-mentu-approval.md`. Recipe independiente:
`drogon-80-spark-mentu-comparison`, también enlazada al final de la recipe 70.

## Pregunta

¿Qué cambia en calidad, recuperación, trazabilidad y esfuerzo cuando el mismo
Pi y modelo local resuelven una tarea difícil con y sin el runner de Mentu?
No se presupone que Mentu gane. Es un piloto de una tarea y una ejecución por
condición, no evidencia estadística de superioridad general.

Toda inferencia del experimento (planificación, programación y cualquier
autocorrección) va exclusivamente a la DGX Spark. Ningún brazo, resumen o juez
usa Codex, Claude ni otro modelo de pago. Pi, Mentu y los verificadores corren
en el Mac como clientes del servidor local de modelos; esto no significa que
el runner Swift se ejecute en la Spark. Evaluación y reporte son deterministas.

## Tarea difícil: reparar un procesador de eventos de reviews

Un repositorio sintético de aproximadamente doce módulos ESM de Node, sin
dependencias externas, representa la recepción de eventos y los trabajos de
review de un Bot. No contacta GitHub ni publica comentarios. Incluye diez
defectos sembrados que interactúan entre módulos:

- Entrega duplicada y eventos fuera de orden sin duplicar trabajos.
- Separación correcta entre repositorios y actores, sin deduplicación cruzada.
- Arrendamientos de trabajos, reintentos acotados y cancelación.
- Un resultado tardío no revive un trabajo cancelado ni sobreescribe uno nuevo.
- Recuperación tras reinicio y escritura interrumpida sin perder eventos válidos.
- Desconexión remota marcada como no verificable, no como proceso terminado.
- Un resultado fallido no se muestra como revisión completada.
- Persistencia y resultados públicos compatibles con el contrato existente.

La dificultad viene de mantener esas invariantes simultáneamente, no de llenar
el contexto o saturar la máquina. Reloj falso y secuencias de eventos controladas;
las simulaciones de duplicados no son carga ni concurrencia sobre el modelo.

Antes de inferencia se congela el fixture, el brief, la solución de referencia,
doce tests visibles y treinta y dos tests reservados. La referencia debe pasar
todos; el fixture roto debe fallar los casos previstos y los tests deben detectar
cada defecto sembrado. Si el diseño no cumple eso, falla la preparación sin
consumir Spark. No cambiar pruebas, requisitos o puntuación tras ver soluciones.

## Condiciones equivalentes

| Condición | Ejecución |
| --- | --- |
| Sin Mentu | Pi directamente, una sesión de trabajo, sin runner ni registros de Mentu como ayuda. |
| Con Mentu | El mismo Pi mediante una recipe real: analizar, reparar, verificar y entregar evidencia. |

Mismo modelo exacto descubierto en Spark, versión de Pi, parámetros soportados,
fixture inicial, brief, skills disponibles, herramientas, permisos, pruebas
visibles y presupuestos. Ambos reciben la misma descomposición y criterios;
Mentu no recibe pistas extra. Las instrucciones exclusivas del runner describen
solo su contrato de ejecución. Registrar los prompts efectivamente enviados.

Cada brazo usa una copia nueva y aislada del fixture; ninguno ve la solución,
historial, memorias ni evaluación reservada del otro. El evaluador está fuera
del espacio accesible a ambos agentes. No emplear datos privados del proyecto.
Congelar el orden sorteado antes de ejecutar; correr los brazos secuencialmente.
Separar la sobrecarga del runner del tiempo del modelo. Registrar limitaciones
de caché/temperatura; no afirmar que la inferencia sea determinista.

## Presupuesto específico, igual por brazo

Estos son controles externos del experimento, no una capacidad requerida en
Mentu. El usuario retiró `inference_budget` del producto. El mismo transporte
de pruebas mide ambos brazos, conserva cada intento y registra uso informado
o desconocido. Los campos de un paso de Mentu no son un total de toda su vida
a través de reintentos; no sumar dos veces los resúmenes padre/hijo.

- Hasta 128 solicitudes de inferencia, una concurrente y 90 minutos.
- Hasta 8.192 tokens de salida por solicitud; cuerpo de entrada de hasta 96 KiB
  por solicitud y 12 MiB acumulados. Registrar tokens reales si se informan;
  los límites de bytes no equivalen a un límite exacto de tokens de entrada.
- El contador del brazo Mentu es global a todos sus pasos y sesiones, no 128
  solicitudes nuevas por paso. Los reintentos/autocorrecciones del agente consumen
  ese mismo presupuesto. Cero reintentos automáticos de transporte o del runner.
- Mantener presupuesto persistente al reiniciar, bloquear solicitudes excedidas
  antes de enviarlas y prohibir cualquier endpoint/modelo distinto del acordado.
- Salud/catálogo no consumen inferencia. Como máximo una comprobación breve
  adicional compartida de chat, contada por separado; techo del piloto: 257
  solicitudes de inferencia. No recalentar con llamadas ocultas.
- Al agotar presupuesto: conservar resultado parcial y medirlo como tal. No
  aumentar límites, cambiar modelo ni repetir el piloto hasta obtener un ganador.
- Sin máximo contexto, pruebas de capacidad, carga, stress, tormentas de reintentos
  ni uso simultáneo del modelo. No cambiar configuración global del usuario.

El usuario aprobó expresamente un presupuesto generoso en Spark el 4 de
septiembre de 2026. Sustituye los antiguos límites de 16 solicitudes y 1.536
tokens de salida; no obliga a agotarlos ni autoriza otros benchmarks. La
aceptación tiene su propio presupuesto, ampliado por la misma instrucción.

## Evaluación sin un juez de IA

La corrección se mide con las mismas cuarenta y cuatro pruebas congeladas,
desglosadas por invariantes, y regresiones, cambios fuera de alcance e integridad
de archivos protegidos. Evaluar snapshots finales, no números de commits. Un
agente no puede modificar los tests reservados ni el evaluador para pasar.

En columnas separadas: tests pasados, invariantes completas, tiempo total,
tiempo de modelo/runner, llamadas, uso de tokens informado o no disponible,
intentos de autocorrección y resultado completo/parcial/fallido. Otra sección
mide trazabilidad y recuperación observable: que Mentu produzca más registros
no implica por sí solo una solución mejor.

Los agentes reciben fallos visibles y pueden corregir dentro del presupuesto.
No se les comunica la evaluación reservada hasta que ambos finalizaron. No se
inyecta un fallo de infraestructura diferente a cada brazo. La recuperación de
Mentu ya se prueba en la aceptación del producto, aparte de esta comparación.

El orquestador captura exit codes incluso si un brazo falla y evalúa ambas
entregas. No usar una secuencia que suprima el segundo brazo porque el primero
no resolvió la tarea. Una comparación válida puede mostrar dos resultados
fallidos; un fallo del evaluador o datos faltantes la marca incompleta.

## Entrega visual y evidencia

Informe comparativo lado a lado, patches, artefactos finales, matriz de tests,
manifest y capturas reales: sesión Pi sin Mentu frente a panel/pestaña de Mentu
con sus registros. Las capturas se toman con Electron/Playwright CDP. No usar
mockups ni resultados inventados. Las conclusiones provienen de los datos del
piloto; se explicitan empates, resultados parciales y límites de la muestra.

Evidencia bajo `.mentu/reports/spark-mentu-comparison/`. IDs de ejecución reales,
digest del fixture/brief/evaluador/modelo-config y de cada entrega. El comando
de reanudación devuelve evidencia válida existente; no repite inferencias a
escondidas. Si hace falta otro intento o más presupuesto, se conversa primero.

## Dependencias

El harness se construye en el paso de preparación de pruebas de la recipe 70,
con la skill oficial writing-recipes. La evaluación upstream puede proponer
mejoras a Mentu si los límites, resultados o integración de Pi no son observables.
No eludir esa consulta con un runner simulado. Antes del piloto deben pasar
la aceptación real de sesión, su reporte y los tests sin red del experimento.
