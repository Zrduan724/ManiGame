## Context

ManiGame is starting with an OpenSpec-only project skeleton. The requested product is an AI game generation platform with a Codex-like workspace: conversation on the left and an interactive game canvas as the primary area on the right.

The backend must use `C:\Code\personal\OpenGame-main` as the agent runtime. That project is a Node >=20 monorepo exposing an `opengame` bin, a TypeScript SDK, non-interactive JSON streaming, and scripts for start, build, test, and integration workflows. ManiGame should integrate with it through a small runtime adapter boundary instead of copying OpenGame internals.

The main value to preserve is OpenGame's game-specific generation capability: design document generation, asset planning/generation, game code generation, build validation, browser verification, and repair workflows. The parts to avoid depending on are the heavy product shell around that capability, such as the Ink terminal UI, CLI session picker, command palette, interactive extension management, terminal themes, broad i18n surface, auto-update flow, and command-line permission UX.

## Goals / Non-Goals

**Goals:**

- Provide a single workspace view where users can chat with an agent while watching the generated HTML game preview.
- Make the canvas the primary surface, with pause/resume controls and debug behavior while paused.
- Support direct editable element repositioning in debug mode and send those placement edits back to the agent so it can modify generated code or configuration.
- Isolate OpenGame process/session management behind a backend adapter so the frontend does not depend on runtime implementation details or CLI product shell behavior.
- Define stable contracts for session lifecycle, chat events, staged generation, preview artifacts, editable element metadata, runtime status, canvas controls, and debug edits.

**Non-Goals:**

- Reimplement OpenGame's generation pipeline inside ManiGame.
- Fork and aggressively delete OpenGame internals before the integration path is proven.
- Build a general multiplayer editor or collaborative review system.
- Ship a full asset authoring suite, timeline editor, or code editor in this change.
- Support arbitrary external runtimes beyond the configured OpenGame runtime path.
- Persist long-term project history beyond the minimum session/project records needed for this workflow.

## Decisions

### Use a Split Workspace Shell

The frontend will use a two-pane application shell with a fixed-width conversation panel and a fluid canvas region. The canvas region remains the largest area at desktop sizes and becomes the primary view on smaller screens, with conversation available through a responsive panel or tab.

Alternative considered: a dashboard with separate chat and preview pages. This would reduce layout complexity, but it would break the core iteration loop where the agent response and game state need to be seen together.

### Treat the Canvas as an HTML Game Preview Plus Visual Debug Overlay

The canvas area will host the generated HTML game preview, preferably in a controlled iframe or equivalent preview container. In running mode, the preview behaves like the playable game. In paused mode, ManiGame overlays a visual debug layer that lets the user select and drag registered editable elements. Editable elements can include UI components, static sprites, and dynamic asset instances such as Spine characters.

Alternative considered: rendering a separate abstract scene graph instead of the actual HTML game. That would make editing easier, but it would disconnect the user from the real generated result. The preview should be the generated game itself, with a debug overlay layered above it.

### Resume Means Apply Placement Edits Through the Agent

Dragging an editable element will produce a structured placement edit such as `moveElement` with session ID, element ID, element type, previous transform, next transform, coordinate space, viewport dimensions, and timestamp. When the user clicks resume, ManiGame submits the collected edits to the backend. The backend asks the agent/OpenGame runtime to modify the generated game code or data configuration, waits for the updated build or HTML output, then reloads the preview and resumes playback.

Alternative considered: directly patching DOM styles in the preview and keeping those changes client-side. That gives immediate feedback, but it is not durable. The product promise is stronger if visual edits become code changes made by the agent.

### Require Generated Games to Expose Editable Element Metadata

Generated HTML games should expose metadata for debug-editable elements, either through a manifest emitted with the build or a small runtime bridge such as `window.__MANIGAME_DEBUG__`. Each editable element needs a stable ID, element type, source hint, transform or bounds, coordinate space, layer/depth when relevant, and edit constraints. For the first version, focus on position edits for registered editable elements; scale, rotation, animation state, and deeper behavior edits can come later.

