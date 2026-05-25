import { createSessionId, EVENT_TYPES, SESSION_STATUS } from '../shared/contracts.js';
import { ensureSessionWorkspace } from './workspace.js';

export class SessionStore {
  constructor({ rootDir, eventBus }) {
    this.rootDir = rootDir;
    this.eventBus = eventBus;
    this.sessions = new Map();
  }

  async createSession({ prompt = '' } = {}) {
    const id = createSessionId();
    const workspace = await ensureSessionWorkspace(this.rootDir, id);
    const session = {
      id,
      prompt,
      status: SESSION_STATUS.idle,
      messages: [],
      workspace,
      latestPreview: null,
      pendingPlacementEdits: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.sessions.set(id, session);
    this.eventBus.emit(EVENT_TYPES.sessionCreated, { sessionId: id });
    if (prompt) {
      this.addMessage(id, { role: 'user', content: prompt });
    }
    return session;
  }

  listSessions() {
    return [...this.sessions.values()].map((session) => ({
      id: session.id,
      prompt: session.prompt,
      status: session.status,
      latestPreview: session.latestPreview,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    }));
  }

  endSession(id) {
    const session = this.getSession(id);
    session.status = SESSION_STATUS.ended;
    session.updatedAt = new Date().toISOString();
    this.sessions.delete(id);
    this.eventBus.emit(EVENT_TYPES.sessionEnded, { sessionId: id });
    return session;
  }

  getSession(id) {
    const session = this.sessions.get(id);
    if (!session) {
      throw new Error(`Unknown session: ${id}`);
    }
    return session;
  }

  setStatus(id, status) {
    const session = this.getSession(id);
    session.status = status;
    session.updatedAt = new Date().toISOString();
    this.eventBus.emit(EVENT_TYPES.sessionStatus, { sessionId: id, status });
    return session;
  }

  addMessage(id, message) {
    const session = this.getSession(id);
    const entry = {
      id: `${Date.now()}-${session.messages.length + 1}`,
      timestamp: new Date().toISOString(),
      ...message,
    };
    session.messages.push(entry);
    session.updatedAt = entry.timestamp;
    this.eventBus.emit(message.role === 'user' ? EVENT_TYPES.userMessage : EVENT_TYPES.agentMessage, {
      sessionId: id,
      message: entry,
    });
    return entry;
  }

  setPreview(id, previewArtifact) {
    const session = this.getSession(id);
    session.latestPreview = previewArtifact;
    session.updatedAt = new Date().toISOString();
    this.eventBus.emit(EVENT_TYPES.previewUpdated, { sessionId: id, preview: previewArtifact });
    this.eventBus.emit(EVENT_TYPES.editableElementsUpdated, {
      sessionId: id,
      editableElements: previewArtifact.editableElements,
    });
  }
}
