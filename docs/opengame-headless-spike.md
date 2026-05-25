# OpenGame Headless Integration Spike

## Goal

Identify the smallest OpenGame surface ManiGame should depend on while preserving the game-specific generation chain.

## Findings

- OpenGame is a Node monorepo at `C:\Code\personal\OpenGame-main`.
- The root package exposes an `opengame` bin and build/test scripts.
- `packages/sdk-typescript` exposes `query()` and starts the CLI with stream JSON flags.
- The SDK process transport invokes the runtime with:
  - `--input-format stream-json`
  - `--output-format stream-json`
  - `--channel=SDK`
- The CLI package also contains a non-interactive JSON session implementation.

## Preferred Entry Order

1. TypeScript SDK, because it is the clearest programmatic boundary.
2. Non-interactive JSON stream mode, because it preserves headless behavior without terminal UI.
3. Wrapped CLI process, only as a fallback behind ManiGame's runtime adapter contract.

## Keep

- Game-specific skills for design, asset planning/generation, code generation, validation, and repair.
- File and command tools required inside a per-session workspace.
- Browser/build validation signals needed to repair generated games.

## Avoid

- Ink terminal UI.
- CLI session picker and command palette.
- Theme and broad i18n UI surfaces.
- Extension management UI and auto-update flow.
- Command-line permission UX leaking into ManiGame.

## Required ManiGame Contract

OpenGame worker jobs must produce stable artifacts ManiGame can consume:

- `game-design.md`
- `asset-manifest.json`
- `editable-elements.json`
- `preview/index.html`
- `build-report.json`

## First Implementation Approach

The initial adapter records the entrypoint detection and implements the ManiGame worker contract. Full OpenGame invocation can replace the placeholder stage handlers without changing the frontend or API shape.
