import fs from 'node:fs/promises';
import path from 'node:path';
import { ARTIFACT_FILES, WORKSPACE_DIRS } from '../shared/contracts.js';

export function getSessionWorkspace(rootDir, sessionId) {
  const baseDir = path.join(rootDir, 'sessions', sessionId);
  const dirs = {
    base: baseDir,
    source: path.join(baseDir, WORKSPACE_DIRS.source),
    artifacts: path.join(baseDir, WORKSPACE_DIRS.artifacts),
    preview: path.join(baseDir, WORKSPACE_DIRS.preview),
    logs: path.join(baseDir, WORKSPACE_DIRS.logs),
    tmp: path.join(baseDir, WORKSPACE_DIRS.tmp),
  };
  const artifacts = {
    design: path.join(dirs.artifacts, ARTIFACT_FILES.design),
    assets: path.join(dirs.artifacts, ARTIFACT_FILES.assets),
    editableElements: path.join(dirs.artifacts, ARTIFACT_FILES.editableElements),
    buildReport: path.join(dirs.artifacts, ARTIFACT_FILES.buildReport),
  };
  return { sessionId, dirs, artifacts };
}

export async function ensureSessionWorkspace(rootDir, sessionId) {
  const workspace = getSessionWorkspace(rootDir, sessionId);
  await Promise.all(Object.values(workspace.dirs).map((dir) => fs.mkdir(dir, { recursive: true })));
  return workspace;
}
