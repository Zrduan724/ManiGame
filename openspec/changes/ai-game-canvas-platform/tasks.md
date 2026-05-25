## 1. Project Foundation

- [x] 1.1 Confirm the ManiGame app scaffold and choose the frontend/backend structure used by the implementation.
- [x] 1.2 Add shared session, message, runtime event, preview artifact, editable element metadata, canvas command, and placement edit types.
- [x] 1.3 Add configuration for the OpenGame runtime path with `C:\Code\personal\OpenGame-main` as the default.
- [x] 1.4 Add validation for runtime path existence and runnable OpenGame entry point detection.
- [x] 1.5 Define per-session project workspace layout for generated source, artifacts, preview output, logs, and temporary runtime files.
- [x] 1.6 Define the runtime artifact contract for `game-design.md`, `asset-manifest.json`, `editable-elements.json`, preview output, and `build-report.json`.

## 2. Backend Runtime Adapter

- [x] 2.1 Spike the minimal OpenGame headless path using the TypeScript SDK or non-interactive JSON stream and record the required settings, skills, tools, and environment variables.
- [x] 2.2 Implement a runtime adapter interface for creating sessions, running staged generation jobs, pausing previews, applying placement edits through code or configuration updates, resuming previews, and ending sessions.
- [x] 2.3 Implement the OpenGame adapter around the configured runtime path without exposing OpenGame process or CLI UI details to the frontend.
- [x] 2.4 Keep any CLI process fallback behind the same adapter contract and disable dependence on terminal UI, themes, session picker, extension management UI, and auto-update behavior.
- [x] 2.5 Normalize OpenGame progress, errors, generated output, and playable state into ManiGame session events.
- [x] 2.6 Normalize playable runtime output into authoritative HTML preview artifacts with session ID, version, preview URL, and editable element metadata.
- [x] 2.7 Add backend handling for missing artifacts and preview preparation failures that preserves the previous authoritative preview.
- [x] 2.8 Define or inject a ManiGame debug bridge/manifest for generated games to expose editable element IDs, element types, source hints, transforms or bounds, layers, and coordinate spaces.
- [x] 2.9 Include support in the metadata model for UI components, static sprites, and dynamic asset instances such as Spine characters.

## 3. Generation Pipeline

- [x] 3.1 Implement `create-design` stage that turns the user prompt into a session design artifact.
- [x] 3.2 Implement `plan-assets` stage that produces an asset manifest and generation status.
- [x] 3.3 Implement `generate-code` stage that creates or updates the HTML game project from the design and asset manifest.
- [x] 3.4 Implement `build-preview` stage that builds or serves the generated HTML game and emits a preview artifact.
- [x] 3.5 Implement `repair-build` stage that uses build/browser validation logs to ask OpenGame to fix generated code.
- [x] 3.6 Implement `apply-placement-edits` stage that converts editable element placement edits into code or configuration changes.

## 4. Backend API And Streaming

- [x] 4.1 Add an endpoint or handler to create and select game generation sessions.
- [x] 4.2 Add an endpoint or handler to submit user prompts to the active session.
- [x] 4.3 Add an event stream for runtime progress, agent messages, stage transitions, errors, preview artifacts, and editable element metadata.
- [x] 4.4 Add pause and resume command handlers that return acknowledged runtime state.
- [x] 4.5 Add placement edit submission handling for paused sessions that asks the agent to modify generated code or configuration and returns accepted and rejected result paths.
- [x] 4.6 Add preview reload handling after successful code modification.
- [x] 4.7 Add cleanup handling for ending sessions and releasing runtime resources.

## 5. Workspace UI

- [x] 5.1 Build the split workspace shell with a left conversation panel and larger right canvas region.
- [x] 5.2 Ensure the canvas remains the primary region on supported desktop viewport resizing.
- [x] 5.3 Implement responsive behavior for smaller viewports while preserving access to both conversation and canvas.
- [x] 5.4 Implement conversation message input, submit behavior, runtime progress rendering, and chronological event display.
- [x] 5.5 Synchronize conversation and canvas state when the active session changes.
- [x] 5.6 Show a session-specific empty or loading canvas state when no generated HTML preview is available.

## 6. Interactive Canvas

- [x] 6.1 Implement canvas rendering for authoritative generated HTML game previews.
- [x] 6.2 Replace older preview state when a newer authoritative preview artifact arrives.
- [x] 6.3 Add pause and resume controls wired to backend acknowledgements.
- [x] 6.4 Add paused visual debug mode state and visual affordances for editable elements.
- [x] 6.5 Implement drag preview for editable elements only while paused.
- [x] 6.6 Prevent drag edits while the game is running.
- [x] 6.7 Convert completed drags into structured placement edit operations with element ID, element type, previous transform, next transform, coordinate space, and viewport metadata.
- [x] 6.8 On resume, submit pending placement edits and show an applying state while the agent modifies code or configuration.
- [x] 6.9 Reload the updated generated HTML preview after accepted placement edits.
- [x] 6.10 Restore the previous authoritative preview state and show status when a placement edit is rejected.

## 7. Verification

- [x] 7.1 Add tests for runtime path validation and adapter error reporting.
- [x] 7.2 Add tests for headless OpenGame adapter selection and CLI fallback isolation.
- [x] 7.3 Add tests for staged generation status, required artifact detection, missing artifact handling, and resource cleanup.
- [x] 7.4 Add tests for pause/resume command handling, placement edit submission, code/config update success, and code/config update failure.
- [x] 7.5 Add frontend tests for workspace layout, session synchronization, empty canvas state, and conversation event ordering.
- [x] 7.6 Add frontend tests for HTML preview rendering, editable element metadata handling, paused-only element dragging, accepted preview reload, and rejected edit rollback.
- [x] 7.7 Run the project lint, typecheck, and test commands available after the app scaffold is established.

## 8. Real OpenGame Runtime Integration

- [x] 8.1 Replace placeholder `OpenGameAdapter` stage handlers with a real runtime invocation path using the OpenGame TypeScript SDK or non-interactive JSON stream.
- [x] 8.2 Configure each OpenGame invocation with the ManiGame session source workspace as `cwd` and the required OpenGame environment/settings.
- [x] 8.3 Forward the user's prompt to OpenGame with the Game Skill context enabled so OpenGame, not ManiGame placeholder code, creates the design, assets, and game source.
- [x] 8.4 Stream OpenGame assistant messages, tool calls, progress, file changes, build output, and errors into ManiGame runtime events.
- [x] 8.5 Capture real OpenGame-generated files into the session workspace and reject stage success if no real runtime output was produced.
- [x] 8.6 Detect the real generated HTML preview entrypoint or build output and serve it as the session preview artifact.
- [x] 8.7 Generate or extract `game-design.md`, `asset-manifest.json`, `editable-elements.json`, and `build-report.json` from real OpenGame output.
- [x] 8.8 Convert placement edits into an OpenGame follow-up instruction against the existing generated project.
- [x] 8.9 Verify OpenGame modifies the real generated source/configuration for placement edits before reloading the preview.
- [x] 8.10 Add a production-mode guard that prevents mock/placeholder artifacts from satisfying generation stages.
- [x] 8.11 Add an integration smoke script or test that sends a prompt, waits for real OpenGame output, and verifies a playable HTML preview is served.
- [x] 8.12 Add failure-path coverage for missing OpenGame credentials/tools, runtime process failure, missing generated preview, and failed placement-edit code updates.
- [ ] 8.13 Run the app manually with a real prompt and confirm the right preview is generated by OpenGame rather than the built-in demo.
