import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_OPENGAME_RUNTIME_PATH, RUNTIME_MODES } from '../shared/contracts.js';

export function loadConfig(env = process.env) {
  const rootDir = path.resolve(env.MANIGAME_WORKSPACE_ROOT ?? '.manigame');
  const runtimePath = path.resolve(env.OPENGAME_RUNTIME_PATH ?? DEFAULT_OPENGAME_RUNTIME_PATH);
  const port = Number.parseInt(env.PORT ?? '5177', 10);
  const runtimeMode = env.MANIGAME_RUNTIME_MODE ?? RUNTIME_MODES.opengame;

  if (!Object.values(RUNTIME_MODES).includes(runtimeMode)) {
    throw new Error(`Unsupported MANIGAME_RUNTIME_MODE: ${runtimeMode}`);
  }

  return {
    port: Number.isNaN(port) ? 5177 : port,
    rootDir,
    runtimePath,
    runtimeMode,
    previewBasePath: '/previews',
  };
}

export function validateOpenGameRuntime(runtimePath) {
  const packageJsonPath = path.join(runtimePath, 'package.json');
  const cliDistPath = path.join(runtimePath, 'dist', 'cli.js');
  const sdkDistPath = path.join(runtimePath, 'packages', 'sdk-typescript', 'dist', 'index.mjs');
  const nonInteractivePath = path.join(runtimePath, 'packages', 'cli', 'src', 'nonInteractive', 'session.ts');

  if (!fs.existsSync(runtimePath)) {
    return { ok: false, reason: `OpenGame runtime path does not exist: ${runtimePath}` };
  }
  if (!fs.existsSync(packageJsonPath)) {
    return { ok: false, reason: `OpenGame package.json not found at: ${packageJsonPath}` };
  }

  let packageJson;
  try {
    packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  } catch (error) {
    return { ok: false, reason: `OpenGame package.json could not be parsed: ${error.message}` };
  }

  const hasBin = Boolean(packageJson.bin?.opengame);
  const entrypoints = {
    sdk: fs.existsSync(sdkDistPath),
    nonInteractiveJson: fs.existsSync(nonInteractivePath),
    cli: hasBin || fs.existsSync(cliDistPath),
  };

  if (!entrypoints.sdk && !entrypoints.nonInteractiveJson && !entrypoints.cli) {
    return { ok: false, reason: 'No runnable OpenGame SDK, JSON stream, or CLI entry point was found' };
  }

  return {
    ok: true,
    runtimePath,
    packageName: packageJson.name,
    version: packageJson.version,
    entrypoints,
    preferredEntrypoint: entrypoints.sdk ? 'sdk' : entrypoints.nonInteractiveJson ? 'nonInteractiveJson' : 'cli',
  };
}
