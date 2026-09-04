# Drogon upstream architecture baseline

## Scope and evidence

This is a read-only architecture baseline for the current Drogon checkout. The
Orca checkout is at `561a94038c3ab550be22bbf680f15e06b6afd7dc` on
`drogon-dev-day-2026`; pre-existing worktree changes were preserved. No product
code, configuration, or dependency was changed while preparing this report.

The two public upstreams were inspected read-only at these commits:

- [`mentu-ai/mentu-recipes@0e9f3d6`](https://github.com/mentu-ai/mentu-recipes/tree/0e9f3d6c04597babb9c4543f92eeee4228662f27)
- [`clioo/write-that-down-patrick@d241a40`](https://github.com/clioo/write-that-down-patrick/tree/d241a4043ebe29d22bd874d98fbfb0ea6fb2e995)

The local contract is authoritative: Drogon is a thin local-first Orca fork;
Mentu JSON is the workflow source of truth; run records are evidence and not a
Commitment Protocol ledger; Write That Down remains a separate maintained
repository; and existing Orca workspaces, tabs, splits, terminals, and
automation remain the product foundation.

## Seam disposition legend

Every seam below uses one of these dispositions:

- **Reuse unchanged** — call or compose the existing contract without changing
  its shape or ownership.
- **Minimally extend** — add an optional field, enum case, callback, route, or
  projection at the named owner while retaining old behavior.
- **Wrap** — adapt an external or incompatible boundary at one narrow edge;
  the upstream remains the authority.
- **Hide** — keep an existing surface available internally but do not expose it
  in the initial Drogon product.
- **Defer** — record the future boundary without implementing it in the thin
  fork.

## 1. Orca shell and route/navigation ownership

| Area | Current owner and concrete seam | Drogon disposition | Boundary consequence |
| --- | --- | --- | --- |
| React/Electron composition | `src/renderer/src/App.tsx` — `App`; composes `useAppChromeLayout`, `useAppShellServices`, startup hydration, session persistence, global keybindings, `AppWorkspaceShell`, `AppRootSurfaces`, and window controls. | **Reuse unchanged** | Drogon pages must enter the existing app composition. |
| Main chrome | `src/renderer/src/app-shell/AppWorkspaceShell.tsx` — `AppWorkspaceShell`, `ActivePage`, `WorktreeSidebar`; owns `Sidebar`, titlebar, terminal workbench, active page, and right sidebar. | **Minimally extend** | Add Drogon routes/pages to `ActivePage` and its existing shell; do not create another window shell. |
| Root overlays | `src/renderer/src/app-shell/AppRootSurfaces.tsx` — `AppRootSurfaces`; mounts modal/overlay surfaces, including dictation and recent-tab surfaces. | **Reuse unchanged** | Recipe and meeting dialogs use the existing root surface host and error boundaries. |
| Chrome projection | `src/renderer/src/app-shell/use-app-chrome-layout.ts` — `useAppChromeLayout`; derives sidebar, worktree, creation, and right-sidebar visibility from `activeView`. | **Minimally extend** | New top-level views must participate in the existing layout rules and the documented monochrome design tokens. |
| View state | `src/renderer/src/store/slices/ui/ui-slice-contract-core.ts` — `UISliceCore` and `activeView`; `ui-slice-view-actions.ts` — view transitions; `ui-slice-hydration-sanitizers.ts` — `sanitizeHydratedActiveView`. | **Minimally extend** | New views need explicit actions, safe hydration fallback, and persisted-view compatibility. |
| Persistence of navigation | `src/renderer/src/app-shell/use-persisted-ui-writer.ts` plus the active-view persistence helpers. | **Reuse unchanged** for existing views; **minimally extend** for new optional views | Unknown/newer persisted views must degrade safely to a supported view. |
| Runtime navigation | `src/shared/runtime-navigation.ts` — `RuntimeNavigationTarget`, `resolveRuntimeNavigationTarget`, `navigationTargetsHost`, `navigationTargetsClients`. | **Reuse unchanged** | Client/host navigation remains explicit; a new page must not assume local-only routing. |
| Command routing | `src/renderer/src/app-shell/app-command-handlers.ts` — `createAppCommandHandlers`, `AppShortcutState`. | **Minimally extend** only for commands that need a Drogon route | Use platform-aware shortcut selection and existing command ownership. |

The product contract's SESSIONS/BOTS/MEETINGS minimum navigation therefore maps
to a small extension of `activeView`, `ActivePage`, view actions, and the
existing sidebar/titlebar projection. The current terminal, settings,
automations, activity, space, mobile, and task routes remain owned by Orca.

## 2. Unified tabs, create flow, split/focus, persistence, and close

### Unified tab data model

`src/shared/tab-types.ts` is the canonical model:

- `TabGroupSplitDirection` is `horizontal | vertical`.
- `TabGroupLayoutNode` is a recursive leaf/group or split/ratio tree.
- `TabContentType` currently covers terminal, editor, diff, conflict review,
  check details, agent session, browser, and simulator.
- `Tab` carries `id`, `entityId`, `groupId`, `worktreeId`, optional
  `executionHostId`, `contentType`, display/title fields, preview/pin state,
  `agentSessionAgent`, optional `structuredSessionId`, view mode, and focus
  recency.
- `TabGroup` carries `id`, `worktreeId`, `activeTabId`, `tabOrder`, and MRU
  `recentTabIds`.

The unified model is already the right home for a Recipe tab or meeting tab
projection. It should not be shadowed by a second tab store.

### Creation and dispatch seams

| Seam | Current behavior | Drogon disposition |
| --- | --- | --- |
| Tab strip | `src/renderer/src/components/tab-bar/TabBar.tsx` — `TabBar`; gets the runtime model and create-menu controller, then renders the surface. | **Reuse unchanged** |
| Plus entry | `src/renderer/src/components/tab-bar/TabBarCreateEntry.tsx` — `TabBarCreateEntry`; owns menu query, focus, pending state, search results, and dispatches selected options, agents, files, URLs, and already-open tabs. | **Reuse unchanged** for the interaction shell; **minimally extend** its option inputs only if Recipe needs a new result category. |
| Menu catalog | `src/renderer/src/components/tab-bar/tab-create-menu-options.ts` — `TabCreateMenuOptionKind`, `TabCreateMenuOption`, `buildTabCreateMenuOptions`, `findMatchingTabCreateMenuOptions`. | **Minimally extend** with an optional Recipe menu option, preserving existing terminal/browser/markdown/simulator kinds. |
| Menu dispatch | `src/renderer/src/components/tab-bar/use-tab-bar-create-menu-controller.ts` — `useTabBarCreateMenuController`, `handleSelectCreateMenuOption`. | **Minimally extend** with a Recipe branch that calls an injected callback; the controller continues to own focus-after-menu-close and Windows shell resolution. |
| Entry action | `src/renderer/src/components/tab-bar/tab-create-entry-action.ts` — `openTabBarEntry`, `openTabEntryWithOperations`, `TabCreateEntryArgs`. | **Reuse unchanged** for paths, URLs, browser tabs, and files. A Recipe selection is a typed menu action, not a new arbitrary-path parser. |
| Panel wiring | `src/renderer/src/components/tab-group/TabGroupPanel.tsx` — `TabGroupPanel`; maps visible tab IDs to unified IDs and passes create, activate, close, and menu callbacks to `TabBar`. | **Minimally extend** only to thread the Recipe callback into the existing panel command object. |
| Creation commands | `src/renderer/src/components/tab-group/useTabGroupCreationCommands.ts` — `useTabGroupCreationCommands`; creates terminal/browser/simulator/file entries, opens entries, creates groups, and targets the explicit `groupId`. | **Wrap** a Recipe/meeting launch at this command boundary so the new content uses existing group targeting and focus behavior. |

### Split and focus ownership

`src/renderer/src/components/tab-group/TabGroupSplitLayout.tsx` owns recursive
rendering of `SplitNode`, leaf visibility/focus, drag/drop, and resize. Its
resize handler calls `setTabGroupSplitRatio(worktreeId, nodePath, nextRatio)`.
Each leaf renders one `TabGroupPanel`; a split therefore has one tab strip per
group and no second global strip.

`src/renderer/src/components/tab-group/useTabGroupWorkspaceModel.ts` is the
panel projection. It combines `groupsByWorktree`, `unifiedTabsByWorktree`, the
legacy terminal projection, editor/browser state, and the command hooks:
`useTabGroupTabCloseCommands`, `useTabGroupCloseScopeCommands`,
`useTabGroupActivationCommands`, and `useTabGroupCreationCommands`.

`src/renderer/src/store/slices/tabs/tabs-group-actions.ts` owns
`ensureWorktreeRootGroup`, `focusGroup`, `closeEmptyGroup`, and
`createEmptySplitGroup`. `tabs-focus-actions.ts` owns `activateTab`, updates
the active group/tab, maintains MRU recency, and clears unread terminal state.
`tabs-layout.ts` owns `buildSplitNode`, `replaceLeaf`, `updateSplitRatio`, and
`collapseGroupLayout`.

**Disposition: reuse unchanged.** A new tab type must be activatable through
the existing group focus and MRU path. Do not add a Recipe-specific focus
context or a second split tree.

### Persistence and close invariants

The store contract in `src/renderer/src/store/slices/tabs/tabs-slice-contract.ts`
owns `unifiedTabsByWorktree`, `groupsByWorktree`,
`activeGroupIdByWorktree`, `layoutByWorktree`, and the create/activate/close,
move/drop, reconciliation, hydration, and split-ratio methods. The implementation
is composed by `create-tabs-slice.ts` and its action modules.

`src/shared/workspace-session-schema.ts` validates persisted `tabSchema`,
`tabGroupSchema`, and recursive `tabGroupLayoutNodeSchema`; its session fields
include `unifiedTabs`, `tabGroups`, and `tabGroupLayouts`. The renderer's
`src/renderer/src/lib/workspace-session.ts` builds the full payload and
`buildPersistedUnifiedTabSessionData`; `session-write-subscriber.ts` debounces
and gates writes based on `SESSION_RELEVANT_FIELDS`. Runtime-authored fields are
preserved by `src/main/persistence/runtime-authored-workspace-session-fields.ts`.

`src/renderer/src/store/slices/tabs/tabs-close-actions.ts` owns
`closeUnifiedTab`: it retires terminal state through `get().closeTab`, chooses
the next active tab through MRU, collapses empty groups, and deactivates an empty
worktree only when no renderable legacy/browser/file content remains.
`useTabGroupTabCloseCommands.ts` adds dirty-editor protection, browser/webview
cleanup, agent-session host cleanup, remote handling, and bulk close.
`useTabGroupCloseScopeCommands.ts` owns close-group, close-others, and
close-to-left/right behavior.

**Disposition: reuse unchanged.** A Recipe or meeting tab must register as a
normal unified tab with a stable `entityId`, group, host, activation, persistence,
close, and recovery path. The only justified extension is an optional
`TabContentType`/projection case plus its renderer, after the base invariants are
covered.

## 3. Workspaces, folder workspaces, and harness launch

### Worktree and folder creation

`src/shared/worktree/create-types.ts` defines `SetupDecision`,
`CreateWorktreeArgs`, `CreateWorktreeResult`, and creation timing/fallback
records. `src/renderer/src/store/slices/worktrees/create/create-worktree.ts`
— `createCreateWorktree` and `runCreateAttempt` — sends the request through
local IPC or runtime RPC and handles remote/name-conflict/base fallback paths.
`src/renderer/src/lib/worktree-creation-flow-execute.ts` is the flow execution
adapter, while `src/renderer/src/hooks/composer-state/full-creation-execution.ts`
— `useFullCreationExecution` — prepares the composer submission, resolves the
agent route, creates the workspace, activates/reveals it, and delivers startup.
`NewWorkspaceComposerModal.tsx` and `src/renderer/src/components/new-workspace/`
remain the UI entry point.

Folder workspaces are first-class, not a fake worktree. The relevant contracts
are:

- `src/shared/folder-workspace-types.ts` — `WorkspaceScope`, `WorkspaceKey`,
  and `FolderWorkspace`.
- `src/shared/workspace-scope.ts` — `worktreeWorkspaceKey`,
  `folderWorkspaceKey`, `parseWorkspaceKey`, and sidebar identity handling.
- `src/shared/folder-workspaces.ts` — `normalizeFolderWorkspaces`, safe
  deduplication, and non-persistent fetch-time host stamping.
- `src/shared/folder-workspace-worktree.ts` — `folderWorkspaceToWorktree` for
  the existing workspace projections.
- `src/shared/folder-workspace-execution-host.ts` — `FolderWorkspaceHost` and
  `resolveFolderWorkspaceHost`; explicit host metadata wins and ambiguous
  candidate repositories fail closed.
- `src/main/ipc/worktrees/create/folder-workspace-creation.ts` —
  `createFolderWorkspace`; registers the path and provenance without pretending
  to create a Git worktree.
- `src/main/ipc/worktrees/create/register-worktree-create-handlers.ts` —
  `worktrees:create`, folder-vs-worktree routing, and SSH adoption.
- `src/main/ipc/repos/folder-workspace-handlers.ts` and
  `src/main/runtime/rpc/methods/folder-workspace.ts` — local IPC and runtime RPC
  CRUD/path-status boundaries.
- `src/renderer/src/store/folder-workspaces/folder-workspace-mutations.ts` and
  `folder-workspace-catalog-actions.ts` — host-routed mutation and catalog
  fencing, including owner-scoped remote reconciliation.

**Disposition: reuse unchanged.** Workspace Sessions are the primary workflow
surface. Quick Sessions may be a wrapped escape hatch that uses the existing
safe scratch/harness flow and can later be promoted; it must not introduce a
second workspace identity model. Folder-scoped work must use `WorkspaceKey` and
host resolution rather than assuming a repository or Git branch.

### Harness launch abstractions

The existing launch seams are deliberately layered:

- `src/shared/tui-agent.ts` — `TuiAgent`, the supported harness/agent identity
  union.
- `src/shared/tui-agent-launch-command.ts` — `ResolvedAgentLaunchCommand` and
  `resolveAgentLaunchCommand`, including platform/shell/argument/remote details.
- `src/shared/tui-agent-startup.ts` — `AgentStartupPlan`,
  `buildAgentStartupPlan`, and `AgentDraftLaunchPlan` for prompt delivery and
  startup mode.
- `src/shared/worktree/launch-types.ts` — `WorktreeSetupLaunch`,
  `WorktreeStartupLaunch`, and `WorktreeDefaultTabsLaunch` for setup, startup,
  default tabs, and run commands.
- `src/renderer/src/lib/agent-launch-routing.ts` — `AgentLaunchRoute` and
  `resolveAgentLaunchRoute`; structured native chat is selected only when its
  local/capability/customization conditions hold, otherwise terminal TUI is the
  safe route.
- `src/renderer/src/lib/launch-agent-in-new-tab.ts` —
  `launchAgentInNewTab`, `LaunchAgentInNewTabArgs`, and
  `LaunchAgentInNewTabResult`; resolves the host, creates the right unified tab,
  queues startup before mount, and returns focus information.

**Disposition: reuse unchanged** for existing harnesses. **Wrap** a Bot or
Recipe launch around `launchAgentInNewTab`/`WorktreeStartupLaunch` so the new
identity is metadata around a rotating harness session. **Minimally extend**
`TuiAgent` only if a genuinely new executable identity is required; do not
encode persistent Bot identity as a new terminal type.

## 4. Automation scheduling, persistence, attribution, and owner projection

### Scheduler and dispatch

`src/shared/automations-types.ts` is the wire/storage vocabulary. It includes
`AutomationWorkspaceMode`, `AutomationExecutionTargetType`,
`AutomationSchedulerOwner`, final/non-final `AutomationRunStatus` values,
`Automation`, `AutomationRun`, `AutomationDispatchRequest`, and
`AutomationDispatchResult`.

`src/main/automations/service.ts` — `AutomationService` — is the single scheduler:

- `start`/`stop` own the interval and startup catch-up.
- `evaluateDueRuns` and `evaluateAutomation` resolve occurrences, missed-run
  grace, repeated refusals, and next-run advancement.
- `runNow`, `runPrecheck`, `requestDispatch`, and `markDispatchResult` own manual
  runs, prechecks, dispatch state, and completion/usage finalization.
- Renderer dispatch uses `automations:dispatchRequested`; headless dispatch uses
  the injected `HeadlessAutomationDispatcher`.

`src/main/automations/headless-dispatch-runner.ts` —
`runHeadlessAutomationDispatch` — applies the same precheck and run-state rules
without a window. `headless-workspace-create.ts` —
`buildHeadlessAutomationWorkspaceName` and
`buildHeadlessAutomationWorktreeCreateArgs` — uses the existing managed
worktree/harness launch route and attaches automation provenance.

**Disposition: reuse unchanged.** Bots use Orca's scheduler. There is no
Drogon scheduler, timer, cron parser, or independent queue.

### Persistence and run attribution

The persistence modules under
`src/main/persistence/scheduling-automations/` are the storage seam:

- `automation-definition-operations.ts` — list/create/update/delete, creation
  idempotency, normalized context, schedule, execution target, and owner checks.
- `automation-schedule-operations.ts` — `advanceAutomationNextRun` and
  `getLatestAutomationOccurrence`.
- `automation-run-operations.ts` — list/page, `createAutomationRun`,
  `recordRepeatedAutomationSkip`, `updateAutomationRun`, retention, run number,
  workspace display-name snapshot, and durable terminal identifiers.
- `automation-context-migration.ts` — legacy/context normalization and tolerant
  reads.
- `automation-run-writer.ts` — `createAutomationRunWriter`; publishes the
  change event after each committed run/usage write.
- `run-completion-watcher.ts` — `AutomationRunCompletionWatcher`; reattaches
  retained runs, observes the owning terminal, and truthfully strands a run
  when completion cannot be observed.

The attribution fields are intentional: `runContext` and `sourceContext` keep
logical workspace/host identity separate from task/provider origin;
`executionTargetGeneration` prevents a removed-and-re-added SSH target from
adopting old records; runs retain `workspaceDisplayName`, `terminalSessionId`,
`terminalPaneKey`, `terminalPtyId`, output/precheck snapshots, and provider usage
with a `provider_session_time_window` attribution.

**Disposition: reuse unchanged** for automation runs. **Minimally extend** only
the optional owner/projection data needed to identify a persistent Bot. A Bot's
session rotation must create or update normal `AutomationRun` attribution; it
must not erase the run's host/pane identity.

### Owner projection and mixed authorities

`src/main/persistence/scheduling-automations/automation-owner-projection.ts`
defines `AutomationStorageAuthority`, `automationProjectionContext`, SSH
generation lookup, workspace SSH pins, scope filtering, projection cache inputs,
and owner allocation helpers. It delegates projection/fencing vocabulary to:

- `src/shared/automation-list-scope.ts` — `projectAutomationList`, selectors,
  scope matching, usage summaries, and captured-host issues.
- `src/shared/automation-owner-precondition.ts` — owner preconditions and
  `assertAutomationOwnerFence`.
- `src/shared/automation-owner-conflict.ts` and `automation-owner-ref.ts` —
  typed conflict codes and owner references.
- `src/shared/automation-execution-target.ts` — create/update target derivation
  and generation capture.
- `src/shared/automation-workspace-pin.ts` and
  `automation-workspace-provenance.ts` — workspace host pinning and attribution.

`src/main/runtime/rpc/methods/automations.ts` exposes `automation.list/show/create/
update/delete/runNow/runs`; it snapshots owner metadata for legacy clients and
uses `AUTOMATION_OWNER_FENCING_RUNTIME_CAPABILITY` when a client can echo owner
preconditions. Desktop IPC is registered in `src/main/ipc/automations.ts`.

**Disposition: reuse unchanged** for local/runtime ownership. **Minimally
extend** projections with optional Bot owner metadata, preserving the existing
owner fence and capability fallback. Old clients must still receive the
existing `automation` payload and safely ignore optional metadata.

## 5. Existing audio, transcription, and Parakeet code

The current Orca speech boundary is already an injected main-process service,
not UI-owned inference:

- `src/shared/speech-types.ts` defines `SpeechModelManifest`, download files,
  provider/type/language/sample-rate/streaming metadata, model state, transcript
  and lifecycle events, `DictationState`, `VoiceSettings`, and user model config.
- `src/main/speech/model-catalog.ts` contains the catalog and
  `getCatalogModel`/`isLocalSpeechModel`. Parakeet entries include
  `parakeet-tdt-0.6b-v3-int8`, v2, and Japanese CTC.
- `src/main/speech/model-download-catalog.ts` owns the concrete Hugging Face
  file URLs, sizes, and hashes for those Parakeet packages.
- `src/main/speech/model-manager.ts` owns model download/cache lifecycle; it is
  reached through `speech-runtime-service.ts`, whose
  `SpeechServiceFactories`, `setSpeechServiceFactories`,
  `getSpeechModelManager`, and `getSpeechSttService` keep construction lazy and
  reject hosts without speech services.
- `src/main/speech/stt-service.ts` — `SttService` — owns the active session,
  owner check, audio feed, start/stop, and model-deletion preparation.
- `stt-session-start.ts`, `stt-session-stop.ts`, `stt-session-state.ts`,
  `stt-worker-startup.ts`, `stt-worker-stop.ts`, `stt-worker-model-config.ts`,
  and `stt-worker-paths.ts` own worker lifecycle, model configuration, and
  packaged paths. `openai-transcription-client.ts` is the cloud alternative.
- `src/main/ipc/speech.ts`, `src/main/runtime/rpc/methods/speech.ts`,
  `src/preload/api/speech-api.ts`, and `speech-bridge.ts` are the IPC/preload/
  runtime boundaries.
- `src/renderer/src/store/slices/dictation.ts`,
  `src/renderer/src/components/dictation/`, and terminal-pane global effects
  consume the service for dictation insertion; they do not own the model.
- `src/main/speech/model-cache-path.ts` contains the Windows non-ASCII-path
  workaround: it offers an ASCII shared cache under `Orca/speech-models/<hash>`
  and retains the requested path as fallback.

**Disposition: reuse unchanged** for Orca dictation and its existing model
manager. For meetings, **wrap** a separate Write That Down companion and detect
its installed output/model state; do not download the same Parakeet model again
under a new Drogon cache. **Hide** meeting-specific UI/inference duplication in
the initial fork. **Defer** any unification of model stores until an explicit
cross-repository contract exists.

## 6. Mentu Recipes: discovery, schema, DAGs, completion, boundaries, runs, events

### Local integration evidence

The local `.mentu/recipes/README.md` states that the workspace targets
`mentu-recipes 0.3.0`, uses an installed backend, and treats run records as local
evidence. The current recipe
`.mentu/recipes/drogon-00-upstream-baseline.json` declares exactly the two report
paths in `expected_changes` and uses `DROGON_BASELINE_COMPLETE` as the step
completion keyword. Its shell verification step checks both reports and their
required anchors. Existing `.mentu/runs/` records show the public layout without
turning it into a product protocol.

### Discovery and safe roots

In the public source, `Sources/MentuRecipesCore/Paths.swift` — `RecipePaths` —
defines:

- `<workspace>/.mentu/recipes` and `<workspace>/.mentu/prompts`;
- `~/.mentu/recipes` and `~/.mentu/prompts`;
- `<workspace>/.mentu/runs`;
- `resolveRecipe`, which searches project recipes before user recipes and
  accepts a name or safe JSON path;
- `resolvePrompt`, which only accepts paths under the project/user prompt roots;
- `isDescendant`, which rejects traversal and symlink escapes.

`Sources/MentuRecipesCore/RecipeStore.swift` — `load`, `validate`, and the two
`topologicalOrder` overloads — decodes the JSON and validates labels, prompts,
dependencies, duplicate labels, and cycles. `Sources/mentu-recipes/main.swift`
owns the CLI commands `init`, `list`, `check`, `run`, `resume`, `retry-step`,
`report`, `doctor`, `analyze-runs`, `adapters`, `vault`, and `scan`.

**Disposition: reuse unchanged** for file locations and CLI invocation.
**Wrap** discovery in an Orca Recipe tab/menu action that invokes the installed
CLI through an existing host/harness path. **Minimally extend** only UI
projection and launch metadata; do not rename or relocate `.mentu` roots.

### JSON schema and child DAGs

`Sources/MentuRecipesCore/RecipeModels.swift` defines:

- `RecipeDefinition`: optional `type`, required `name`, description/backend/
  model/env/providers/cloud/hooks/max-parallel, `steps`, and `recipes`;
- `RecipeType`: `formula`, `sequence`, `compound`, `pipeline`, `parallel`;
- `RecipeStep`: label, backend/model, prompt or prompt file, directory/env,
  timeout, completion keyword, dependencies, retries/backoff, output cap,
  provider options, `expectedChanges`, and `verify` requirements;
- `RecipeNode`: child recipe path/name, optional label/variables, and
  `depends_on`;
- `VerifyRequirements`: grep present/absent, file absent, clean-outside, and
  command assertions.

`RecipeStore.topologicalOrder` validates both step DAGs and child recipe DAGs.
`Sources/MentuRecipesCore/RecipeRunner.swift` dispatches sequence/formula steps,
wave-schedules step DAGs, and runs compound/pipeline/parallel child nodes. A
child is recorded as a recipe-backed step with `completionMethod: "child_recipe"`
and its own run ID/output pointer.

**Disposition: reuse unchanged** the schema and DAG semantics. A UI graph is a
projection/editor of these JSON fields, not a new graph format. Any editor must
preserve fields it does not understand when it writes a recipe; the fixed
`Codable` public model is a runner contract, not permission to silently discard
future fields.

### Completion and expected-change contracts

`RecipeRunner.localComplete` requires a zero exit code and then applies either
the explicit `completion_keyword` or the selected adapter's completion policy:
shell exit code, provider completion event, or required keyword. The public
`StepExecutionState` in `RunStateStore.swift` distinguishes `pending`, `running`,
`success`, `warn_bookkeeping`, `failed`, `skipped`, and `cancelled`; only success
and bookkeeping warnings unblock dependents.

`Sources/MentuRecipesCore/WorkspaceBaseline.swift` captures pre/post workspace
state and classifies drift. `Sources/MentuRecipesCore/GitWorkspace.swift`
enforces `expected_changes`: declared matching paths may be committed, unrelated
dirty changes are quarantined, and the step becomes `warn_bookkeeping` when the
work completed but bookkeeping found extra paths. Absolute/home/traversal paths
are not valid boundaries. `verify` is deterministic proof, not a UI badge.

`docs/recipe-schema.md`, `docs/verification.md`, and `docs/concepts.md` are the
public contract for those semantics. `docs/overview.md` explicitly says the
public runner does not implement an append-only hash-chained ledger, trust
scoring, hash-gated recipe commitment, or per-step worktree isolation.

**Disposition: reuse unchanged** completion, verification, and expected-change
semantics. **Wrap** their result into Orca activity/run presentation. **Defer**
private/full-engine Commitment Protocol features. Never synthesize a successful
commitment status from a process exit code.

### Run records and structured events

`Sources/MentuRecipesCore/RecipeRunner.swift` writes each run to
`.mentu/runs/<run-id>/` and creates `run.json`, `state.json`, `baseline.json`,
`events.jsonl`, and per-step stdout/stderr files. `RecipeRunRecord` and
`StepRunRecord` in `RecipeRunner.swift` contain run identity/times/outcome,
recipe reference, cloud mode/ID, step backend/model/exit/outcome,
`completion_method`, local/cloud completion, trust-score field, duration,
attempts, token counts, output/error file pointers, Git records, verification,
drift, warnings, and hooks.

`RunStateStore.swift` — `RecipeRunState`, `StepStateRecord`, and
`RunStateStore` — is the resumable state authority. `RunEvents.swift` defines
`RunEvent` fields: `id`, `run_id`, `sequence`, `timestamp`, `kind`,
`recipe_name`, optional `step_label`, `backend`, `status`, `message`, and string
`data`. `RunEventKind` includes run start/finish/resume, queue/skip/start/retry/
finish, backend selection, verification, hooks, workspace drift, quarantine,
and error. `RunEventWriter` appends sorted JSON lines and tolerates logging
failures without taking down execution.

**Disposition: reuse unchanged** run-record paths and event vocabulary.
**Wrap** them with a read-only Orca projection and link back to the run directory.
**Minimally extend** only with optional Drogon-facing metadata outside the core
  recipe/event meaning, if needed. Run records remain evidence, not a second
  scheduler or a fake Commitment Protocol.

### Public-repository/platform implication

The inspected public Mentu repository is a Swift 6/macOS 13+ source-available
CLI. It is not evidence of a Windows/Linux distribution contract. On those
platforms, Drogon must detect availability and provide a truthful unavailable or
host-routed state; it must not silently fall back to a proprietary parser or
pretend that a run completed. The CLI's `/bin/sh` hooks and path rules also need
to stay behind the existing host/platform execution boundary.

## 7. Write That Down: kit, orchestration, audio/transcription, persistence, layers

### Package and layer split

In the public repository, `Package.swift` declares macOS 13+, a `WriteThatDown`
executable, a `WriteThatDownKit` library, and `WriteThatDownKitTests`. The library
target has no external package dependencies; WhisperKit and sherpa-onnx are
linked only by the executable target. `Sources/WriteThatDown/EngineFactory.swift`,
`WhisperKitEngine.swift`, and `SherpaOnnxEngine.swift` therefore form the
concrete inference adapter boundary. The package comments identify sherpa-onnx
as the Parakeet-capable ONNX runtime.

The nuance is important: the library target includes `Sources/WriteThatDownKit/
Presentation/` SwiftUI files and `Assistant/` Pi files, so SwiftUI/Pi are
separate source concerns and injectable protocols, not separate Swift package
targets today. Orca should consume only the non-UI, protocol-shaped seams and
leave the macOS app presentation in the companion repository.

**Disposition: wrap** the separate companion. **Reuse unchanged** the public
protocol contracts where a real integration is required. **Hide** the SwiftUI
presentation and Pi settings in the initial Drogon UI. **Defer** any attempt to
make those macOS app surfaces cross-platform.

### `WriteThatDownKit` and `SessionOrchestrator`

`Sources/WriteThatDownKit/Orchestration/SessionOrchestrator.swift` defines the
`SessionOrchestrator` actor. It is the single authority that mutates
`RuntimeState`; all microphone samples, audio buffers, prompt decisions, manual
stop, and shutdown events pass through one serial `AsyncStream<Event>` loop.
Its injected collaborators are `MicSignalSource`, `AudioCapturing`,
`TranscriptionEngine`, `TranscriptWriting`, engine selection, presentation,
permissions, and call-start policy. It starts capture, starts the selected
engine, begins a transcript, consumes partial/final segments, appends final
segments, finalizes, and reports failures without losing already-written text.

This is a clean process/service boundary for a meeting companion. It must not be
reimplemented as an Electron state machine and must not become a second Orca
dictation service.

### Audio and transcription boundaries

- `Audio/AudioCapturing.swift` — `AudioCapturing` — starts/stops and delivers
  normalized `AudioBuffer` values through an `@Sendable` callback.
- `Audio/AudioCapturer.swift` — `AudioCapturer` — mixes ScreenCaptureKit system
  audio and AVAudioEngine microphone audio into a normalized mono stream.
- `Audio/MicrophoneCapturer.swift` and `Audio/SystemAudioCapturer.swift` own the
  macOS capture implementations and permissions/failure behavior.
- `Transcription/TranscriptionEngine.swift` — `EngineConfig`, `EngineError`, and
  `TranscriptionEngine` — isolate start/push/stop from concrete inference.
- `Transcription/LocalDictationSession.swift` is intentionally a short-lived,
  microphone-only actor returning plain text; it creates no meeting, transcript,
  assistant request, or upload.
- `Configuration/AppConfiguration.swift` — `AppConfiguration` and `EngineKind`
  — defaults to WhisperKit, supports sherpa/native, and records sample rate,
  windows, model, and output settings.
- `Configuration/SpeechModelCatalog.swift` and `SpeechModelStore.swift` own
  model manifests, exact-size/SHA-256 checks, transactional staging, and the
  default model cache under the application-support directory.

**Disposition: wrap** these contracts only when the companion is installed and
reachable. **Reuse unchanged** Orca's own `SttService` for global dictation.
**Defer** a shared model-cache migration; the integration must detect/reuse
  existing Parakeet assets instead of downloading duplicates.

### `TranscriptWriter` and default transcript root

`Sources/WriteThatDownKit/Persistence/TranscriptWriting.swift` defines the
`TranscriptWriting` protocol: `begin`, `appendFinal`, `finalize`, and
`currentFileURL`. `TranscriptWriter.swift` implements it by:

- creating a date folder named `yyyy-MM-dd` under its injected `outputDir`;
- writing a provisional `HH-mm_recording.md` header;
- flushing each final timestamped segment to disk;
- replacing the duration header and renaming to `HH-mm_<n>min.md` on finalize;
- preserving the provisional file/content if finalization or rename fails.

`AppConfiguration.default` sets the output directory to `~/Transcripts`.
`SpeechModelStore.defaultRootDirectory` is
`~/Library/Application Support/WriteThatDown/SpeechModels` on the normal macOS
application-support path. `RecordingSession.transcriptRef` carries the absolute
associated file after the writer begins.

**Disposition: reuse unchanged** the transcript file contract and default root
for a companion integration. **Wrap** it in a detector/reader that discovers
`~/Transcripts` and presents existing files as meeting artifacts. **Minimally
extend** only the discovery/import metadata if needed; do not redirect the
companion's writer into an Orca-private duplicate root.

### SwiftUI and Pi boundaries

`WriteThatDownKit/Presentation/` contains `CaptionView`, `StatusPopoverView`,
`MainWindow`, `PresentationCoordinator`, `ConversationLibraryModel`, and related
SwiftUI surfaces. `PresentationCoordinator` wires the models, output directory,
permissions, caption surface, and conversation library. This is the companion's
macOS visual shell.

`WriteThatDownKit/Assistant/ConversationAssistant.swift` defines
`ConversationAssistant`, Pi provider/model/auth records, and assistant errors.
`PiOpenCodeGoAssistant.swift` implements one-shot Pi JSON mode with provider and
model selected from Pi's catalog, no tools/extensions/skills/sessions/context
files, bounded transcript over stdin, and a private runtime directory.
`PiProviderBridge.swift` is the narrow JSON-lines catalog/login bridge to the
installed Pi version.

**Disposition: hide** both the SwiftUI shell and Pi provider settings from the
initial Drogon product. **Wrap** an optional meeting Q&A call only through the
`ConversationAssistant` protocol if the separate companion is installed.
**Defer** any SwiftUI/Pi port, embedded provider catalog, or Pi session model in
Orca.

The public repository is macOS-only and its concrete audio capture uses Apple
frameworks. SSH or non-macOS hosts therefore cannot be treated as equivalent
meeting capture hosts; the companion must remain local to a supported Mac.

## 8. Cross-cutting compatibility matrix

| Concern | Baseline rule | Required Drogon treatment |
| --- | --- | --- |
| Mixed client/runtime versions | `docs/reference/remote-wire-compatibility.md` says mixed versions are normal: optional JSON fields are safe only when optional; new stream opcodes require capability negotiation; host-published content changes are wire changes. | **Minimally extend** existing RPC payloads with optional fields and capability gates. Avoid new stream opcodes for Recipe/meeting metadata. Keep unknown/absent distinct from explicit null where that carries liveness meaning. |
| Automation owner skew | `automation` RPC methods use `AUTOMATION_OWNER_FENCING_RUNTIME_CAPABILITY`; old clients receive the base automation projection and owner metadata is optional. | **Reuse unchanged** owner fence/capability fallback. Never require a new Bot field from an old client. |
| SSH execution | `docs/reference/ssh-execution-boundary.md` assigns execution ownership to the execution host. Loss of contact is `unverifiable`, not proof of death. | **Wrap** Recipe/Bot execution at the host-owned route; preserve `live`/`unverifiable`/`exited` vocabulary and pane/session attribution. |
| Folder workspace | `WorkspaceKey`, `FolderWorkspace`, and `resolveFolderWorkspaceHost` distinguish folder scope and fail closed on ambiguous hosts. | **Reuse unchanged** scope keys and host resolver. Never use a repo-only lookup for Recipe, Bot, or meeting records. |
| Windows process/shell | `AGENTS.md` and `docs/reference/windows-setup-shell.md` require safe process helpers, path utilities, `.cmd` setup defaults, and explicit `#!` for POSIX scripts. | **Reuse unchanged** launch/process boundaries. Do not infer runner format from interactive shell or launch `.cmd` through a bare `cmd.exe /c` from Git Bash. |
| Linux native modules | The project requires the Ubuntu 20.04/glibc 2.31 floor. | **Defer** any new native speech/inference dependency until it satisfies the existing packaging floor. |
| Platform support | Orca targets macOS/Linux/Windows; public Mentu and Write That Down source inspected here is macOS-oriented, and WTD is explicitly macOS 13+. | **Wrap** availability detection and host routing. **Defer** claiming cross-platform WTD capture or Mentu binary parity without evidence. |
| Design system | `docs/STYLEGUIDE.md` and `src/renderer/src/assets/main.css` are canonical; shadcn primitives live under `src/renderer/src/components/ui/`. | **Reuse unchanged** tokens/primitives. New Recipe/meeting surfaces belong in the existing shell and quiet monochrome system. |

## Baseline decision

The thin fork has viable seams without a parallel architecture: extend Orca's
existing route and plus-menu projections, register normal unified tabs, route
workspace/harness work through current host-aware abstractions, keep Orca's
single automation scheduler, invoke Mentu's JSON/CLI/run records, and bridge
Write That Down's protocol-shaped core while leaving its SwiftUI and Pi layers
in their separate repository. Everything else is a compatibility or product
boundary to preserve or defer.
