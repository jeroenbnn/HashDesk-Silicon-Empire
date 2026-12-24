import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { resolveWorkspacePath, sanitizeSegment } from './workspacePaths';

test('resolveWorkspacePath accepts valid nested workspace files', () => {
  const root = '/tmp/hashdesk-workspace';
  const resolved = resolveWorkspacePath(root, 'shared/GAME_BIBLE.md');
  assert.equal(resolved, path.resolve(root, 'shared/GAME_BIBLE.md'));
});

test('resolveWorkspacePath blocks path traversal and null bytes', () => {
  const root = '/tmp/hashdesk-workspace';
  assert.throws(() => resolveWorkspacePath(root, '../etc/passwd'));
  assert.throws(() => resolveWorkspacePath(root, 'shared/../../secret.txt'));
  assert.throws(() => resolveWorkspacePath(root, 'shared/file\0.txt'));
  assert.throws(() => resolveWorkspacePath(root, ''));
});

test('sanitizeSegment strips unsafe characters', () => {
  assert.equal(sanitizeSegment('../Rig Alpha! @2026'), 'rig_alpha_2026');
  assert.equal(sanitizeSegment('***', 'fallback'), 'fallback');
});
