import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILD_PHASES,
  mergeWorkspaceTreeWithCachedFiles,
  parseCodeBuilderJson,
} from './buildPhases.js';

test('all 5 sequential build phases define fast atomic sub-steps (<= 2 target files each)', () => {
  const sequential = BUILD_PHASES.filter((p) => p.id !== 'custom');
  assert.equal(sequential.length, 5);

  for (const phase of sequential) {
    assert.ok(phase.subSteps.length >= 2, `${phase.id} must have >= 2 fast sub-steps`);
    for (const step of phase.subSteps) {
      assert.ok(step.targetFiles.length >= 1 && step.targetFiles.length <= 2);
      assert.ok(step.prompt.length > 40);
    }
  }
});

test('parseCodeBuilderJson parses raw JSON and markdown-fenced JSON and strips workspace prefix', () => {
  const raw = JSON.stringify({
    summary: 'Schema klaar',
    files: [{ path: 'workspace/backend/prisma/schema.prisma', content: 'model User {}' }],
  });
  const res1 = parseCodeBuilderJson(raw);
  assert.equal(res1.summary, 'Schema klaar');
  assert.equal(res1.files.length, 1);
  assert.equal(res1.files[0].path, 'backend/prisma/schema.prisma');

  const fenced = 'Hier is het resultaat:\n```json\n{"summary":"OK","files":[{"path":"/admin-web/app/page.tsx","content":"export default function P(){}"}]}\n```';
  const res2 = parseCodeBuilderJson(fenced);
  assert.equal(res2.files[0].path, 'admin-web/app/page.tsx');

  // Traversal paths must be ignored
  const malicious = JSON.stringify({
    summary: 'Test',
    files: [
      { path: '../etc/passwd', content: 'bad' },
      { path: 'backend/src/safe.ts', content: 'export const ok = true;' },
    ],
  });
  const res3 = parseCodeBuilderJson(malicious);
  assert.equal(res3.files.length, 1);
  assert.equal(res3.files[0].path, 'backend/src/safe.ts');
});

test('mergeWorkspaceTreeWithCachedFiles injects Vercel-cached files into directory tree', () => {
  const serverTree = [
    {
      name: 'shared',
      path: 'shared',
      type: 'dir' as const,
      children: [{ name: 'GAME_BIBLE.md', path: 'shared/GAME_BIBLE.md', type: 'file' as const, size: 120 }],
    },
  ];

  const merged = mergeWorkspaceTreeWithCachedFiles(serverTree, {
    'backend/prisma/schema.prisma': 'datasource db { provider = "postgresql" }',
    'backend/src/auth/auth.service.ts': 'export class AuthService {}',
  });

  const backendDir = merged.find((n) => n.name === 'backend');
  assert.ok(backendDir && backendDir.type === 'dir');
  const prismaDir = backendDir.children?.find((n) => n.name === 'prisma');
  assert.ok(prismaDir && prismaDir.children?.[0]?.path === 'backend/prisma/schema.prisma');
});
