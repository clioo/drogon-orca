# Drogon thin-fork boundary and guardrails

## Purpose

This checklist keeps the fork small while the upstreams continue to evolve.
`Orca evolved` is the operating assumption: Drogon inherits Orca's shell,
workspace, tab, host, and automation architecture and adds narrow projections
where the product contract requires them. A fork is acceptable only when the
new behavior remains attributable to an existing owner or to a clearly wrapped
external boundary.

The companion baseline is
`.mentu/reports/upstream-baseline.md`; its seam dispositions are normative for
this checklist. The checklist is architecture-only and does not authorize
product-code changes by itself.

## Thin-fork guardrail checklist

### Shell, navigation, and visual ownership

- [ ] Keep `src/renderer/src/App.tsx` — `App`,
  `src/renderer/src/app-shell/AppWorkspaceShell.tsx` — `AppWorkspaceShell` and
  `ActivePage`, and `AppRootSurfaces` as the shell and route owners.
- [ ] Add SESSIONS/BOTS/MEETINGS through the existing `activeView`/view-action/
  `ActivePage` seams, with safe persisted-view fallback and existing sidebar,
  titlebar, overlay, and right-sidebar behavior.
- [ ] Apply `docs/STYLEGUIDE.md`, `src/renderer/src/assets/main.css`, and the
  existing shadcn primitives to every new page or dialog.
- [ ] Explicitly reject a **standalone visual shell**. No second Electron window
  chrome, independent navigation tree, or copied Orca layout is allowed.

### Unified tabs and workspace behavior

- [ ] Keep `Tab`, `TabGroup`, and `TabGroupLayoutNode` in
  `src/shared/tab-types.ts` as the only tab graph.
- [ ] Add Recipe/meeting entries through `TabBarCreateEntry`,
  `tab-create-menu-options.ts`, and
  `use-tab-bar-create-menu-controller.ts`; keep `TabGroupPanel` and
  `TabGroupSplitLayout` as the split/focus owners.
- [ ] Make a new content type obey existing `activateTab`, MRU focus, preview/
  pin, `closeUnifiedTab`, dirty-close, group collapse, and persistence behavior.
- [ ] Persist through `workspace-session-schema.ts`, `workspace-session.ts`, and
  `session-write-subscriber.ts`; do not create a Recipe or meeting tab store.
- [ ] Use `WorkspaceKey` and `FolderWorkspace` for both Git worktrees and folder
  workspaces. A folder path is not a synthetic branch, and a repository is not
  assumed to exist.
- [ ] Route workspace creation and startup through `createCreateWorktree`,
  `runCreateAttempt`, `WorktreeStartupLaunch`, `AgentStartupPlan`, and
  `launchAgentInNewTab` as applicable.

### Mentu workflow ownership

- [ ] Keep `.mentu/recipes`, `.mentu/prompts`, and `.mentu/runs` as the canonical
  file roots defined by `RecipePaths` in public `mentu-recipes`.
- [ ] Use the installed `mentu-recipes` CLI and its `RecipeDefinition`,
  `RecipeStep`, `RecipeNode`, `RecipeStore`, and `RecipeRunner` semantics. The
  Orca UI may project/edit JSON but may not invent a competing graph or rewrite
  unknown fields away.
- [ ] Preserve `depends_on` topological ordering, child recipe DAGs, retries,
  `completion_keyword`, adapter completion policies, deterministic `verify`,
  and `expected_changes` quarantine/commit behavior.
- [ ] Treat `.mentu/runs/<run-id>/run.json`, `state.json`, `baseline.json`,
  `events.jsonl`, and step output files as evidence. Link or project them; do not
  replace them with a database-only history.
- [ ] Explicitly reject a **proprietary workflow format**. No `DrogonRecipe`,
  hidden graph database, private prompt DSL, or incompatible serializer may
  become the source of truth.
- [ ] Explicitly reject **fake Commitment Protocol semantics**. A process exit,
  UI checkmark, or `run.json` outcome must not be presented as a hash-chained
  commitment, trust score, or ledger entry unless a real upstream protocol is
  actually available and integrated.
- [ ] Keep the public runner's stated limits visible: no private intelligence,
  hash-gated commitment, append-only ledger, or per-step worktree isolation is
  implied by the local JSON runner.

### Automation and Bot ownership

- [ ] Use `src/main/automations/service.ts` — `AutomationService` — for all
  scheduled work, including Bot schedules and new-per-run workspace creation.
- [ ] Reuse `automation-definition-operations.ts`,
  `automation-run-operations.ts`, `automation-run-writer.ts`, and
  `run-completion-watcher.ts` for persistence, retention, attribution, and
  completion observation.
- [ ] Preserve `runContext`, `sourceContext`, execution-target generation,
  workspace display snapshots, terminal session/pane/PTY identifiers, and usage
  attribution when a Bot rotates harness sessions.
- [ ] Use `automation-owner-projection.ts`, `automation-list-scope.ts`, and
  `assertAutomationOwnerFence` for desktop/runtime/SSH ownership. Optional new
  owner metadata must remain compatible with clients that do not know it.
- [ ] Explicitly reject a **second scheduler**. No Drogon cron timer, separate
  Bot queue, Mentu scheduler, or meeting scheduler may compete with
  `AutomationService`.
- [ ] Do not infer process death from a lost SSH/control-plane connection. The
  only valid execution verdicts are `live`, `unverifiable`, and `exited`.

