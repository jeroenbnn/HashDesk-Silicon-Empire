import path from 'node:path';

/**
 * Safely resolves a user-supplied relative path inside a confined workspace root.
 * Throws if path traversal, null bytes, or escape outside baseDir is attempted.
 */
export function resolveWorkspacePath(workspaceRoot: string, relativePath: string): string {
  if (typeof relativePath !== 'string' || relativePath.trim().length === 0) {
    throw new Error('Pad mag niet leeg zijn.');
  }
  if (relativePath.includes('\0')) {
    throw new Error('Ongeldig pad (null byte gedetecteerd).');
  }
  const normalizedBase = path.resolve(workspaceRoot);
  const cleaned = relativePath.replace(/^\/+/, '');
  const resolved = path.resolve(normalizedBase, cleaned);

  if (resolved !== normalizedBase && !resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error(`Path traversal geblokkeerd: ${relativePath}`);
  }
  return resolved;
}

/**
 * Validates an asset slug or category segment (alphanumeric, dashes, underscores only).
 */
export function sanitizeSegment(input: string, fallback = 'asset'): string {
  const cleaned = (input || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}
