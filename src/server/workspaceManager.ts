import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  DEFAULT_GAME_CONFIG,
  GAME_BIBLE_MARKDOWN,
  type GameConfig,
} from '../lib/gameBible.js';
import { resolveWorkspacePath, sanitizeSegment } from '../lib/workspacePaths.js';
import type { SpriteAtlasMetadata } from '../lib/spriteUtils.js';

export const IS_VERCEL = process.env.VERCEL === '1' || process.env.VERCEL === 'true';

export const WORKSPACE_ROOT = IS_VERCEL
  ? path.resolve('/tmp', 'hashdesk-workspace')
  : path.resolve(process.cwd(), 'workspace');

export interface AssetManifest {
  updatedAt: string;
  images: Array<{
    name: string;
    category: string;
    relativePath: string;
    url: string;
    sizeBytes: number;
  }>;
  animations: Array<{
    name: string;
    category: string;
    sheetPath: string;
    sheetUrl: string;
    atlasPath: string;
    atlas: SpriteAtlasMetadata;
  }>;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'file' | 'dir';
  size?: number;
  children?: FileTreeNode[];
}

export function ensureWorkspaceInitialized(): void {
  const dirs = [
    'shared',
    'game-client/assets/images',
    'game-client/assets/animations',
    'backend',
    'admin-web',
  ];
  for (const d of dirs) {
    fs.mkdirSync(resolveWorkspacePath(WORKSPACE_ROOT, d), { recursive: true });
  }

  const biblePath = resolveWorkspacePath(WORKSPACE_ROOT, 'shared/GAME_BIBLE.md');
  if (!fs.existsSync(biblePath)) {
    fs.writeFileSync(biblePath, GAME_BIBLE_MARKDOWN, 'utf-8');
  }

  const configPath = resolveWorkspacePath(WORKSPACE_ROOT, 'shared/game_config.json');
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, JSON.stringify(DEFAULT_GAME_CONFIG, null, 2), 'utf-8');
  }

  rebuildAssetManifest();
}

export function readGameConfig(): GameConfig {
  ensureWorkspaceInitialized();
  const configPath = resolveWorkspacePath(WORKSPACE_ROOT, 'shared/game_config.json');
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    return JSON.parse(raw) as GameConfig;
  } catch {
    return DEFAULT_GAME_CONFIG;
  }
}

export function writeGameConfig(config: GameConfig): GameConfig {
  ensureWorkspaceInitialized();
  const updated: GameConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };
  const configPath = resolveWorkspacePath(WORKSPACE_ROOT, 'shared/game_config.json');
  fs.writeFileSync(configPath, JSON.stringify(updated, null, 2), 'utf-8');
  return updated;
}

export function readGameBible(): string {
  ensureWorkspaceInitialized();
  const biblePath = resolveWorkspacePath(WORKSPACE_ROOT, 'shared/GAME_BIBLE.md');
  return fs.readFileSync(biblePath, 'utf-8');
}