### Audio, meetings, and Write That Down

- [ ] Keep Orca dictation on its current `SpeechModelManifest`/`ModelManager`/
  `SttService`/worker/IPC boundary. Do not fork the existing Parakeet catalog or
  add a second global dictation pipeline.
- [ ] Detect/reuse the separate Write That Down installation and its
  `~/Transcripts` root; treat transcript files as companion-owned artifacts.
- [ ] Prefer the companion's `WriteThatDownKit` contracts:
  `SessionOrchestrator`, `AudioCapturing`, `TranscriptionEngine`,
  `TranscriptWriting`, and `TranscriptWriter`.
- [ ] Keep the companion's `Presentation/` SwiftUI surfaces and Pi assistant/
  provider bridge outside the Orca shell. A meeting page may read/project
  artifacts and invoke a narrow adapter, but it does not own those layers.
- [ ] Explicitly reject a **rewrite of Write That Down**. Do not copy its
  `SessionOrchestrator`, macOS capture, transcript writer, SwiftUI shell, or Pi
  integration into Drogon.
- [ ] Avoid duplicate Parakeet downloads. Compare model/cache ownership before
  adding any download path; no meeting feature may silently create a second
  model store.

## Boundary ownership matrix

| Concern | Owner to preserve | Drogon may do | Drogon must not do |
| --- | --- | --- | --- |
| Window/chrome/routes | Orca `App`, `AppWorkspaceShell`, view store, root surfaces | Add a route/page projection | Build a standalone visual shell |
| Tabs/splits/close | Orca unified tab store and `TabGroupPanel`/`TabGroupSplitLayout` | Add typed menu/content projection | Maintain a parallel tab graph or close path |
| Git/folder workspace identity | Orca worktree/folder-workspace creation and host resolver | Add metadata/provenance and use existing APIs | Pretend folders are worktrees or run blind on ambiguous hosts |
| Harness process launch | Orca `TuiAgent`, launch command/startup plans, host route | Wrap a Bot/Recipe/meeting launch | Spawn an untracked per-feature runner or bypass SSH/Windows process rules |
| Schedule | Orca `AutomationService` | Add optional owner/projection metadata | Add a second scheduler |
| Automation evidence | Orca automation persistence plus Mentu run records for Mentu work | Project/link records | Collapse host/pane attribution or manufacture completion |
| Recipe source | Mentu JSON and `mentu-recipes` CLI | Discover, edit-preserving-unknowns, run, and project | Create a proprietary workflow format |
| Commitment Protocol | Only a real upstream protocol, if later integrated | Display truthful evidence/status | Claim ledger/trust/commitment semantics from local run evidence |
| Dictation | Orca speech service and Parakeet catalog | Reuse existing model/service | Duplicate model/download/session pipelines |
| Meeting capture/transcripts | Separate Write That Down repository and `WriteThatDownKit` | Detect, read, and wrap its file/protocol boundaries | Rewrite WTD or move its UI into Orca |
| SwiftUI/Pi | Write That Down companion | Keep optional bridge contracts | Port the SwiftUI shell or embed a second Pi product surface |

## Compatibility gates before implementation

1. **Mixed versions:** any new RPC field is optional; any behavior that requires
   a capability is negotiated; no new stream opcode is sent without negotiation;
   changed host-published content is reviewed as a wire change. Use the existing
   owner-fencing capability pattern.
2. **SSH:** the execution host owns execution and the client only projects it.
   Preserve `live`/`unverifiable`/`exited`; a lost relay is never an `exited`
   signal. Keep terminal pane/session identity in automation runs.
3. **Folder workspaces:** every lookup, tab key, run attribution, and owner
   projection accepts `folder:<id>` as well as `worktree:<id>`. Host ambiguity
   fails closed.
4. **macOS/Linux/Windows:** use path utilities, platform-aware shortcut labels,
   existing safe child-process helpers, and the documented Windows `.cmd`/`#!`
   setup behavior. Do not make public macOS-only Mentu/WTD source appear
   cross-platform by changing labels alone.
5. **Model ownership:** before any speech/meeting change, identify which existing
   cache owns the selected Parakeet manifest and prove that the new path will not
   download a duplicate.
6. **Unknown data:** preserve unknown recipe fields when editing JSON and treat
   absent mixed-version fields as unknown rather than as explicit negative state.
7. **Failure truthfulness:** a missing CLI, unavailable host, lost terminal, or
   unsupported platform is a visible unavailable/unverifiable outcome, never a
   fabricated successful run or commitment.

## Stop conditions

Stop and revisit the boundary if a design requires any of the following:

- a new top-level window to show a Drogon feature;
- a new persistent tab/workspace/automation database unrelated to the existing
  Orca stores;
- a JSON format whose files cannot be run by `mentu-recipes`;
- a status named “committed” or “trusted” without real Commitment Protocol
  evidence;
- a timer/queue that schedules work outside `AutomationService`;
- copied SwiftUI, Pi, audio-capture, or transcript-writing implementation from
  Write That Down;
- a new remote frame/opcode without capability negotiation;
- a code path that treats SSH loss as process exit or that drops folder-workspace
  identity.

## Review sign-off

Before a subsequent implementation recipe is approved, reviewers should be able
to point from each new file to one owner in the baseline report and classify the
change as reuse unchanged, minimally extended, wrapped, hidden, or deferred.
If it cannot be classified, the proposed change is outside the thin-fork
boundary and should not proceed.
