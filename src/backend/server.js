import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { EventBus } from './event-stream.js';
import { SessionStore } from './session-store.js';
import { OpenGameAdapter } from './runtime/open-game-adapter.js';
import { GenerationPipeline } from './pipeline.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createServer(config = loadConfig()) {
  const eventBus = new EventBus();
  const sessions = new SessionStore({ rootDir: config.rootDir, eventBus });
  const adapter = new OpenGameAdapter({
    runtimePath: config.runtimePath,
    runtimeMode: config.runtimeMode,
    eventBus,
    previewBasePath: config.previewBasePath,
  });
  const pipeline = new GenerationPipeline({ adapter, sessions });

  async function json(req) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (chunks.length === 0) return {};
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }

  function sendJson(res, status, body) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  }

  async function route(req, res) {
    const url = new URL(req.url, `http://${req.headers.host}`);
    try {
      if (req.method === 'GET' && url.pathname === '/api/runtime') {
        return sendJson(res, 200, adapter.describe());
      }
      if (req.method === 'GET' && url.pathname === '/api/sessions') {
        return sendJson(res, 200, { sessions: sessions.listSessions() });
      }
      const sessionRoot = url.pathname.match(/^\/api\/sessions\/([^/]+)$/);
      if (sessionRoot) {
        const [, sessionId] = sessionRoot;
        if (req.method === 'GET') {
          return sendJson(res, 200, { session: sessions.getSession(sessionId) });
        }
        if (req.method === 'DELETE') {
          return sendJson(res, 200, { session: sessions.endSession(sessionId) });
        }
      }
      if (req.method === 'POST' && url.pathname === '/api/sessions') {
        const body = await json(req);
        const session = await sessions.createSession({ prompt: body.prompt ?? '' });
        if (body.prompt) {
          void pipeline.generate(session.id).catch((error) => {
            eventBus.emit('runtime.error', { sessionId: session.id, error: error.message });
          });
        }
        return sendJson(res, 201, { session });
      }
      const sessionAction = url.pathname.match(/^\/api\/sessions\/([^/]+)\/(pause|resume|messages)$/);
      if (sessionAction) {
        const [, sessionId, action] = sessionAction;
        if (req.method === 'POST' && action === 'pause') {
          return sendJson(res, 200, { session: pipeline.pause(sessionId) });
        }
        if (req.method === 'POST' && action === 'resume') {
          const body = await json(req);
          const session = await pipeline.resume(sessionId, body.placementEdits ?? []);
          return sendJson(res, 200, { session });
        }
        if (req.method === 'POST' && action === 'messages') {
          const body = await json(req);
          sessions.addMessage(sessionId, { role: 'user', content: body.content ?? '' });
          const session = sessions.getSession(sessionId);
          session.prompt = body.content ?? session.prompt;
          void pipeline.generate(sessionId).catch((error) => {
            eventBus.emit('runtime.error', { sessionId, error: error.message });
          });
          return sendJson(res, 202, { session });
        }
      }
      if (req.method === 'GET' && url.pathname === '/api/events') {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        for (const event of eventBus.history()) {
          res.write(`data: ${JSON.stringify(event)}\n\n`);
        }
        const unsubscribe = eventBus.subscribe((event) => res.write(`data: ${JSON.stringify(event)}\n\n`));
        req.on('close', unsubscribe);
        return;
      }
      if (req.method === 'GET' && url.pathname.startsWith(`${config.previewBasePath}/`)) {
        const parts = url.pathname.slice(config.previewBasePath.length + 1).split('/').filter(Boolean);
        const [sessionId, ...previewParts] = parts;
        const filePath = path.join(config.rootDir, 'sessions', sessionId, 'preview', ...previewParts);
        return serveFile(res, filePath);
      }
      return serveStatic(res, url.pathname);
    } catch (error) {
      return sendJson(res, 500, { error: error.message });
    }
  }

  const server = http.createServer((req, res) => {
    void route(req, res);
  });
  server.locals = { eventBus, sessions, adapter, pipeline, config };
  return server;
}

function serveStatic(res, pathname) {
  const frontendDir = path.resolve(__dirname, '..', 'frontend');
  const filePath = pathname === '/' ? path.join(frontendDir, 'index.html') : path.join(frontendDir, pathname);
  return serveFile(res, filePath);
}

function serveFile(res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath);
  const type = ext === '.html' ? 'text/html' : ext === '.css' ? 'text/css' : ext === '.js' ? 'text/javascript' : 'application/octet-stream';
  res.writeHead(200, { 'content-type': `${type}; charset=utf-8` });
  fs.createReadStream(filePath).pipe(res);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const config = loadConfig();
  createServer(config).listen(config.port, () => {
    console.log(`ManiGame listening on http://localhost:${config.port}`);
  });
}
