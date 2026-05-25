# ManiGame

ManiGame is an AI game generation workspace built around a live, editable game canvas. Users describe a game in the conversation panel, OpenGame generates the project, and the resulting HTML game is previewed on the right. When the preview is paused, supported game objects can be repositioned and submitted back to the agent as source-level edits.

> Status: alpha. ManiGame integrates with a real OpenGame runtime and supports generated preview artifacts and placement-edit workflows. Browser-level automated visual/runtime verification is not yet implemented.

## Highlights

- Split workspace UI: agent conversation on the left, playable game canvas on the right.
- OpenGame-backed generation pipeline for design, asset planning, game code, and preview preparation.
- High-level generation status in the conversation view, with expandable model/OpenGame output for diagnosis.
- Pause/debug/resume workflow for repositioning editable UI elements, sprites, and dynamic assets such as Spine instances.
- Internal ManiGame compatibility contract: users write natural game requests; the platform automatically asks generated games to expose editable metadata.
- Per-session generated source, preview output, artifacts, and logs.

## Experience

1. Enter a prompt such as `Create a vertical 2D idle game with combat above and upgrades below.`
2. ManiGame runs the OpenGame stages:
   - Create design
   - Plan assets
   - Generate code
   - Build preview
3. The generated HTML game appears in the right-side canvas.
4. Pause the preview to enter debug mode.
5. Drag exposed editable objects to new positions.
6. Resume to send placement edits back through OpenGame and reload the updated preview.

Users do not need to mention ManiGame metadata in their prompts. The runtime adapter injects that requirement internally.

## Architecture

```mermaid
flowchart LR
    UI["Browser Workspace<br/>Chat + Canvas"] --> API["Node HTTP API<br/>SSE Events"]
    API --> PIPE["Generation Pipeline"]
    PIPE --> ADAPTER["OpenGame Adapter"]
    ADAPTER --> OG["OpenGame Runtime"]
    OG --> FILES["Session Workspace<br/>source / artifacts / preview / logs"]
    FILES --> API
    API --> UI
```

Key modules:

| Area | Path |
| --- | --- |
| Frontend workspace | `src/frontend/` |
| HTTP API and SSE events | `src/backend/server.js` |
| Generation stages | `src/backend/pipeline.js` |
| OpenGame integration | `src/backend/runtime/` |
| Shared runtime contracts | `src/shared/contracts.js` |
| Tests | `test/` |

## Requirements

- Node.js 20 or later.
- A local OpenGame checkout/build with its TypeScript SDK output available.
- API credentials supported by your OpenGame configuration.

By default, ManiGame looks for OpenGame at:

```text
C:\Code\personal\OpenGame-main
```

Set `OPENGAME_RUNTIME_PATH` to use another location.

## Prepare OpenGame

ManiGame currently uses an external, source-built OpenGame checkout as its agent runtime. Keep the original OpenGame project structure because ManiGame depends on:

- `packages/sdk-typescript/dist/index.mjs` for headless SDK execution.
- `dist/cli.js` as the SDK-launched OpenGame process.
- `agent-test/templates` and `agent-test/docs` for game-generation skills.

Install and build OpenGame separately:

```powershell
git clone https://github.com/leigest519/OpenGame.git C:\Code\personal\OpenGame-main
Set-Location C:\Code\personal\OpenGame-main
npm install
npm run build
```

Then verify these generated entrypoints exist:

```powershell
Test-Path C:\Code\personal\OpenGame-main\packages\sdk-typescript\dist\index.mjs
Test-Path C:\Code\personal\OpenGame-main\dist\cli.js
```

Both commands should return `True`.

You do not need to run `npm link` for ManiGame: it loads the SDK and CLI from `OPENGAME_RUNTIME_PATH` directly. When deploying or sharing ManiGame, install OpenGame beside it and configure the path rather than committing an OpenGame copy or `node_modules` into this repository.

## Quick Start

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Create local OpenGame credentials configuration:

   ```powershell
   Copy-Item .qwen/.env.example .qwen/.env
   ```

3. Fill in the required provider keys and endpoints in `.qwen/.env`.