export function savePreviewPng(jobId: string, base64Png: string): { previewUrl: string; sizeBytes: number } {
  ensureWorkspaceInitialized();
  const safeId = sanitizeSegment(jobId, 'preview');
  const relPath = `game-client/assets/.previews/${safeId}.png`;
  const absPath = resolveWorkspacePath(WORKSPACE_ROOT, relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  const cleaned = base64Png.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  const buf = Buffer.from(cleaned, 'base64');
  fs.writeFileSync(absPath, buf);
  return {
    previewUrl: `/workspace-assets/.previews/${safeId}.png?t=${Date.now()}`,
    sizeBytes: buf.length,
  };
}

export function readAssetUrlAsBase64(assetUrl: string): string {
  const cleanUrl = assetUrl.split('?')[0];
  if (!cleanUrl.startsWith('/workspace-assets/')) {
    throw new Error('Ongeldige workspace asset URL.');
  }
  const subPath = cleanUrl.replace(/^\/workspace-assets\//, '');
  const absPath = resolveWorkspacePath(
    resolveWorkspacePath(WORKSPACE_ROOT, 'game-client/assets'),
    subPath
  );
  if (!fs.existsSync(absPath) || fs.statSync(absPath).isDirectory()) {
    throw new Error('Referentie-asset niet gevonden op schijf.');
  }
  return fs.readFileSync(absPath).toString('base64');
}

export function saveStaticAsset(params: {
  category: string;
  slug: string;
  base64Png?: string;
  sourceAssetUrl?: string;
}): { relativePath: string; url: string; manifest: AssetManifest } {
  ensureWorkspaceInitialized();
  const safeCat = sanitizeSegment(params.category, 'misc');
  const safeSlug = sanitizeSegment(params.slug, 'asset');
  const relPath = `game-client/assets/images/${safeCat}/${safeSlug}.png`;
  const absPath = resolveWorkspacePath(WORKSPACE_ROOT, relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });

  if (params.sourceAssetUrl) {
    const b64 = readAssetUrlAsBase64(params.sourceAssetUrl);
    fs.writeFileSync(absPath, Buffer.from(b64, 'base64'));
  } else if (params.base64Png) {
    const cleaned = params.base64Png.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    fs.writeFileSync(absPath, Buffer.from(cleaned, 'base64'));
  } else {
    throw new Error('Geen PNG-data of previewUrl aangeleverd.');
  }
  const manifest = rebuildAssetManifest();
  return {
    relativePath: relPath,
    url: `/workspace-assets/images/${safeCat}/${safeSlug}.png?t=${Date.now()}`,
    manifest,
  };
}

export function saveAnimatedAsset(params: {
  category: string;
  slug: string;
  base64SheetPng?: string;
  sourceAssetUrl?: string;
  atlas: SpriteAtlasMetadata;
}): { sheetPath: string; atlasPath: string; sheetUrl: string; manifest: AssetManifest } {
  ensureWorkspaceInitialized();
  const safeCat = sanitizeSegment(params.category, 'rigs');
  const safeSlug = sanitizeSegment(params.slug, 'sprite');

  const sheetRel = `game-client/assets/animations/${safeCat}/${safeSlug}_sheet.png`;
  const atlasRel = `game-client/assets/animations/${safeCat}/${safeSlug}_atlas.json`;

  const sheetAbs = resolveWorkspacePath(WORKSPACE_ROOT, sheetRel);
  const atlasAbs = resolveWorkspacePath(WORKSPACE_ROOT, atlasRel);
  fs.mkdirSync(path.dirname(sheetAbs), { recursive: true });

  if (params.sourceAssetUrl) {
    const b64 = readAssetUrlAsBase64(params.sourceAssetUrl);
    fs.writeFileSync(sheetAbs, Buffer.from(b64, 'base64'));
  } else if (params.base64SheetPng) {
    const cleaned = params.base64SheetPng.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    fs.writeFileSync(sheetAbs, Buffer.from(cleaned, 'base64'));
  } else {
    throw new Error('Geen sprite sheet PNG aangeleverd.');
  }

  const finalAtlas: SpriteAtlasMetadata = {
    ...params.atlas,
    name: safeSlug,
    category: safeCat,
    sheetFile: `${safeSlug}_sheet.png`,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(atlasAbs, JSON.stringify(finalAtlas, null, 2), 'utf-8');

  const manifest = rebuildAssetManifest();
  return {
    sheetPath: sheetRel,
    atlasPath: atlasRel,
    sheetUrl: `/workspace-assets/animations/${safeCat}/${safeSlug}_sheet.png?t=${Date.now()}`,
    manifest,
  };
}

export function rebuildAssetManifest(): AssetManifest {
  const imagesDir = resolveWorkspacePath(WORKSPACE_ROOT, 'game-client/assets/images');
  const animDir = resolveWorkspacePath(WORKSPACE_ROOT, 'game-client/assets/animations');

  const images: AssetManifest['images'] = [];
  const animations: AssetManifest['animations'] = [];

  const scanImages = (dir: string, category: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanImages(full, entry.name);
      } else if (entry.isFile() && entry.name.endsWith('.png')) {
        const stat = fs.statSync(full);
        const rel = path.relative(WORKSPACE_ROOT, full).replace(/\\/g, '/');
        const subUrl = path
          .relative(resolveWorkspacePath(WORKSPACE_ROOT, 'game-client/assets'), full)
          .replace(/\\/g, '/');
        images.push({
          name: entry.name.replace(/\.png$/, ''),
          category,
          relativePath: rel,
          url: `/workspace-assets/${subUrl}`,
          sizeBytes: stat.size,
        });
      }
    }
  };

  const scanAnimations = (dir: string, category: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanAnimations(full, entry.name);
      } else if (entry.isFile() && entry.name.endsWith('_atlas.json')) {
        try {
          const atlas = JSON.parse(fs.readFileSync(full, 'utf-8')) as SpriteAtlasMetadata;
          const sheetAbs = path.join(path.dirname(full), atlas.sheetFile);
          if (!fs.existsSync(sheetAbs)) continue;
          const sheetRel = path.relative(WORKSPACE_ROOT, sheetAbs).replace(/\\/g, '/');
          const atlasRel = path.relative(WORKSPACE_ROOT, full).replace(/\\/g, '/');
          const sheetSub = path
            .relative(resolveWorkspacePath(WORKSPACE_ROOT, 'game-client/assets'), sheetAbs)
            .replace(/\\/g, '/');
          animations.push({
            name: atlas.name,
            category,
            sheetPath: sheetRel,
            sheetUrl: `/workspace-assets/${sheetSub}`,
            atlasPath: atlasRel,
            atlas,
          });
        } catch {
          // Ignore corrupted atlas files
        }
      }
    }
  };

  scanImages(imagesDir, 'root');
  scanAnimations(animDir, 'root');

  const manifest: AssetManifest = {
    updatedAt: new Date().toISOString(),
    images,
    animations,
  };

  const manifestAbs = resolveWorkspacePath(WORKSPACE_ROOT, 'game-client/assets/manifest.json');
  fs.writeFileSync(manifestAbs, JSON.stringify(manifest, null, 2), 'utf-8');
  return manifest;
}

