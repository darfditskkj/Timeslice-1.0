import fs from 'fs';
import path from 'path';

export function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

export function resolveSafeChild(baseDir, childName) {
  if (!childName || typeof childName !== 'string') return null;
  if (childName.includes('\0')) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, childName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) return null;
  return resolvedTarget;
}

export function resolveSafeDirectEntry(baseDir, entryName) {
  if (!entryName || typeof entryName !== 'string') return null;
  if (entryName.includes('\0') || entryName.includes('/') || entryName.includes('\\')) return null;
  return resolveSafeChild(baseDir, entryName);
}

export function safeRemove(targetPath, baseDir) {
  if (!targetPath || !baseDir) return;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) return;
  try {
    if (fs.existsSync(resolvedTarget)) {
      fs.rmSync(resolvedTarget, { recursive: true, force: true });
    }
  } catch {
    // Ignore cleanup errors
  }
}

export function isUuidV4(value) {
  return typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
}

export function isHexToken32(value) {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
}
