## ADDED Requirements

### Requirement: Split Workspace Layout
The system SHALL provide a game generation workspace with an agent conversation panel on the left and a larger interactive game canvas area on the right.

#### Scenario: Desktop workspace opens
- **WHEN** a user opens the AI game generation workspace on a desktop viewport
- **THEN** the conversation panel is visible on the left and the canvas area occupies the largest region on the right

#### Scenario: Workspace maintains canvas priority
- **WHEN** the viewport is resized within supported desktop dimensions
- **THEN** the canvas area remains the primary region and does not become smaller than the conversation panel

### Requirement: Agent Conversation Panel
The system SHALL allow the user to send prompts to the game agent and view agent responses, runtime progress, and actionable status updates in the conversation panel.

#### Scenario: User sends a prompt
- **WHEN** the user submits a game creation prompt from the conversation panel
- **THEN** the system records the user message and forwards it to the active runtime session

#### Scenario: Runtime emits progress
- **WHEN** the runtime reports progress, errors, or generated output
- **THEN** the conversation panel displays the update in chronological order for the active session

### Requirement: Shared Session Context
The system SHALL keep the conversation panel and canvas synchronized to the same active game generation session.

#### Scenario: Active session changes
- **WHEN** the user switches to another game generation session
- **THEN** both the conversation panel and canvas load data for the selected session

#### Scenario: Session has no generated preview
- **WHEN** the active session has messages but no generated HTML preview artifact yet
- **THEN** the canvas area displays a loading or empty state tied to that session instead of stale preview state from another session