export function getWorkspaceTree(dirAbs = WORKSPACE_ROOT): FileTreeNode[] {
  ensureWorkspaceInitialized();
  if (!fs.existsSync(dirAbs)) return [];
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  const nodes: FileTreeNode[] = [];

  for (const entry of entries) {
    if (
      entry.name === 'node_modules' ||
      entry.name === '.git' ||
      entry.name === '.dart_tool' ||
      entry.name.startsWith('.')
    ) {
      continue;
    }
    const full = path.join(dirAbs, entry.name);
    const rel = path.relative(WORKSPACE_ROOT, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      nodes.push({
        name: entry.name,
        path: rel,
        type: 'dir',
        children: getWorkspaceTree(full),
      });
    } else {
      const stat = fs.statSync(full);
      nodes.push({
        name: entry.name,
        path: rel,
        type: 'file',
        size: stat.size,
      });
    }
  }

  return nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function listAllWorkspaceFiles(nodes: FileTreeNode[] = getWorkspaceTree()): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.type === 'file') out.push(n.path);
    else if (n.children) out.push(...listAllWorkspaceFiles(n.children));
  }
  return out;
}

export function readWorkspaceFile(relativePath: string): string {
  const abs = resolveWorkspacePath(WORKSPACE_ROOT, relativePath);
  if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
    throw new Error(`Bestand niet gevonden: ${relativePath}`);
  }
  return fs.readFileSync(abs, 'utf-8');
}

export function writeWorkspaceFile(relativePath: string, content: string): void {
  const abs = resolveWorkspacePath(WORKSPACE_ROOT, relativePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf-8');
}

export function collectWorkspaceAssetBuffers(): Array<{ relativeAssetPath: string; data: Buffer }> {
  ensureWorkspaceInitialized();
  const assetsRoot = resolveWorkspacePath(WORKSPACE_ROOT, 'game-client/assets');
  const results: Array<{ relativeAssetPath: string; data: Buffer }> = [];

  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && (entry.name.endsWith('.png') || entry.name.endsWith('_atlas.json'))) {
        const rel = path.relative(assetsRoot, full).replace(/\\/g, '/');
        results.push({
          relativeAssetPath: rel,
          data: fs.readFileSync(full),
        });
      }
    }
  };

  walk(path.join(assetsRoot, 'images'));
  walk(path.join(assetsRoot, 'animations'));
  return results;
}

export function collectWorkspaceSourceFiles(): Array<{ relativePath: string; content: string }> {
  ensureWorkspaceInitialized();
  const files = listAllWorkspaceFiles();
  const allowedExts = new Set(['.ts', '.tsx', '.js', '.mjs', '.dart', '.yaml', '.yml', '.json', '.md', '.prisma', '.sql', '.html']);
  const out: Array<{ relativePath: string; content: string }> = [];

  for (const rel of files) {
    if (rel.startsWith('game-client/assets/')) continue;
    const ext = path.extname(rel).toLowerCase();
    if (!allowedExts.has(ext)) continue;
    try {
      const abs = resolveWorkspacePath(WORKSPACE_ROOT, rel);
      const stat = fs.statSync(abs);
      if (stat.size > 256 * 1024) continue;
      out.push({ relativePath: rel, content: fs.readFileSync(abs, 'utf-8') });
    } catch {
      // Skip unreadable file
    }
  }
  return out;
}

