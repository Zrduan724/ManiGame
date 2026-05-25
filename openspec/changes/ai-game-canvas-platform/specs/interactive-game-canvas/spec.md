## ADDED Requirements

### Requirement: Generated HTML Game Preview
The system SHALL render the generated HTML game in the canvas area from an authoritative preview URL or preview artifact provided by the backend.

#### Scenario: Preview is received
- **WHEN** the frontend receives a generated HTML game preview for the active session
- **THEN** the canvas area loads that preview for the same session

#### Scenario: Updated preview replaces older preview
- **WHEN** the frontend receives a newer generated HTML game preview after code modification
- **THEN** the canvas reloads the preview to match the newer artifact instead of preserving the older preview

### Requirement: Pause And Resume Controls
The system SHALL provide pause and resume controls for the active canvas session.

#### Scenario: User pauses the game
- **WHEN** the user activates the pause control while the game is running
- **THEN** the system sends a pause command and the generated HTML game preview enters visual debug mode after acknowledgement

#### Scenario: User resumes the game
- **WHEN** the user activates the resume control while the game is paused
- **THEN** the system submits pending placement edits, waits for the agent to update code or configuration, reloads the generated HTML game preview, and exits debug mode after acknowledgement

### Requirement: Debug Mode Editable Element Dragging
The system SHALL allow users to select and drag editable elements in the generated HTML game preview only while the session is paused.

#### Scenario: Drag editable element while paused
- **WHEN** the game is paused and the user drags an editable UI component, sprite, or dynamic asset instance to a new position
- **THEN** the canvas previews the new position and records a structured placement edit operation with the element ID, element type, and updated transform

#### Scenario: Drag editable element while running
- **WHEN** the game is running and the user attempts to drag an editable element
- **THEN** the system prevents the drag edit and keeps the runtime state unchanged

### Requirement: Placement Edit Code Application
The system SHALL submit debug placement edits as structured operations and use the agent/runtime to apply them to generated game code or configuration before resuming playback.

#### Scenario: Placement edit is applied
- **WHEN** the user resumes after moving one or more editable elements
- **THEN** the system sends the element IDs, element types, and transform changes to the backend, waits for updated code or configuration, and reloads the resulting HTML game preview

#### Scenario: Placement edit is rejected
- **WHEN** the backend rejects a debug edit
- **THEN** the canvas restores the last authoritative preview state and displays the rejection status through the workspace

### Requirement: Editable Element Metadata
The system SHALL identify editable elements through stable metadata supplied by the generated game or runtime.

#### Scenario: Editable metadata is available
- **WHEN** the generated HTML game exposes editable element metadata
- **THEN** the debug overlay uses stable element IDs, element types, transforms or bounds, and coordinate space to enable placement editing

#### Scenario: Editable metadata is missing
- **WHEN** the generated HTML game does not expose editable element metadata
- **THEN** the system disables placement dragging and reports that the preview is not debug-editable

#### Scenario: Dynamic asset metadata is available
- **WHEN** the generated HTML game exposes a dynamic asset instance such as a Spine character as editable
- **THEN** the debug overlay preserves the runtime asset identity and records placement edits against the instance rather than the underlying skeleton asset
