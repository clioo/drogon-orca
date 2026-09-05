# Product

## Register

product

## Users

Drogon serves developers and engineering maintainers who run several coding harnesses locally and need to understand, steer, and verify agentic work without leaving their development environment. Their primary workflow is moving between repository-backed sessions, lightweight questions, structured Mentu recipes, persistent Bots, and optional meeting context while retaining control of local files and execution.

## Product Purpose

Drogon is a local-first, thin fork of Orca. It preserves Orca's proven workspace, terminal, pane, and harness experience while making Mentu workflow structure, responsibility, verification, evidence, recovery, duration, and trustworthy usage provenance visible. It adds Quick Sessions, persistent Bots with responsibilities, and an optional read-only bridge to Write That Down meeting artifacts. Success means these capabilities feel like natural extensions of Orca and remain inexpensive to carry across upstream updates.

## Brand Personality

Familiar, accountable, quietly playful. Drogon should feel dependable and technically candid during serious engineering work, with restrained Game of Thrones character in Bot identities and small moments—not in core terminology or interaction mechanics.

## Anti-references

- A wholesale Orca redesign, a new editor shell, or a dashboard that displaces the existing workspace.
- Generic AI-product ornament: glass panels, decorative gradients, oversized metrics, excessive cards, or motion without state meaning.
- Themed language or character art that obscures ordinary engineering concepts.
- UI that presents guessed harness capabilities, model availability, Mentu semantics, token counts, or meeting state as deterministic facts.
- Duplicated capture, transcription, chat, scheduler, or workspace systems when Orca, Mentu, or Write That Down already owns the capability.

## Design Principles

1. **Orca evolved.** Rename, prune, and extend established patterns before inventing new ones.
2. **Evidence over theater.** Distinguish exact, estimated, unavailable, formal, and inferred states wherever provenance matters.
3. **The work stays central.** Recipes, Meetings, Bots, and Quick Sessions enter the existing shell and lead users back to executable workspace context.
4. **Progressive capability.** Keep common paths direct; reveal harness, model, responsibility, and evidence detail only when it helps a decision.
5. **Local authority.** Keep user files, execution, and optional integrations local, explicit, and safely owned.

## Bot creation UX

Bot creation should feel brief and obvious inside Drogon's existing shell. The
reference images establish a minimalist principle, not a Hermes layout to copy.

- The primary flow is a compact, single-screen identity setup. Keep the useful
  choices visible and move harness/model policy, instructions, memories, and
  responsibilities into progressive disclosure or an advanced section. Avoid
  long explanatory paragraphs and a form that feels like a configuration
  console.
- The identity choice is a preloaded Game of Thrones character preset. Each
  preset has a maintainer-approved local character image and a canonical
  character name. The first slice does not need image generation, upload, or
  pet/avatar modes, and it must not depend on a network image at runtime.
- The custom name is optional when a character is selected. An empty name uses
  the selected character's canonical name; a supplied name is a deliberate
  display-name override. Editing the name must not replace the selected
  character image or silently invent a different identity.
- A compatibility `No preset` path may remain only where existing data requires
  it; it must not fabricate a Game of Thrones image or name. The normal new-Bot
  path should make the preloaded character choices discoverable immediately.
- Keep Drogon's established Orca-derived typography, controls, spacing, and
  quiet visual system. Minimal means less cognitive load and less copy, not a
  second product shell or a visual clone of Hermes.

### Bot creation acceptance

- The loaded character catalog renders deterministically and selecting a
  character updates its image and default name.
- Creating with the name blank persists the selected character's canonical
  name; creating with a custom name persists the override and the same image.
- Reloading the Bots view preserves the character, name, and identity fields.
- The flow is tested through Drogon's existing Electron surface and the
  local-model validation gate. Live Spark checks remain bounded functional
  smoke tests; token-abuse/exhaustion, maximum-context, concurrency,
  retry-storm, benchmark, load, and stress scenarios are recorded as
  `SKIPPED_LOCAL_SPARK`.

## Accessibility & Inclusion

Preserve Orca's keyboard-first navigation, visible focus treatment, light and dark themes, touch-safe controls, and reduced-motion behavior. New states must not depend on color alone, loading and empty states must remain understandable to assistive technology, and user-facing text should meet WCAG AA contrast against the existing tokenized surfaces. Platform-specific capabilities must be stated plainly without making the rest of the product unusable.
