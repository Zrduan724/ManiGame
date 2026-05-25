import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { EVENT_TYPES } from '../../shared/contracts.js';

function assistantText(message) {
  const blocks = message?.message?.content;
  if (!Array.isArray(blocks)) return '';
  return blocks
    .map((block) => {
      if (block.type === 'text') return block.text;
      if (block.type === 'tool_use') return `[tool:${block.name}] ${JSON.stringify(block.input ?? {})}`;
      if (block.type === 'tool_result') return `[tool-result] ${typeof block.content === 'string' ? block.content : JSON.stringify(block.content ?? '')}`;
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

function progressText(message) {
  if (message.type === 'system') return `OpenGame system: ${message.subtype ?? 'event'}`;
  if (message.type === 'result') return message.is_error ? `OpenGame failed: ${resultErrorText(message)}` : 'OpenGame turn completed.';
  if (message.type === 'stream_event') return streamEventText(message.event);
  if (message.type === 'user') return 'Prompt sent to OpenGame.';
  return message.type;
}

function streamEventText(event) {
  if (!event) return null;
  if (event.type === 'content_block_delta') return null;
  if (event.type === 'message_start' || event.type === 'message_stop' || event.type === 'content_block_start' || event.type === 'content_block_stop') {
    return null;
  }
  return event.text ?? event.type ?? null;
}

function resultErrorText(message) {
  return message.error?.message ?? message.result ?? message.subtype ?? 'OpenGame result error';
}

function hasEmbeddedApiError(message) {
  const resultText = typeof message?.result === 'string' ? message.result : '';
  if (/\[API Error:/i.test(resultText)) return true;
  const blocks = message?.message?.content;
  return Array.isArray(blocks) && blocks.some((block) => block.type === 'text' && /\[API Error:/i.test(block.text ?? ''));
}

function isAbortLike(error) {
  return error?.name === 'AbortError' || /aborted|abort/i.test(error?.message ?? '');
}

export class OpenGameRunner {
  constructor({ runtimePath, eventBus, env = process.env }) {
    this.runtimePath = runtimePath;
    this.eventBus = eventBus;
    this.env = env;
  }

  async run({ session, stage, prompt, cwd = session.workspace.dirs.source, extraEnv = {} }) {
    const sdkPath = path.join(this.runtimePath, 'packages', 'sdk-typescript', 'dist', 'index.mjs');
    const cliPath = path.join(this.runtimePath, 'dist', 'cli.js');
    const { query } = await import(pathToFileURL(sdkPath).href);
    const invocationId = `${stage}-${Date.now()}`;
    const logFile = path.join(session.workspace.dirs.logs, `${invocationId}.jsonl`);
    await fs.mkdir(path.dirname(logFile), { recursive: true });
    const projectEnv = {
      ...(await loadNearestQwenEnv(process.cwd())),
      ...(await loadNearestQwenEnv(cwd)),
    };
    const gameSkillEnv = {
      GAME_TEMPLATES_DIR: path.join(this.runtimePath, 'agent-test', 'templates'),
      GAME_DOCS_DIR: path.join(this.runtimePath, 'agent-test', 'docs'),
      MODEL_REQUEST_TIMEOUT: '1200000',
    };
    const mergedEnv = {
      ...gameSkillEnv,
      ...projectEnv,
      ...this.env,
      ...extraEnv,
      MANIGAME_SESSION_ID: session.id,
      MANIGAME_STAGE: stage,
      MANIGAME_WORKSPACE: session.workspace.dirs.base,
      MANIGAME_SOURCE_DIR: session.workspace.dirs.source,
      MANIGAME_ARTIFACTS_DIR: session.workspace.dirs.artifacts,
      MANIGAME_PREVIEW_DIR: session.workspace.dirs.preview,
    };

    const messages = [];
    const abortController = new AbortController();
    const idleTimeoutMs = Number.parseInt(mergedEnv.MANIGAME_OPENGAME_IDLE_TIMEOUT_MS ?? '90000', 10);
    let idleTimer = null;
    const resetIdleTimer = () => {
      if (!Number.isFinite(idleTimeoutMs) || idleTimeoutMs <= 0) return;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => abortController.abort(new Error(`OpenGame idle timeout after ${idleTimeoutMs}ms`)), idleTimeoutMs);
    };
    const options = {
      pathToQwenExecutable: cliPath,
      cwd,
      permissionMode: mergedEnv.MANIGAME_OPENGAME_PERMISSION_MODE ?? 'yolo',
      maxSessionTurns: Number.parseInt(mergedEnv.MANIGAME_OPENGAME_MAX_TURNS ?? '40', 10),
      includePartialMessages: true,
      abortController,
      excludeTools: (mergedEnv.MANIGAME_OPENGAME_EXCLUDE_TOOLS ?? 'run_shell_command').split(',').map((tool) => tool.trim()).filter(Boolean),
      env: mergedEnv,
    };

    if (mergedEnv.MANIGAME_OPENGAME_MODEL) options.model = mergedEnv.MANIGAME_OPENGAME_MODEL;
    if (mergedEnv.MANIGAME_OPENGAME_AUTH_TYPE) options.authType = mergedEnv.MANIGAME_OPENGAME_AUTH_TYPE;

    try {
      resetIdleTimer();
      for await (const message of query({ prompt, options })) {
        resetIdleTimer();
        messages.push(message);
        await fs.appendFile(logFile, `${JSON.stringify(message)}\n`, 'utf8');
        this.#emitMessage({ sessionId: session.id, stage, invocationId, message });
      }
    } catch (error) {
      clearTimeout(idleTimer);
      if (messages.length > 0 && isAbortLike(error)) {
        return { invocationId, logFile, messages, result: null, incomplete: true, reason: error.message };
      }
      const result = [...messages].reverse().find((message) => message.type === 'result' && message.is_error);
      if (result) {
        throw new Error(resultErrorText(result));
      }
      throw error;
    } finally {
      clearTimeout(idleTimer);
    }

    const result = [...messages].reverse().find((message) => message.type === 'result');
    if (result?.is_error) {
      throw new Error(resultErrorText(result));
    }
    if (result && hasEmbeddedApiError(result)) {
      throw new Error(resultErrorText(result));
    }
    const apiErrorMessage = [...messages].reverse().find((message) => message.type === 'assistant' && hasEmbeddedApiError(message));
    if (apiErrorMessage) {
      throw new Error('OpenGame returned an embedded API error');
    }
    if (messages.length === 0) {
      throw new Error('OpenGame produced no SDK messages');
    }

    return { invocationId, logFile, messages, result };
  }

  #emitMessage({ sessionId, stage, invocationId, message }) {
    const base = { sessionId, stage, invocationId, source: 'opengame' };
    if (message.type === 'assistant') {
      const content = assistantText(message);
      if (content) {
        this.eventBus.emit(EVENT_TYPES.agentMessage, {
          ...base,
          message: { role: 'assistant', content },
        });
      }
      return;
    }
    if (message.type === 'result' && message.is_error) {
      this.eventBus.emit(EVENT_TYPES.runtimeError, { ...base, error: resultErrorText(message) });
      return;
    }
    const progress = progressText(message);
    if (progress) {
      this.eventBus.emit(EVENT_TYPES.runtimeProgress, { ...base, message: progress, rawType: message.type });
    }
  }
}

export async function loadNearestQwenEnv(startDir) {
  let current = path.resolve(startDir);
  while (true) {
    const envPath = path.join(current, '.qwen', '.env');
    try {
      const content = await fs.readFile(envPath, 'utf8');
      return parseEnvFile(content);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const parent = path.dirname(current);
    if (parent === current) return {};
    current = parent;
  }
}

export function parseEnvFile(content) {
  const env = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    env[key] = unquoteEnvValue(rawValue.trim());
  }
  return env;
}

function unquoteEnvValue(value) {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  const commentIndex = value.indexOf(' #');
  return commentIndex === -1 ? value : value.slice(0, commentIndex).trim();
}