4. If needed, point ManiGame at your OpenGame runtime:

   ```powershell
   $env:OPENGAME_RUNTIME_PATH = "C:\path\to\OpenGame"
   ```

5. Start the application:

   ```powershell
   npm start
   ```

6. Open [http://localhost:5177](http://localhost:5177).

## OpenGame Configuration

`.qwen/.env` is project-local and intentionally ignored by Git. Do not commit real API keys.

Required for the primary headless agent call:

```dotenv
OPENAI_API_KEY=
OPENAI_BASE_URL=
OPENAI_MODEL=
MANIGAME_OPENGAME_AUTH_TYPE=openai
```

OpenGame can also use separate providers for game-generation skills:

```dotenv
OPENGAME_REASONING_PROVIDER=openai-compat
OPENGAME_REASONING_API_KEY=
OPENGAME_REASONING_BASE_URL=
OPENGAME_REASONING_MODEL=

OPENGAME_IMAGE_PROVIDER=openai-compat
OPENGAME_IMAGE_API_KEY=
OPENGAME_IMAGE_BASE_URL=
OPENGAME_IMAGE_MODEL=
```

Video and audio provider variables are optional unless the selected workflow requests those modalities. See [`.qwen/.env.example`](.qwen/.env.example) for the full template.

Application configuration:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `5177` | Local web server port |
| `OPENGAME_RUNTIME_PATH` | `C:\Code\personal\OpenGame-main` | OpenGame checkout/build location |
| `MANIGAME_RUNTIME_MODE` | `opengame` | Use `opengame` for real generation or `mock` for isolated local UI testing |
| `MANIGAME_WORKSPACE_ROOT` | `.manigame` | Generated session workspace root |
| `MANIGAME_OPENGAME_IDLE_TIMEOUT_MS` | `90000` | Abort an idle OpenGame invocation after this duration |
| `MANIGAME_OPENGAME_EXCLUDE_TOOLS` | `run_shell_command` | Tools blocked from OpenGame invocations to avoid background server stalls |

## Generated Artifacts

Each generation session stores its working files under:

```text
.manigame/sessions/<session-id>/
  source/       Generated game source files
  artifacts/    Design, asset manifest, editable metadata, build report
  preview/      Served HTML preview output
  logs/         OpenGame invocation logs
  tmp/          Temporary runtime files
```

The preview workflow uses:

| Artifact | Purpose |
| --- | --- |
| `game-design.md` | Generated gameplay and screen design |
| `asset-manifest.json` | Planned/generated asset inventory |
| `editable-elements.json` | Objects exposed for paused-canvas editing |
| `build-report.json` | Preview preparation and runtime information |

## Editable Canvas Contract

Generated games can expose editable objects through either:

- DOM attributes such as `data-manigame-editable` and `data-manigame-type`.
- A runtime bridge: `window.__MANIGAME_DEBUG__.getEditableElements()`.

The adapter instructs OpenGame to provide stable element IDs, type information, transforms or bounds, coordinate spaces, source hints, and drag constraints. This supports UI elements, sprites, and dynamic character instances without requiring special wording in user prompts.

## Development

Run tests:

```powershell
npm test
```

Run the real OpenGame smoke path:

```powershell
$env:RUN_OPENGAME_SMOKE = "1"
npm run smoke:opengame -- "Create a small playable HTML game."
```

The smoke command uses real configured model calls and can incur provider usage.

## Current Limitations

- Browser-level automatic verification is not yet wired into `build-preview`; ManiGame currently validates generated preview files and referenced local resources, but does not yet run Playwright to capture browser console errors, blank canvas output, or screenshots.
- Sessions are maintained in server memory during a run. Generated files remain under `.manigame`, but restoring prior sessions after a server restart is not yet implemented.
- Generation quality, asset availability, latency, and failure behavior depend on the configured OpenGame model providers.
- Editable object coverage depends on generated game metadata and may vary across rendering engines until the debug bridge is expanded.

## Roadmap

- Playwright-backed preview validation with console/network error capture and canvas rendering checks.
- Persistent/recoverable session metadata.
- More complete engine adapters for Canvas, Phaser, Pixi, and Spine objects.
- Richer visual edit operations beyond placement, such as scale, rotation, hierarchy, and property editing.
