# Aprobación de ejecución de Mentu en sesión

El usuario aprobó el plan revisado con «adelante, hazlo!» el 4 de septiembre
de 2026 en la conversación de trabajo de Drogon.

Alcance: recipe `drogon-70-session-mentu-experience` y su comparación dependiente
`drogon-80-spark-mentu-comparison`, con los planes y presupuestos ya revisados.
La implementación puede usar Codex. Toda inferencia de aceptación local y de
la comparación se limita a Pi y la DGX Spark.

Ampliación aprobada el mismo día: «los PRs de mentu deben estar bien
justificados y en inglés, hazlo, apruebo [...] setea tu goal para no estar
dándote aprobaciones». Autoriza implementar las cinco mejoras propuestas,
crear el fork necesario, abrir PRs en inglés con pruebas y justificación,
integrar una revisión local fijada y continuar implementación y validación.
No autoriza fusionar PRs ni descartar datos del usuario.
El objetivo completo quedó activo; no se piden aprobaciones repetidas dentro
de este alcance. Esta aprobación no sustituye la evidencia técnica pendiente.

Decisión posterior, que prevalece sobre el alcance anterior: por ahora no se
requiere `inference_budget` en Mentu; basta medir el uso de tokens. El PR #9 se
reduce al adaptador de Pi y los contadores existentes. Los controles iguales
del experimento se mantienen como instrumentación externa de pruebas, sin
añadir un gateway, ledger ni presupuesto al runner de producto.

El usuario respondió «autorizo» a publicar el texto exacto de licencia pedido
por el mantenedor. Se publicó en inglés en los PRs
[#8](https://github.com/mentu-ai/mentu-recipes/pull/8#issuecomment-5547361163) y
[#9](https://github.com/mentu-ai/mentu-recipes/pull/9#issuecomment-5547361313).
La autorización de contribuciones no autoriza fusionar los PRs.

Ampliación posterior: «recuerda que puedes abusar de los tokens de la spark,
no escatimes con ellos». Se aumenta el presupuesto local para permitir trabajo
real: aceptación hasta 16 solicitudes, 2.048 tokens de salida por solicitud y
20 minutos; comparación hasta 128 solicitudes, 8.192 tokens de salida por
solicitud y 90 minutos por condición. Los cuerpos de entrada se limitan a
64 KiB por solicitud / 1 MiB acumulado en aceptación y 96 KiB / 12 MiB por
condición en comparación. Concurrencia uno, sin fallback de pago ni reintentos
ocultos. Son techos, no un requisito de gastar todos los tokens; no se altera
la igualdad de condiciones ni se repite hasta obtener un ganador.

Se preparó un worktree exclusivo en la rama `codex/mentu-session-approved`.
Su punto de partida conserva los 33 archivos pendientes del checkout original;
la copia se verificó por contenido antes de registrar esta aprobación. El
checkout original no se limpió, descartó, guardó en stash ni cambió de rama.
El commit inicial de esta rama es un snapshot, no una afirmación de autoría ni
de validación funcional de esos cambios previos.

Ambas recipes pasaron check y doctor estricto sin hallazgos antes del inicio.
Esta aprobación habilita el preflight, no demuestra que la integración ni las
pruebas hayan terminado. Los resultados se comprobarán en los registros reales
del runner. Una carencia upstream pendiente pausa los pasos dependientes.
