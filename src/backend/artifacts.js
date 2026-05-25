import fs from 'node:fs/promises';
import path from 'node:path';
import { ARTIFACT_FILES, createPreviewArtifact, validateEditableElement } from '../shared/contracts.js';

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function readJsonFile(filePath, fallback = null) {
  if (!(await exists(filePath))) {
    return fallback;
  }
  return JSON.parse(await fs.readFile(filePath, 'utf8'));
}

export async function writeJsonFile(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export async function writeTextFile(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, value, 'utf8');
}

export async function readRuntimeArtifacts(workspace, previewBasePath = '/previews') {
  const missing = [];
  const designExists = await exists(workspace.artifacts.design);
  const buildReport = await readJsonFile(workspace.artifacts.buildReport, null);
  const assetManifest = await readJsonFile(workspace.artifacts.assets, null);
  const editableElementsPayload = await readJsonFile(workspace.artifacts.editableElements, { elements: [] });

  if (!designExists) missing.push(ARTIFACT_FILES.design);
  if (!buildReport) missing.push(ARTIFACT_FILES.buildReport);

  const previewIndex = path.join(workspace.dirs.preview, 'index.html');
  if (!(await exists(previewIndex))) {
    missing.push('preview/index.html');
  }

  const editableElements = editableElementsPayload.elements ?? [];
  editableElements.forEach(validateEditableElement);

  const previewArtifact =
    missing.length === 0
      ? createPreviewArtifact({
          sessionId: workspace.sessionId,
          version: buildReport.version ?? 'v1',
          url: `${previewBasePath}/${workspace.sessionId}/index.html`,
          editableElements,
        })
      : null;

  return {
    missing,
    design: designExists ? await fs.readFile(workspace.artifacts.design, 'utf8') : null,
    assetManifest,
    editableElements,
    buildReport,
    previewArtifact,
  };
}