export function scaffoldBaseProject(): string[] {
  ensureWorkspaceInitialized();
  const files: Record<string, string> = {
    'README.md': `# HashDesk: Silicon Empire — Cross-Platform Monorepo

Gegenereerd door **HashDesk: Silicon Empire — Complete Game & Animation Studio**.

## Structuur
- \`shared/GAME_BIBLE.md\` — Volledige product-, compliance- en API-specificatie.
- \`shared/game_config.json\` — Centrale economie-, miner-, shortlink- en Treasury-instellingen.
- \`backend/\` — NestJS + Prisma + Redis + Lightning API (100% server-authoritative).
- \`admin-web/\` — Next.js Online Admin Paneel & Publiek Web Shortlink Portal.
- \`game-client/\` — Flutter + Flame Universal App (macOS arm64+x86_64, iOS, iPadOS, Android).

## Snelstart
\`\`\`bash
docker compose up -d
cd backend && npm install && npx prisma migrate dev
cd ../admin-web && npm install && npm run dev
cd ../game-client && flutter pub get && flutter run -d macos
\`\`\`
`,
    'docker-compose.yml': `services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: hashdesk
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:-hashdesk_dev_local}
      POSTGRES_DB: hashdesk_empire
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    ports:
      - "6379:6379"
    command: redis-server --appendonly yes

volumes:
  pgdata:
`,
    'backend/package.json': JSON.stringify(
      {
        name: 'hashdesk-backend',
        version: '1.0.0',
        private: true,
        scripts: {
          start: 'nest start',
          'start:dev': 'nest start --watch',
          build: 'nest build',
          'prisma:generate': 'prisma generate',
        },
        dependencies: {
          '@nestjs/common': '^10.4.0',
          '@nestjs/core': '^10.4.0',
          '@nestjs/platform-express': '^10.4.0',
          '@nestjs/websockets': '^10.4.0',
          '@nestjs/platform-socket.io': '^10.4.0',
          '@prisma/client': '^5.20.0',
          ioredis: '^5.4.1',
          'socket.io': '^4.8.0',
          'class-validator': '^0.14.1',
        },
        devDependencies: {
          '@nestjs/cli': '^10.4.0',
          prisma: '^5.20.0',
          typescript: '^5.6.0',
        },
      },
      null,
      2
    ),
    'admin-web/package.json': JSON.stringify(
      {
        name: 'hashdesk-admin-web',
        version: '1.0.0',
        private: true,
        scripts: {
          dev: 'next dev -p 3001',
          build: 'next build',
          start: 'next start -p 3001',
        },
        dependencies: {
          next: '^15.0.0',
          react: '^19.0.0',
          'react-dom': '^19.0.0',
          'lucide-react': '^0.460.0',
        },
        devDependencies: {
          tailwindcss: '^3.4.14',
          typescript: '^5.6.0',
        },
      },
      null,
      2
    ),
    'game-client/pubspec.yaml': `name: hashdesk_silicon_empire
description: HashDesk: Silicon Empire — Desktop Companion, Idle Tycoon & Circuit Puzzle.
publish_to: 'none'
version: 1.0.0+1

environment:
  sdk: '>=3.4.0 <4.0.0'

dependencies:
  flutter:
    sdk: flutter
  flame: ^1.21.0
  dio: ^5.7.0
  socket_io_client: ^3.0.0
  tray_manager: ^0.2.4
  window_manager: ^0.4.2
  shared_preferences: ^2.3.2
  url_launcher: ^6.3.1

dev_dependencies:
  flutter_test:
    sdk: flutter
  flutter_lints: ^5.0.0

flutter:
  uses-material-design: true
  assets:
    - assets/manifest.json
    - assets/images/
    - assets/images/icons/
    - assets/images/environments/
    - assets/images/ui/
    - assets/images/minigames/
    - assets/animations/
    - assets/animations/rigs/
    - assets/animations/currency/
    - assets/animations/vfx/
`,
  };

  const written: string[] = [];
  for (const [rel, content] of Object.entries(files)) {
    writeWorkspaceFile(rel, content);
    written.push(rel);
  }
  // Ensure GAME_BIBLE.md exists too
  const biblePath = resolveWorkspacePath(WORKSPACE_ROOT, 'shared/GAME_BIBLE.md');
  if (!fs.existsSync(biblePath)) {
    fs.writeFileSync(biblePath, GAME_BIBLE_MARKDOWN, 'utf-8');
  }
  written.push('shared/GAME_BIBLE.md');
  return written;
}