Alternative considered: inferring editable elements from DOM hit testing or canvas pixel analysis. This can help as a fallback, but it is fragile for canvas-rendered games, Spine runtimes, and hard to translate into source-code changes.

### Introduce an OpenGame Runtime Adapter

The backend will expose a local ManiGame API for sessions, messages, commands, preview artifacts, and debug edits. Internally, an adapter starts or attaches to OpenGame at `C:\Code\personal\OpenGame-main`, manages process lifecycle, translates user prompts to runtime requests, and normalizes runtime output into ManiGame events.

Alternative considered: calling OpenGame directly from the frontend. This would leak filesystem paths and process details to the UI and make browser security, logging, and error handling brittle.

### Use OpenGame as a Headless Worker, Not a Product Shell

ManiGame will treat OpenGame as a headless worker that runs bounded game-generation jobs inside a per-session project workspace. The preferred integration path is the TypeScript SDK or non-interactive JSON stream mode. The fallback path is a CLI process adapter, but only behind the same worker contract.

The worker contract should expose staged operations:

- `create-design`: turn the user prompt into a game design document.
- `plan-assets`: produce an asset manifest and prompts for required art/audio assets.
- `generate-code`: generate or update the HTML game project.
- `build-preview`: build and serve the preview artifact.
- `repair-build`: fix build/runtime failures from logs and browser verification.
- `apply-placement-edits`: apply structured editable element placement changes to code or configuration.

Alternative considered: embedding the full OpenGame CLI UI and driving it like a terminal application. That would preserve behavior quickly, but it would make ManiGame fragile and inherit unrelated CLI complexity.

### Real Runtime Output Is Required

The runtime adapter must not mark generation stages complete by writing placeholder demo files. Placeholder artifacts are acceptable only in isolated unit tests or explicit mock mode. In normal product mode, a user prompt must invoke OpenGame through the selected headless entrypoint, run inside the session workspace, and produce a real generated game project from OpenGame's game-generation skills.

The adapter should capture OpenGame stream events, generated files, build output, and final preview paths. A generation stage is successful only when the session workspace contains actual runtime output that can be traced to the OpenGame invocation for that session.

Alternative considered: keeping placeholder stage handlers as the MVP runtime. That validates the ManiGame shell, but it does not satisfy the product requirement because the platform would not generate games from prompts.

### Define Stable Runtime Artifacts

Each OpenGame worker job should write or emit a small set of ManiGame-readable artifacts:

- `game-design.md`: the agent's design document for the generated game.
- `asset-manifest.json`: planned and generated art/audio assets.
- `editable-elements.json`: editable element metadata for UI, sprites, and dynamic asset instances.
- `preview/index.html` or equivalent preview URL: the generated playable HTML game.
- `build-report.json`: build, validation, and repair status.

These artifacts become the boundary between ManiGame and OpenGame. ManiGame can render UI and make product decisions from them without parsing OpenGame's internal logs or terminal UI.

Alternative considered: scraping logs and generated project files ad hoc. That is faster for a prototype, but it makes later placement editing and preview reload behavior unreliable.

### Translate ManiGame Stages Into OpenGame Prompts

Each stage should generate a concrete OpenGame instruction and run it against the same session workspace. The first integration can use single-turn SDK calls per stage; later versions can move to a long-lived session if that preserves context better.

- `create-design` asks OpenGame to create or update `artifacts/game-design.md`.
- `plan-assets` asks OpenGame to create or update `artifacts/asset-manifest.json` and generate or reference required assets.
- `generate-code` asks OpenGame to create or update the playable HTML game source under `source/`.
- `build-preview` runs the generated project's build/dev preview command or copies static output into `preview/`.
- `repair-build` feeds build/browser errors back to OpenGame and requires code changes before retrying.
- `apply-placement-edits` sends structured placement edits to OpenGame and requires source/config changes plus a refreshed preview.

The adapter should record prompts, stream events, exit status, and touched artifacts in the session logs for debugging.

### Use Event Streaming for Runtime Updates

Runtime messages, build progress, generated artifacts, preview URLs, editable element metadata, and errors will be pushed to the frontend through a streaming channel such as WebSocket or server-sent events. Request/response APIs remain available for commands that need clear acknowledgement, such as pause, resume, and debug edit submission.

