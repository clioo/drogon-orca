# Drogon: scope MVP del hackathon y reglas de orquestación

Fecha: 2026-09-07. Deadline: 2026-09-14. Decisión de Carlos: el producto del
hackathon se construye sobre el fork `clioo/drogon-orca` (Orca 1.4.197 +
Mentu/Bots/Meetings, HEAD `c979062`), no sobre el rewrite Rust. El rewrite
queda congelado en `main` de `clioo/drogon` hasta después del hackathon.

Este documento es la única referencia de alcance. Los documentos del rewrite
(`docs/migration/` en `clioo/drogon`) son historia, no la lista de trabajo actual.

## 1. Journeys dentro del MVP

Cada journey se acepta con un test y una captura o grabación CDP del paquete
real. Un módulo exportado sin consumidor no cierra un journey.

| # | Journey | Qué incluye | Fuera |
|---|---|---|---|
| J1 | Columna vertebral | Proyectos (repo o carpeta), crear worktree, pestaña de terminal con harness (Claude Code, Codex y los que el catálogo ya soporte), estado del agente en sidebar y pestaña (trabajando, inactivo, esperando), notificación nativa cuando pide input, sesiones persistentes tras reinicio vía daemon | Hosts SSH remotos, WSL, mobile |
| J2 | Revisión | Files y editor Monaco, panel de cambios con diff, commit, push, crear PR en GitHub, estado de checks si ya funciona | Comentarios de diff hosted, GitLab, revisión AI Vault |
| J3 | drogon-cli | Orquestación (run, task, dispatch, check, ask/reply, worker_done), terminales (create, send, read, wait), worktrees (create, list, remove), browser, artifacts. Guías de skills regeneradas con el nombre `drogon` para que los agentes sepan usarla | Emulator, computer, linear, cloud |
| J4 | Browser | Pane embebido, control por CLI (open, navigate, snapshot, click, fill, screenshot), un agente usando el browser en la demo | Cookie import, WebAuthn, tunnel de red |
| J5 | Command palette y búsqueda | Paleta de comandos, quick open de archivos, saltar entre workspaces y sesiones | Search index de settings completo |
| J6 | Tasks | Proveedor GitHub Issues: listar, filtrar, crear worktree y sesión desde un issue | GitLab, Jira, Linear, GitHub Projects |
| J7 | Automations | Automation cron sobre un proyecto, ejecución real de un agente, historial visible | Hermes, destinos externos, host cache remoto |
| J8 | Bots | Identidad con presets, responsabilidades, chat, política harness/modelo, triggers reactivos conectados, proactivos vía scheduler de Automations, historial | Generación de imágenes, marketplace de bots |
| J9 | Mentu | Panel derecho y tab en sesión con estado compartido: elegir receta, borrador, aprobar, ejecutar, retry, evidencia, recuperación tras reload. Runtime fijado por lock | Benchmark con/sin Mentu, perfil Qwen upstream |
| J10 | Settings mínimos | Apariencia y tema, harness por defecto y cuentas, atajos, autenticación Git/GitHub, notificaciones | Voz, computer use, emulator, mobile, AI Vault, plugins, stats, telemetría |
| J11 | Paquete e identidad | Rebrand completo (nombre, icono, menús, CLI, README), bundle ID y data dir propios, firma ad-hoc macOS, telemetría y feed de updates de Orca desactivados, socket path corto para el daemon, THIRD_PARTY_NOTICES con copyright Lovecast | Notarización, Windows, Linux |

Meetings se conserva como el bridge de solo lectura a Write That Down que ya
existe. No se le dedica trabajo nuevo; si falla, se oculta.

## 2. Fuera del MVP: ocultar, no borrar

Voz y dictado (lo cubre Write That Down), computer use, emulator y Orca
Mobile, AI Vault, plugins y marketplace, cloud relay y hosted, hosts SSH
remotos, Linear, Jira, GitLab, GitHub Projects, stats, star nag, feature wall,
pet de la status bar, updater de Orca, benchmark Mentu, rewrite Rust.

Usar el gating de features que Orca ya tiene. Borrar código de estas
superficies no está autorizado durante el hackathon: rompe upstream y no
aporta a la demo.

## 3. Reglas de orquestación para esta semana

Estas reglas corrigen lo observado en la ola de cinco verticales del 7 de
septiembre (ver `docs/migration/coordinator-handoff-2026-09-07.md` en `clioo/drogon`).

1. **Profundidad 1.** Un coordinador y como máximo tres workers activos. Sin
   líderes intermedios ni hojas de hojas.
2. **Una tarea es un journey**, no un área de código. El worker es dueño de UI,
   main y tests de ese journey en su propio worktree y entrega un PR.
3. **Aceptación por evidencia visible:** test que falla antes y pasa después,
   más captura o grabación CDP del paquete real. No informes de progreso.
4. **Sin documentos por tarea.** El informe es la descripción del PR. Este
   archivo y una tabla de estado son los únicos documentos vivos.
5. **Modelo fijo por lane toda la semana.** Cambiar de proveedor solo por
   bloqueo real, con una línea de justificación en este documento.
6. **Integración diaria** por el coordinador, PRs pequeños, rebase sobre la
   rama de producto. Nada de ramas de propuesta paralelas.
7. **Tarea de medio día como máximo.** Si crece, se divide antes de asignar.
8. **Nada de tests-first sobre la suite completa de Orca.** Se portan o
   escriben los tests del journey que se toca.

## 5. Repo, ramas y cómo correr

- Repo de trabajo esta semana: `clioo/drogon-orca`. Rama de producto e
  integración: `clioo/drogon-product`. Los PRs de workers apuntan a esa rama.
- Cada worker trabaja solo en su worktree de Orca y en las rutas que su Task
  le asigna. Archivos compartidos que solo edita el coordinador salvo PR
  revisado: `src/shared/drogon-product-mode.ts`, `config/electron-builder.config.cjs`,
  `package.json`, `AGENTS.md`, este documento.
- Referencia de solo lectura, nunca cwd de tests ni destino de edición:
  `/Users/carlos/Documents/Drogon-mentu-session`.
- Node 24 fijado: `/Users/carlos/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node`.
  pnpm se resuelve solo a 12.0.0 por `packageManager`.
- Instancia dev aislada del Orca instalado:

```sh
DO_NOT_TRACK=1 ORCA_DEV_USER_DATA_PATH="$HOME/Library/Application Support/drogon-dev" \
ORCA_DEV_INSTANCE_LABEL=Drogon ORCA_DEV_DOCK_TITLE=Drogon pnpm dev
```

  Antes del primer `pnpm dev`, compilar la CLI sin symlink global:
  `./node_modules/.bin/tsc -p config/tsconfig.cli.json --outDir out --composite false --incremental false && node config/scripts/verify-cli-bin.mjs --fix-executable --fix-package-json`.
- Oráculo de fidelidad: los tests upstream del área tocada siguen verdes, y el
  script CDP del journey da el mismo resultado en Drogon dev y en el Orca
  1.4.197 instalado. Scripts nuevos van en `tests/e2e/drogon/`.

## 4. Estado

| Journey | Dueño | Estado | PR |
|---|---|---|---|
| J1 | | pendiente | |
| J2 | | pendiente | |
| J3 | | pendiente | |
| J4 | | pendiente | |
| J5 | | pendiente | |
| J6 | | pendiente | |
| J7 | | pendiente | |
| J8 | | pendiente | |
| J9 | | pendiente | |
| J10 | | pendiente | |
| J11 | | pendiente | |
