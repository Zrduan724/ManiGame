import { EVENT_TYPES, SESSION_STATUS, STAGES, validatePlacementEdit } from '../shared/contracts.js';

export class GenerationPipeline {
  constructor({ adapter, sessions }) {
    this.adapter = adapter;
    this.sessions = sessions;
  }

  async generate(sessionId) {
    const session = this.sessions.getSession(sessionId);
    this.sessions.setStatus(sessionId, SESSION_STATUS.running);
    await this.adapter.runStage({ stage: STAGES.createDesign, session });
    await this.adapter.runStage({ stage: STAGES.planAssets, session });
    await this.adapter.runStage({ stage: STAGES.generateCode, session });
    const artifacts = await this.adapter.runStage({ stage: STAGES.buildPreview, session });
    if (artifacts.previewArtifact) {
      this.sessions.setPreview(sessionId, artifacts.previewArtifact);
      this.sessions.setStatus(sessionId, SESSION_STATUS.ready);
    } else {
      this.sessions.eventBus.emit(EVENT_TYPES.runtimeError, { sessionId, missing: artifacts.missing });
      this.sessions.setStatus(sessionId, SESSION_STATUS.failed);
    }
    return this.sessions.getSession(sessionId);
  }

  pause(sessionId) {
    return this.sessions.setStatus(sessionId, SESSION_STATUS.paused);
  }

  async resume(sessionId, placementEdits = []) {
    placementEdits.forEach(validatePlacementEdit);
    const session = this.sessions.getSession(sessionId);
    this.sessions.setStatus(sessionId, SESSION_STATUS.applying);
    const artifacts = await this.adapter.runStage({
      stage: STAGES.applyPlacementEdits,
      session,
      input: { placementEdits },
    });
    if (artifacts.previewArtifact) {
      this.sessions.setPreview(sessionId, artifacts.previewArtifact);
    }
    this.sessions.setStatus(sessionId, SESSION_STATUS.ready);
    return this.sessions.getSession(sessionId);
  }
}
