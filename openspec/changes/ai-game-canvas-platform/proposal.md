## Why

AI game creation needs a workspace where users can iterate with an agent while directly inspecting and adjusting the generated game state. A split interface with a live, debuggable canvas turns generation from a blind prompt-response loop into an interactive production workflow.

## What Changes

- Add an AI game generation workspace modeled after the Codex client: a left-side conversation panel for agent interaction and a larger right-side game canvas.
- Add an interactive preview area that runs the generated HTML game, supports pause/resume, and enters visual debug mode while paused.
- Allow users to drag editable elements in the paused HTML game preview, including UI components, static sprites, and dynamic asset instances such as Spine characters.
- On resume, submit the adjusted element placement data to the agent so it modifies the generated game code or configuration, reloads the HTML game, and continues playback from the updated result.
- Integrate the backend with the external OpenGame runtime at `C:\Code\personal\OpenGame-main` as a headless game-generation worker.
- Preserve OpenGame's game-specific skill chain for design documents, art asset planning/generation, code generation, build validation, and repair while avoiding its heavier CLI product shell.
- Replace placeholder stage handlers with real OpenGame SDK or non-interactive stream execution so user prompts produce actual generated game projects.
- Ensure generated previews, artifact manifests, and placement-edit code updates come from real OpenGame output rather than mocked demo files.
- Establish contracts for syncing conversation events, runtime game state, canvas controls, and debug edits.

## Capabilities

### New Capabilities
- `agent-workspace-ui`: Covers the split-screen AI game generation workspace, including conversation layout and canvas layout behavior.
- `interactive-game-canvas`: Covers generated HTML game preview, pause/resume controls, visual debug mode, and draggable editable element adjustment.
- `opengame-runtime-integration`: Covers backend coordination with OpenGame as a headless worker, including session lifecycle, staged generation, agent messages, generated HTML game output, code modification requests, state updates, and debug edit submission.

### Modified Capabilities

None.

## Impact

- Frontend application structure, layout, state management, and canvas interaction components.
- Backend runtime adapter/service layer for launching or connecting to `C:\Code\personal\OpenGame-main` without depending on its interactive CLI UI.
- OpenGame-compatible output contracts for design documents, asset manifests, editable element manifests, preview artifacts, build reports, and repair results.
- Real OpenGame invocation, generated project capture, actual preview serving, and integration smoke tests.
- API or IPC contracts for chat messages, generated HTML game preview URLs, editable element metadata, pause/resume commands, and coordinate-based placement edits.
- Test coverage for workspace behavior, HTML preview controls, editable element drag adjustment, code modification requests, preview reloads, and runtime adapter error handling.