export type BuildCommandKey =
  | 'check_env'
  | 'flutter_create'
  | 'flutter_pub_get'
  | 'flutter_build_macos'
  | 'backend_install'
  | 'admin_install';

interface CommandSpec {
  label: string;
  steps: Array<{ cmd: string; args: string[]; cwdRel: string }>;
}

export const BUILD_COMMANDS: Record<BuildCommandKey, CommandSpec> = {
  check_env: {
    label: 'Omgeving controleren (Node, Flutter, Xcode, Docker)',
    steps: [
      { cmd: 'node', args: ['-v'], cwdRel: '.' },
      { cmd: 'npm', args: ['-v'], cwdRel: '.' },
      { cmd: 'flutter', args: ['--version'], cwdRel: '.' },
      { cmd: 'xcodebuild', args: ['-version'], cwdRel: '.' },
      { cmd: 'docker', args: ['--version'], cwdRel: '.' },
    ],
  },
  flutter_create: {
    label: 'Flutter Cross-Platform Project initialiseren',
    steps: [
      {
        cmd: 'flutter',
        args: ['create', '--platforms=macos,ios,android,web', '.'],
        cwdRel: 'game-client',
      },
    ],
  },
  flutter_pub_get: {
    label: 'Flutter Dependencies ophalen (pub get)',
    steps: [{ cmd: 'flutter', args: ['pub', 'get'], cwdRel: 'game-client' }],
  },
  flutter_build_macos: {
    label: 'macOS Universal Binary bouwen (arm64 + x86_64)',
    steps: [{ cmd: 'flutter', args: ['build', 'macos', '--release'], cwdRel: 'game-client' }],
  },
  backend_install: {
    label: 'Backend Dependencies installeren (NestJS)',
    steps: [{ cmd: 'npm', args: ['install'], cwdRel: 'backend' }],
  },
  admin_install: {
    label: 'Admin & Web Portal Dependencies installeren (Next.js)',
    steps: [{ cmd: 'npm', args: ['install'], cwdRel: 'admin-web' }],
  },
};

export async function runWhitelistedBuildCommand(
  commandKey: BuildCommandKey,
  onChunk: (line: string) => void
): Promise<{ exitCode: number }> {
  const spec = BUILD_COMMANDS[commandKey];
  if (!spec) {
    onChunk(`[FOUT] Onbekend commando: ${commandKey}\n`);
    return { exitCode: 1 };
  }

  ensureWorkspaceInitialized();
  onChunk(`=== ${spec.label} ===\n`);

  if (IS_VERCEL) {
    onChunk(
      `[Vercel Serverless Runtime] Lokale CLI-builds (${commandKey}) draaien niet in een stateless Vercel container.\n` +
      `Gebruik in plaats daarvan de knop "Download macOS .app (.zip)" om direct een werkende macOS-app te downloaden,\n` +
      `of gebruik de meegeleverde GitHub Actions workflow (.github/workflows/build-macos-app.yml) voor Flutter builds in de cloud.\n`
    );
    return { exitCode: 0 };
  }

  let overallCode = 0;
  for (const step of spec.steps) {
    const cwd =
      step.cwdRel === '.'
        ? WORKSPACE_ROOT
        : resolveWorkspacePath(WORKSPACE_ROOT, step.cwdRel);
    fs.mkdirSync(cwd, { recursive: true });
    onChunk(`\n$ ${step.cmd} ${step.args.join(' ')}  (cwd: workspace/${step.cwdRel})\n`);

    const code = await new Promise<number>((resolve) => {
      const child = spawn(step.cmd, step.args, {
        cwd,
        shell: false, // STRICT: never invoke a shell
        env: { ...process.env, FORCE_COLOR: '0' },
      });

      child.stdout.on('data', (buf: Buffer) => onChunk(buf.toString('utf-8')));
      child.stderr.on('data', (buf: Buffer) => onChunk(buf.toString('utf-8')));
      child.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT') {
          onChunk(`[NIET GEÏNSTALLEERD] '${step.cmd}' niet gevonden op dit systeem.\n`);
        } else {
          onChunk(`[FOUT] ${err.message}\n`);
        }
        resolve(commandKey === 'check_env' ? 0 : 127);
      });
      child.on('close', (exitCode) => {
        resolve(exitCode ?? 0);
      });
    });

    if (code !== 0) {
      overallCode = code;
      if (commandKey !== 'check_env') break;
    }
  }

  onChunk(`\n=== Afgerond (exit code ${overallCode}) ===\n`);
  return { exitCode: overallCode };
}