Alternative considered: polling for status and preview artifacts. Polling is simpler, but live game generation needs low-latency feedback and a clear event timeline.

## Risks / Trade-offs

- OpenGame runtime interface may not expose a stable programmatic API -> Start with a narrow adapter around CLI/process behavior and keep all runtime assumptions isolated in one module.
- The heavy OpenGame CLI shell may leak into ManiGame if used directly -> Use SDK/non-interactive JSON streaming first and keep CLI process usage behind the worker adapter only.
- OpenGame's valuable skills may be coupled to CLI settings or extension loading -> Add a spike to identify the minimal settings, skills, tools, and workspace files required for game generation.
- SDK/non-interactive invocation may produce output in a location ManiGame does not expect -> Require the adapter to set the session workspace as cwd and discover/copy generated preview output through explicit artifact rules.
- OpenGame may fail or ask for missing credentials/tools -> Surface the exact runtime event to the workspace and keep the session in a failed/retryable state rather than substituting mock output.
- Worker jobs can become too autonomous and hard to productize -> Split generation into staged operations with explicit inputs, outputs, and status events.
- Generated games may not expose editable element metadata -> Define a minimal debug bridge/manifest and make OpenGame prompts/templates produce it for ManiGame-compatible games.
- Dynamic assets such as Spine characters may have transforms split across runtime code, scene config, and skeleton data -> Limit MVP edits to instance placement transforms and include source hints that point to the code or config location to update.
- Drag edits may not map cleanly to generated source code -> Limit MVP edits to registered element position changes and include element IDs plus source hints where possible.
- Resume may feel slow while the agent modifies code and rebuilds -> Show an applying state, keep the edited preview frozen, and only resume after the refreshed HTML game is ready.
- HTML iframe control can be limited by origin or sandboxing -> Serve generated games from a controlled local origin and inject or bundle the debug bridge during generation.
- Windows-specific runtime path can limit portability -> Store the OpenGame path in configuration with `C:\Code\personal\OpenGame-main` as the default for this change.
- The initial ManiGame repo has little existing code structure -> Keep the implementation modular and avoid overfitting to a framework until the app scaffold is known.

## Migration Plan

1. Add configuration for the OpenGame runtime path with a default of `C:\Code\personal\OpenGame-main`.
2. Spike the minimal OpenGame headless execution path and confirm which SDK, JSON stream, settings, skills, and tools are required.
3. Implement backend session, project workspace, and runtime worker adapter boundaries before wiring frontend controls.
4. Define the runtime artifact contract for design, asset manifest, editable element manifest, preview artifact, and build report.
5. Add the workspace shell and mocked generated HTML preview data so UI behavior can be developed independently.
6. Add a debug bridge/manifest contract for editable elements.
7. Replace placeholder stage handlers with real OpenGame SDK/non-interactive invocation and generated project capture.
8. Connect real runtime events and generated HTML preview URLs to the UI.
9. Add pause, drag-to-adjust element placement, resume-to-apply-code-changes, preview reload, and playback continuation.
10. Add an end-to-end smoke test that sends a prompt, waits for OpenGame output, serves the real generated preview, and rejects mock-only completion.

Rollback strategy: keep the runtime adapter behind feature configuration. If OpenGame integration is unstable, the frontend can continue using mocked HTML previews and editable element metadata while the adapter is disabled.

## Open Questions

- Should the OpenGame runtime be launched per project/session, or should ManiGame attach to a long-lived runtime service?
- Which OpenGame entrypoint should be the default: TypeScript SDK, non-interactive JSON stream, or wrapped CLI process?
- Which OpenGame skills/tools are minimally required for ManiGame's game generation flow, and which CLI product features can be disabled?
- What debug bridge or manifest format should OpenGame-generated HTML games expose for editable elements across UI, sprite, and Spine-style runtime objects?
- Can OpenGame reliably modify generated source code or scene configuration from placement edits and rebuild the preview within an acceptable latency?
- Which frontend stack will ManiGame use when implementation begins?
