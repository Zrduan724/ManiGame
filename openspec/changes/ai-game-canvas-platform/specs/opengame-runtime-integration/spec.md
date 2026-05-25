## ADDED Requirements

### Requirement: Runtime Configuration
The system SHALL configure the OpenGame runtime location and default it to `C:\Code\personal\OpenGame-main`.

#### Scenario: Runtime path is not overridden
- **WHEN** the backend starts without a custom runtime path
- **THEN** it uses `C:\Code\personal\OpenGame-main` as the OpenGame runtime path

#### Scenario: Runtime path is invalid
- **WHEN** the configured runtime path does not exist or lacks a runnable OpenGame entry point
- **THEN** the backend reports a runtime configuration error to the active workspace session

### Requirement: Runtime Session Lifecycle
The system SHALL create, track, and terminate OpenGame-backed generation sessions through a backend runtime adapter.

#### Scenario: Create generation session
- **WHEN** the user starts a new game generation workflow
- **THEN** the backend creates a ManiGame session and initializes the corresponding OpenGame runtime context

#### Scenario: End generation session
- **WHEN** the user or system ends a generation session
- **THEN** the backend releases associated runtime process and session resources

### Requirement: Headless Worker Integration
The system SHALL integrate OpenGame as a headless game-generation worker rather than depending on its interactive CLI product shell.

#### Scenario: Headless runtime path is available
- **WHEN** the backend starts an OpenGame-backed job
- **THEN** it uses the TypeScript SDK or non-interactive JSON stream mode when available

#### Scenario: CLI process fallback is required
- **WHEN** only the OpenGame CLI process path is usable
- **THEN** the backend wraps it behind the same runtime adapter contract and does not expose CLI UI details to the frontend

#### Scenario: CLI product feature is unrelated
- **WHEN** OpenGame exposes terminal UI, theme, session picker, extension management UI, or auto-update behavior
- **THEN** ManiGame does not depend on that behavior for runtime correctness

### Requirement: Staged Generation Operations
The system SHALL coordinate OpenGame work through explicit staged operations with defined inputs, outputs, and status events.

#### Scenario: Create game design
- **WHEN** a new user prompt starts a game generation workflow
- **THEN** the backend requests a design stage that produces a game design artifact for the session

#### Scenario: Generate playable preview
- **WHEN** design and asset planning are complete
- **THEN** the backend requests code generation and preview build stages that produce a playable HTML preview artifact

#### Scenario: Repair generated game
- **WHEN** build or browser validation fails
- **THEN** the backend requests a repair stage that uses failure logs and emits updated status

#### Scenario: Apply placement edits
- **WHEN** the frontend submits placement edits from visual debug mode
- **THEN** the backend requests a placement edit stage that updates generated code or configuration before producing a refreshed preview

### Requirement: Real OpenGame Invocation
The system SHALL invoke the real OpenGame runtime for generation and edit stages in normal product mode.

#### Scenario: Prompt starts real generation
- **WHEN** the user submits a game generation prompt
- **THEN** the backend invokes OpenGame through the selected SDK, non-interactive JSON stream, or wrapped CLI entrypoint with the session workspace as the working directory

#### Scenario: Runtime stream is captured
- **WHEN** OpenGame emits assistant messages, tool calls, file changes, build progress, or errors
- **THEN** the backend records those events and streams normalized status updates to the active workspace session

#### Scenario: OpenGame invocation fails
- **WHEN** the selected OpenGame entrypoint exits with an error or cannot run due to missing configuration
- **THEN** the backend marks the stage as failed and surfaces the real error instead of creating mock success artifacts

### Requirement: No Placeholder Completion
The system SHALL NOT treat placeholder demo artifacts as a successful generated game in normal product mode.

#### Scenario: Stage handler produces only placeholder output
- **WHEN** a generation stage does not invoke OpenGame and only writes built-in demo files
- **THEN** the backend does not mark the stage as successfully completed for a user prompt

#### Scenario: Test mode uses mock output
- **WHEN** the runtime is explicitly running in mock or test mode
- **THEN** placeholder artifacts MAY be produced but MUST be labeled as mock output and excluded from production readiness checks

### Requirement: Generated Project Capture
The system SHALL capture real generated project files from OpenGame output and make them available to ManiGame.

#### Scenario: OpenGame generates source files
- **WHEN** OpenGame completes code generation
- **THEN** the backend locates the generated HTML game source and records it under the session source workspace

#### Scenario: Preview entrypoint is found
- **WHEN** a generated game contains a playable HTML entrypoint or build output
- **THEN** the backend serves that real preview artifact to the frontend

#### Scenario: Preview entrypoint is missing
- **WHEN** OpenGame completes but no playable HTML preview can be found
- **THEN** the backend marks preview preparation as failed and exposes the missing artifact reason

### Requirement: Runtime Artifact Contract
The system SHALL consume stable artifacts emitted by OpenGame worker jobs instead of parsing interactive CLI output.

#### Scenario: Worker emits required artifacts
- **WHEN** an OpenGame worker job completes a generation or edit stage
- **THEN** the backend reads session artifacts for design, assets, editable elements, preview output, and build status when those artifacts are produced

#### Scenario: Required artifact is missing
- **WHEN** a required artifact for the current stage is missing
- **THEN** the backend emits a recoverable runtime event identifying the missing artifact and does not advance the session to a ready state

### Requirement: Agent Message Forwarding
The system SHALL forward user prompts and placement edit instructions from ManiGame sessions to the OpenGame runtime and stream runtime responses back to the workspace.

#### Scenario: Prompt forwarded to runtime
- **WHEN** the backend receives a user prompt for an active session
- **THEN** it forwards the prompt to the OpenGame runtime and associates runtime output with the same session

#### Scenario: Runtime emits error
- **WHEN** OpenGame emits a process, build, or generation error
- **THEN** the backend converts the error into a session event visible to the workspace

### Requirement: Canvas State Synchronization
The system SHALL normalize OpenGame runtime output into generated HTML game preview artifacts and editable element metadata for the active session.

#### Scenario: Runtime produces playable HTML
- **WHEN** OpenGame produces or updates a playable HTML game
- **THEN** the backend emits a preview artifact containing the session ID, version, preview URL, and editable element metadata when available

#### Scenario: Preview cannot be prepared
- **WHEN** runtime output cannot be served as a generated HTML preview
- **THEN** the backend emits a recoverable status event and keeps the previous authoritative preview unchanged

### Requirement: Runtime Command Handling
The system SHALL translate pause, resume, and placement edit commands into runtime adapter calls and return acknowledged results to the frontend.

#### Scenario: Pause command acknowledged
- **WHEN** the frontend requests pause for an active session
- **THEN** the backend forwards the command through the adapter and returns the acknowledged runtime state

#### Scenario: Placement edit forwarded
- **WHEN** the frontend submits a debug edit operation for an active paused session
- **THEN** the backend forwards the element transform changes to OpenGame as an agent code or configuration modification instruction and returns the resulting runtime status

### Requirement: Code Update Preview Reload
The system SHALL reload the generated HTML game preview after OpenGame applies placement edits to code or configuration.

#### Scenario: Code update succeeds
- **WHEN** OpenGame modifies the generated code or configuration from placement edits and produces a new preview
- **THEN** the backend emits the new preview artifact and the frontend resumes from the updated preview

#### Scenario: Code update fails
- **WHEN** OpenGame fails to modify code or configuration or rebuild the preview from placement edits
- **THEN** the backend emits a failure event and the frontend remains paused on the previous preview state
