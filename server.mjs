#!/usr/bin/env node
/**
 * HashDesk: Silicon Empire — Complete Game & Animation Studio
 * Zero-Dependency Standalone macOS / Node.js 18+ Server
 * Binds strictly to 127.0.0.1:4848 — no npm install required.
 */

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const imageJobs = new Map();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HOST = '127.0.0.1';
const PORT = Number(process.env.STUDIO_PORT || 4848);
const PUBLIC_DIR = path.resolve(__dirname, 'public');
const WORKSPACE_ROOT = path.resolve(__dirname, 'workspace');

const GAME_BIBLE_MD = `# HashDesk: Silicon Empire — Complete Game Bible

> **Bron van waarheid** voor Game Design, Compliance, Economie, UI/UX, Database Schema en API Contract.

## A. Productidentiteit & Compliance Regels
- **Titel:** *HashDesk: Silicon Empire* (Genre: Desktop Companion, Idle Tycoon & Circuit-Puzzel).
- **Doelplatforms:** macOS (Universal Binary: Apple Silicon \`arm64\` + Intel \`x86_64\`), iOS (iPhone), iPadOS (iPad), Android en Web Portal.
- **Compliance (Strikt):**
  1. **Géén echte on-device mining** (conform Apple App Store Guidelines 3.1.5(ii) & 2.4.2): 100% simulatie. CPU/GPU van het apparaat wordt nooit gebruikt voor crypto-hashing.
  2. **100% Server-Authoritative:** De client rendert alleen graphics en stuurt gebruikersacties. Alle balansen, block-drops, koel-events, advertentie-rewards, shortlink-callbacks en uitbetalingen worden server-side berekend en gevalideerd.
  3. **Géén Custodial Wallet (EU MiCA & Google Play):** Gebruikers sparen in-game loyalty-punten (\`Satoshis / Sats\`). Bij "Claim / Withdraw" worden deze via een externe Lightning API (ZBD, Blink of LNbits) direct overgemaakt naar het eigen externe Lightning-adres / LNURL van de speler.
  4. **Store-Veilige Shortlinks (Platform Switch):** Vanwege Apple (3.1.5(v)) en Google Play-regels worden externe shortlink-netwerken in officiële App Store / Play Store builds verborgen via een per-provider Platform Switch (\`web\`, \`macos_dmg\`, \`macos_store\`, \`ios\`, \`ipados\`, \`android_play\`, \`android_apk\`). Op het gekoppelde Web Portal en directe \`.dmg\`/\`.apk\` builds staan alle shortlinks wel actief op hetzelfde cloud-account.
  5. **Géén ROI / Pay-to-Earn beloftes in IAP:** Alleen cosmetische skins, QoL-upgrades of ad-free perks.

## B. Progressie, Datacenter-Levels & Hardware
- **Level 1–3: Zolderkamer HQ (Attic)** — max 4 rack-slots, 100W, +0.5°C/s. Start met **Heater-Gen Legacy Rigs**.
- **Level 4–6: Ondergrondse Bunker** — max 8 rack-slots, 500W, vloeistofgekoelde muren. Ontgrendelt **Open-Frame Dual GPU Rigs** en **Quantum Silicon Monoliths**.
- **Level 7+: Maanbasis (Orbital Glass-Dome)** — max 12 rack-slots, 2000W zonne-energie, geen hitte-straf, ontgrendelt **Cryo Immersion ASIC Tanks**.
- **Upgrades:** Koelunits, Zonnepanelen / Power Grid, Offline Idle Cap (4u -> 8u mits < 90°C bij afsluiten).

## C. Thermisch Beheer, Actieve Mini-Games & Events
- **Thermisch Systeem (24°C – 100°C):** 75°C–89°C waarschuwing + rook/vonken VFX; 90°C–100°C Thermal Throttling (-60% Hashrate). Actief Koelen: -20°C direct met korte cooldown.
- **Mini-Game 1: Hash Breaker:** Timing-balk op 100% Block-balk. Gouden middenzone = 2x HashCredits + Golden Block (echte Sats).
- **Mini-Game 2: Circuit Overclock:** Top-down 3x3 PCB puzzel binnen 20s -> directe reset naar 24°C + 15m 1.5x Overclock.
- **Sponsor Airdrop Drone:** Vliegt periodiek door het datacenter voor vrijwillige Rewarded Video Ad of directe sponsor-actie.

## D. Verdienmechanieken & Anti-Cheat Flows
1. **Rewarded Video Ads:** Liquid Nitrogen Overclock (2x Hashrate & 2x Golden Block-kans voor 2u).
2. **Directe In-Game Sponsor Billboards:** Virtueel holo-scherm met banners vanuit Admin Paneel.
3. **Shortlinks ("Encrypted Data Routing"):** \`POST /api/v1/shortlinks/start\` -> Redis UUID \`session_token\` (TTL 30m) + \`ipHash\` + \`startTimestamp\` -> callback \`GET /api/v1/shortlinks/callback?token=...\` verifieert ongebruikt + IP/UA + \`>= minCompletionSeconds\` -> WebSocket \`balance_updated\`.
4. **Wekelijkse Leaderboards:** Wekelijkse bonus-Sats pot.

## E. UI Schermen & Platformspecifieke Ervaring
- 8 Schermen: Login/Cloud Sync, Datacenter Hoofdscherm, Shop & Upgrades, Mini-Games Modal, Encrypted Data Routes, Leaderboard, Lightning Kluis, Instellingen.
- **macOS (arm64 + x86_64):** Live Menu Bar Ticker (\`tray_manager\`), Picture-in-Picture Mini-Rack Widget (\`window_manager\`), Trackpad Haptics.
- **iOS & Android:** Portrait-first bediening, swipe-to-cool, Rewarded Video Ads (AdMob/AppLovin abstractielaag), Home Screen Widgets.
- **iPadOS:** Landscape Split-View Command Center.

## F. Database Schema & API Contract
- **Prisma Tabellen:** \`User\`, \`UserDevice\`, \`MinerCatalog\`, \`UserRig\`, \`DatacenterState\`, \`ShortlinkProvider\`, \`ShortlinkSession\`, \`AdRewardLog\`, \`SponsorBanner\`, \`PayoutRequest\`, \`LeaderboardSeason\`, \`AuditLog\`, \`RemoteConfig\`.
- **API Endpoints (/api/v1):** Auth/State, Monetization, Payouts, Admin (2FA + RBAC).
- **WebSocket Events (Socket.io):** \`balance_updated\`, \`block_ready\`, \`sponsor_updated\`, \`global_event\`.
`;

const DEFAULT_CONFIG = {
  version: '1.0.0',
  updatedAt: new Date().toISOString(),
  global: {
    btcPriceUsd: 95000,
    dau: 5000,
    adCpmUsd: 14.5,
    rewardedAdsPerDauPerDay: 2.2,
    sponsorMonthlyUsd: 2400,
    shortlinkCompletionRatePct: 24,
    offlineCapHours: 4,
    offlineCapMaxHours: 8,
    baseCoolingPowerPerSec: 1.8,
    activeCoolDropC: 20,
    activeCoolCooldownSec: 5,
    goldenBlockChancePct: 18,
    goldenBlockRewardSats: 25,
    weeklyLeaderboardPotSats: 250000,
    minTargetProfitMarginPct: 30,
  },
  miners: [
    { id: 'heater_gen', name: 'Heater-Gen Legacy Rig', tier: 1, costHC: 120, hashrateHS: 45, heatPerSec: 1.4, powerWatts: 30, unlockLevel: 1, assetSlug: 'rig_heater_gen_legacy' },
    { id: 'dual_gpu', name: 'Open-Frame Dual GPU Rig', tier: 2, costHC: 650, hashrateHS: 240, heatPerSec: 2.1, powerWatts: 75, unlockLevel: 4, assetSlug: 'rig_open_frame_dual_gpu' },
    { id: 'quantum_monolith', name: 'Quantum Silicon Monolith', tier: 3, costHC: 2800, hashrateHS: 1150, heatPerSec: 0.7, powerWatts: 55, unlockLevel: 5, assetSlug: 'rig_quantum_silicon_monolith' },
    { id: 'cryo_tank', name: 'Cryo Immersion ASIC Tank', tier: 4, costHC: 11000, hashrateHS: 5400, heatPerSec: 1.1, powerWatts: 180, unlockLevel: 7, assetSlug: 'rig_cryo_immersion_tank' },
  ],
  shortlinks: [
    {
      id: 'route_alpha',
      name: 'Encrypted Relay Alpha',
      rpmUsd: 6.5,
      rewardSats: 12,
      rewardHC: 350,
      dailyLimit: 3,
      minCompletionSeconds: 15,
      enabled: true,
      platforms: { web: true, macos_dmg: true, macos_store: false, ios: false, ipados: false, android_play: false, android_apk: true },
    },
    {
      id: 'route_nexus',
      name: 'Quantum Proxy Route',
      rpmUsd: 8.2,
      rewardSats: 16,
      rewardHC: 500,
      dailyLimit: 2,
      minCompletionSeconds: 20,
      enabled: true,
      platforms: { web: true, macos_dmg: true, macos_store: false, ios: false, ipados: false, android_play: false, android_apk: true },
    },
    {
      id: 'route_orbital',
      name: 'Orbital Sponsor Tunnel',
      rpmUsd: 5.0,
      rewardSats: 8,
      rewardHC: 250,
      dailyLimit: 5,
      minCompletionSeconds: 12,
      enabled: true,
      platforms: { web: true, macos_dmg: true, macos_store: false, ios: false, ipados: false, android_play: false, android_apk: true },
    },
  ],
  treasury: {
    minWithdrawSats: 500,
    autoApproveMaxSats: 5000,
    dailyHotWalletLimitSats: 1500000,
    circuitBreakerPayoutRatioPct: 65,
    lightningProvider: 'ZBD',
    feeReservePct: 2.5,
  },
};

const BUILD_COMMANDS = {
  check_env: [
    { cmd: 'node', args: ['-v'], cwdRel: '.' },
    { cmd: 'npm', args: ['-v'], cwdRel: '.' },
    { cmd: 'flutter', args: ['--version'], cwdRel: '.' },
    { cmd: 'xcodebuild', args: ['-version'], cwdRel: '.' },
    { cmd: 'docker', args: ['--version'], cwdRel: '.' },
  ],
  flutter_create: [{ cmd: 'flutter', args: ['create', '--platforms=macos,ios,android,web', '.'], cwdRel: 'game-client' }],
  flutter_pub_get: [{ cmd: 'flutter', args: ['pub', 'get'], cwdRel: 'game-client' }],
  flutter_build_macos: [{ cmd: 'flutter', args: ['build', 'macos', '--release'], cwdRel: 'game-client' }],
  backend_install: [{ cmd: 'npm', args: ['install'], cwdRel: 'backend' }],
  admin_install: [{ cmd: 'npm', args: ['install'], cwdRel: 'admin-web' }],
};

function resolveSafePath(baseDir, relPath) {
  if (typeof relPath !== 'string' || !relPath.trim() || relPath.includes('\0')) {
    throw new Error('Ongeldig bestandspad.');
  }
  const base = path.resolve(baseDir);
  const cleaned = relPath.replace(/^\/+/, '');
  const resolved = path.resolve(base, cleaned);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new Error(`Path traversal geblokkeerd: ${relPath}`);
  }
  return resolved;
}

function sanitizeSegment(str, fallback = 'asset') {
  return String(str || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64) || fallback;
}

function initWorkspace() {
  for (const dir of ['shared', 'game-client/assets/images', 'game-client/assets/animations', 'backend', 'admin-web']) {
    fs.mkdirSync(resolveSafePath(WORKSPACE_ROOT, dir), { recursive: true });
  }
  const biblePath = resolveSafePath(WORKSPACE_ROOT, 'shared/GAME_BIBLE.md');
  if (!fs.existsSync(biblePath)) fs.writeFileSync(biblePath, GAME_BIBLE_MD, 'utf-8');

  const configPath = resolveSafePath(WORKSPACE_ROOT, 'shared/game_config.json');
  if (!fs.existsSync(configPath)) fs.writeFileSync(configPath, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf-8');

  rebuildManifest();
}

function rebuildManifest() {
  const imagesDir = resolveSafePath(WORKSPACE_ROOT, 'game-client/assets/images');
  const animDir = resolveSafePath(WORKSPACE_ROOT, 'game-client/assets/animations');
  const assetsRoot = resolveSafePath(WORKSPACE_ROOT, 'game-client/assets');
  const images = [];
  const animations = [];

  const walkImages = (dir, cat) => {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walkImages(full, ent.name);
      else if (ent.isFile() && ent.name.endsWith('.png')) {
        images.push({
          name: ent.name.replace(/\.png$/, ''),
          category: cat,
          relativePath: path.relative(WORKSPACE_ROOT, full).replace(/\\/g, '/'),
          url: '/workspace-assets/' + path.relative(assetsRoot, full).replace(/\\/g, '/'),
          sizeBytes: fs.statSync(full).size,
        });
      }
    }
  };

  const walkAnims = (dir, cat) => {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walkAnims(full, ent.name);
      else if (ent.isFile() && ent.name.endsWith('_atlas.json')) {
        try {
          const atlas = JSON.parse(fs.readFileSync(full, 'utf-8'));
          const sheetAbs = path.join(path.dirname(full), atlas.sheetFile);
          if (!fs.existsSync(sheetAbs)) continue;
          animations.push({
            name: atlas.name,
            category: cat,
            sheetPath: path.relative(WORKSPACE_ROOT, sheetAbs).replace(/\\/g, '/'),
            sheetUrl: '/workspace-assets/' + path.relative(assetsRoot, sheetAbs).replace(/\\/g, '/'),
            atlasPath: path.relative(WORKSPACE_ROOT, full).replace(/\\/g, '/'),
            atlas,
          });
        } catch {}
      }
    }
  };

  walkImages(imagesDir, 'root');
  walkAnims(animDir, 'root');

  const manifest = { updatedAt: new Date().toISOString(), images, animations };
  fs.writeFileSync(resolveSafePath(WORKSPACE_ROOT, 'game-client/assets/manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');
  return manifest;
}

function getTree(dirAbs = WORKSPACE_ROOT) {
  if (!fs.existsSync(dirAbs)) return [];
  return fs
    .readdirSync(dirAbs, { withFileTypes: true })
    .filter((e) => !['node_modules', '.git', '.dart_tool'].includes(e.name))
    .map((e) => {
      const full = path.join(dirAbs, e.name);
      const rel = path.relative(WORKSPACE_ROOT, full).replace(/\\/g, '/');
      if (e.isDirectory()) return { name: e.name, path: rel, type: 'dir', children: getTree(full) };
      return { name: e.name, path: rel, type: 'file', size: fs.statSync(full).size };
    })
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
}

function flattenFiles(nodes) {
  const out = [];
  for (const n of nodes) {
    if (n.type === 'file') out.push(n.path);
    else if (n.children) out.push(...flattenFiles(n.children));
  }
  return out;
}

function getApiKey() {
  return (process.env.GEMINI_API_KEY || '').trim();
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 50 * 1024 * 1024) throw new Error('Payload te groot (>50MB).');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf-8');
  return raw ? JSON.parse(raw) : {};
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const ALLOWED_IMAGE_MODELS = new Set([
  'gemini-nano-banana-3',
  'gemini-3.1-flash-image',
  'gemini-3.1-flash-lite-image',
  'gemini-3-pro-image',
]);

const ALLOWED_CODE_MODELS = new Set([
  'gemini-3.8-flash',
  'gemini-helium',
  'gemini-4-argon',
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-3.1-pro-preview',
]);

async function callGeminiRestImage(body) {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('Stel GEMINI_API_KEY in via je macOS terminal (export GEMINI_API_KEY=...) en herstart server.mjs.');

  const requestedModel = String(body.model || 'gemini-nano-banana-3');
  const model = ALLOWED_IMAGE_MODELS.has(requestedModel) ? requestedModel : 'gemini-nano-banana-3';
  const isNano3 = model === 'gemini-nano-banana-3';
  const parts = [];

  if (body.referenceBase64) {
    const clean = String(body.referenceBase64).replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    parts.push({ inlineData: { mimeType: 'image/png', data: clean } });
  }
  if (body.prompt && body.task !== 'UPSCALE') {
    parts.push({ text: body.prompt });
  }

  const imageConfig = {
    aspectRatio: body.aspectRatio || '1:1',
    imageSize: body.imageSize || '1K',
  };
  if (isNano3) {
    if (body.transparent) imageConfig.background = 'TRANSPARENT';
    if (body.task === 'UPSCALE') imageConfig.task = 'UPSCALE';
  }

  const payload = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: ['IMAGE'],
      imageConfig,
    },
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(payload),
  });
  const json = await resp.json();
  if (!resp.ok) throw new Error(json?.error?.message || `Gemini HTTP ${resp.status}`);

  for (const cand of json.candidates || []) {
    for (const part of cand.content?.parts || []) {
      if (part.inlineData?.data) {
        return { base64: part.inlineData.data, mimeType: part.inlineData.mimeType || 'image/png', modelUsed: model };
      }
    }
  }
  throw new Error('Geen afbeelding ontvangen in Gemini respons.');
}

async function callGeminiRestCode(body) {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('Stel GEMINI_API_KEY in via je macOS terminal (export GEMINI_API_KEY=...) en herstart server.mjs.');

  const requestedModel = String(body.model || 'gemini-3.8-flash');
  const model = ALLOWED_CODE_MODELS.has(requestedModel) ? requestedModel : 'gemini-3.8-flash';
  const bible = fs.readFileSync(resolveSafePath(WORKSPACE_ROOT, 'shared/GAME_BIBLE.md'), 'utf-8');
  const config = fs.readFileSync(resolveSafePath(WORKSPACE_ROOT, 'shared/game_config.json'), 'utf-8');
  const manifest = JSON.stringify(rebuildManifest(), null, 2);
  const files = flattenFiles(getTree()).join('\n');

  const sysText = `Je bent een Senior Principal Software Architect voor HashDesk: Silicon Empire.\nVolg strikt de GAME BIBLE, game_config.json en manifest.json.\n\n=== GAME_BIBLE.md ===\n${bible}\n\n=== game_config.json ===\n${config}\n\n=== manifest.json ===\n${manifest}\n\n=== WORKSPACE BESTANDEN ===\n${files}`;

  const payload = {
    systemInstruction: { parts: [{ text: sysText }] },
    contents: [{ role: 'user', parts: [{ text: `Fase: ${body.phaseTitle || 'Vrij'}\n\nOpdracht:\n${body.prompt}` }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          summary: { type: 'STRING' },
          files: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                path: { type: 'STRING' },
                content: { type: 'STRING' },
              },
              required: ['path', 'content'],
            },
          },
        },
        required: ['summary', 'files'],
      },
    },
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(payload),
  });
  const json = await resp.json();
  if (!resp.ok) throw new Error(json?.error?.message || `Gemini HTTP ${resp.status}`);

  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Lege respons ontvangen van Gemini.');
  const parsed = JSON.parse(text);
  const writtenFiles = [];
  for (const f of parsed.files || []) {
    if (f.path && typeof f.content === 'string') {
      const abs = resolveSafePath(WORKSPACE_ROOT, f.path);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, f.content, 'utf-8');
      writtenFiles.push(f.path);
    }
  }
  return { summary: parsed.summary || 'Code gegenereerd.', writtenFiles, modelUsed: model };
}

function scaffoldBase() {
  const map = {
    'README.md': '# HashDesk: Silicon Empire Monorepo\n\nStart met `docker compose up -d` en `flutter run -d macos`.\n',
    'docker-compose.yml': 'services:\n  postgres:\n    image: postgres:16-alpine\n    ports: ["5432:5432"]\n    environment:\n      POSTGRES_USER: hashdesk\n      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-hashdesk_local}\n      POSTGRES_DB: hashdesk_empire\n  redis:\n    image: redis:7-alpine\n    ports: ["6379:6379"]\n',
    'backend/package.json': JSON.stringify({ name: 'hashdesk-backend', version: '1.0.0', private: true, scripts: { start: 'nest start' } }, null, 2),
    'admin-web/package.json': JSON.stringify({ name: 'hashdesk-admin-web', version: '1.0.0', private: true, scripts: { dev: 'next dev -p 3001' } }, null, 2),
    'game-client/pubspec.yaml': 'name: hashdesk_silicon_empire\nversion: 1.0.0+1\nenvironment:\n  sdk: ">=3.4.0 <4.0.0"\ndependencies:\n  flutter:\n    sdk: flutter\n  flame: ^1.21.0\n  tray_manager: ^0.2.4\n  window_manager: ^0.4.2\nflutter:\n  uses-material-design: true\n  assets:\n    - assets/manifest.json\n    - assets/images/\n    - assets/animations/\n',
  };
  const written = [];
  for (const [rel, content] of Object.entries(map)) {
    const abs = resolveSafePath(WORKSPACE_ROOT, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf-8');
    written.push(rel);
  }
  return written;
}

initWorkspace();

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const pathname = urlObj.pathname;

    if (req.method === 'GET' && pathname === '/') {
      const htmlPath = resolveSafePath(PUBLIC_DIR, 'index.html');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(htmlPath).pipe(res);
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/workspace-assets/')) {
      const sub = pathname.replace(/^\/workspace-assets\//, '');
      const abs = resolveSafePath(path.resolve(WORKSPACE_ROOT, 'game-client/assets'), sub);
      if (!fs.existsSync(abs)) return sendJson(res, 404, { error: 'Asset niet gevonden' });
      const mime = abs.endsWith('.json') ? 'application/json' : 'image/png';
      res.writeHead(200, { 'Content-Type': mime });
      fs.createReadStream(abs).pipe(res);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/studio/context') {
      const bible = fs.readFileSync(resolveSafePath(WORKSPACE_ROOT, 'shared/GAME_BIBLE.md'), 'utf-8');
      const cfg = JSON.parse(fs.readFileSync(resolveSafePath(WORKSPACE_ROOT, 'shared/game_config.json'), 'utf-8'));
      const manifest = rebuildManifest();
      return sendJson(res, 200, {
        bibleLength: bible.length,
        configMiners: cfg.miners.length,
        staticAssetsCount: manifest.images.length,
        animatedAssetsCount: manifest.animations.length,
        workspaceFilesCount: flattenFiles(getTree()).length,
        geminiConfigured: Boolean(getApiKey()),
      });
    }

    if (req.method === 'GET' && pathname === '/api/config') {
      return sendJson(res, 200, JSON.parse(fs.readFileSync(resolveSafePath(WORKSPACE_ROOT, 'shared/game_config.json'), 'utf-8')));
    }

    if (req.method === 'PUT' && pathname === '/api/config') {
      const body = await readJsonBody(req);
      body.updatedAt = new Date().toISOString();
      fs.writeFileSync(resolveSafePath(WORKSPACE_ROOT, 'shared/game_config.json'), JSON.stringify(body, null, 2), 'utf-8');
      return sendJson(res, 200, body);
    }

    if (req.method === 'GET' && pathname === '/api/assets/manifest') {
      return sendJson(res, 200, rebuildManifest());
    }

    if (req.method === 'POST' && pathname === '/api/assets/save-static') {
      const { category, slug, base64Png } = await readJsonBody(req);
      const cat = sanitizeSegment(category, 'misc');
      const sl = sanitizeSegment(slug, 'asset');
      const rel = `game-client/assets/images/${cat}/${sl}.png`;
      const abs = resolveSafePath(WORKSPACE_ROOT, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, Buffer.from(String(base64Png).replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ''), 'base64'));
      return sendJson(res, 200, { relativePath: rel, manifest: rebuildManifest() });
    }

    if (req.method === 'POST' && pathname === '/api/assets/save-animation') {
      const { category, slug, base64SheetPng, atlas } = await readJsonBody(req);
      const cat = sanitizeSegment(category, 'rigs');
      const sl = sanitizeSegment(slug, 'sprite');
      const sheetRel = `game-client/assets/animations/${cat}/${sl}_sheet.png`;
      const atlasRel = `game-client/assets/animations/${cat}/${sl}_atlas.json`;
      const sheetAbs = resolveSafePath(WORKSPACE_ROOT, sheetRel);
      const atlasAbs = resolveSafePath(WORKSPACE_ROOT, atlasRel);
      fs.mkdirSync(path.dirname(sheetAbs), { recursive: true });
      fs.writeFileSync(sheetAbs, Buffer.from(String(base64SheetPng).replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ''), 'base64'));
      fs.writeFileSync(atlasAbs, JSON.stringify({ ...atlas, name: sl, category: cat, sheetFile: `${sl}_sheet.png` }, null, 2), 'utf-8');
      return sendJson(res, 200, { sheetPath: sheetRel, atlasPath: atlasRel, manifest: rebuildManifest() });
    }

    if (req.method === 'POST' && pathname === '/api/gemini/image-jobs') {
      const body = await readJsonBody(req);
      const jobId = 'img_' + crypto.randomBytes(8).toString('hex');
      const job = { jobId, status: 'pending', createdAt: Date.now() };
      imageJobs.set(jobId, job);
      (async () => {
        try {
          const result = await callGeminiRestImage(body);
          const rel = `game-client/assets/.previews/${jobId}.png`;
          const abs = resolveSafePath(WORKSPACE_ROOT, rel);
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          fs.writeFileSync(abs, Buffer.from(result.base64, 'base64'));
          job.status = 'done';
          job.previewUrl = `/workspace-assets/.previews/${jobId}.png?t=${Date.now()}`;
          job.mimeType = result.mimeType;
          job.modelUsed = result.modelUsed;
        } catch (e) {
          job.status = 'error';
          job.error = e?.message || 'Genereren mislukt';
        }
      })();
      return sendJson(res, 202, { jobId, status: 'pending' });
    }

    if (req.method === 'GET' && pathname.startsWith('/api/gemini/image-jobs/')) {
      const jobId = pathname.replace('/api/gemini/image-jobs/', '');
      const job = imageJobs.get(jobId);
      if (!job) return sendJson(res, 404, { error: 'Taak niet gevonden.' });
      return sendJson(res, 200, job);
    }

    if (req.method === 'POST' && pathname === '/api/gemini/image') {
      const body = await readJsonBody(req);
      const result = await callGeminiRestImage(body);
      const jobId = 'img_' + crypto.randomBytes(8).toString('hex');
      const rel = `game-client/assets/.previews/${jobId}.png`;
      const abs = resolveSafePath(WORKSPACE_ROOT, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, Buffer.from(result.base64, 'base64'));
      return sendJson(res, 200, {
        previewUrl: `/workspace-assets/.previews/${jobId}.png?t=${Date.now()}`,
        mimeType: result.mimeType,
        modelUsed: result.modelUsed,
      });
    }

    if (req.method === 'POST' && pathname === '/api/gemini/code') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await callGeminiRestCode(body));
    }

    if (req.method === 'POST' && pathname === '/api/workspace/scaffold') {
      return sendJson(res, 200, { written: scaffoldBase(), tree: getTree() });
    }

    if (req.method === 'GET' && pathname === '/api/workspace/tree') {
      return sendJson(res, 200, { tree: getTree() });
    }

    if (req.method === 'GET' && pathname === '/api/workspace/file') {
      const rel = urlObj.searchParams.get('path') || '';
      const abs = resolveSafePath(WORKSPACE_ROOT, rel);
      return sendJson(res, 200, { path: rel, content: fs.readFileSync(abs, 'utf-8') });
    }

    if (req.method === 'PUT' && pathname === '/api/workspace/file') {
      const { path: rel, content } = await readJsonBody(req);
      const abs = resolveSafePath(WORKSPACE_ROOT, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content, 'utf-8');
      return sendJson(res, 200, { ok: true, path: rel });
    }

    if (req.method === 'GET' && pathname.startsWith('/api/build/run/')) {
      const key = pathname.replace('/api/build/run/', '');
      const steps = BUILD_COMMANDS[key];
      if (!steps) return sendJson(res, 400, { error: 'Commando niet op whitelist.' });

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      const emit = (ev, data) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);

      let code = 0;
      for (const s of steps) {
        const cwd = s.cwdRel === '.' ? WORKSPACE_ROOT : resolveSafePath(WORKSPACE_ROOT, s.cwdRel);
        fs.mkdirSync(cwd, { recursive: true });
        emit('log', { text: `$ ${s.cmd} ${s.args.join(' ')}\n` });
        code = await new Promise((resolve) => {
          const child = spawn(s.cmd, s.args, { cwd, shell: false });
          child.stdout.on('data', (b) => emit('log', { text: b.toString('utf-8') }));
          child.stderr.on('data', (b) => emit('log', { text: b.toString('utf-8') }));
          child.on('error', (err) => {
            emit('log', { text: `[NIET GEVONDEN] ${s.cmd}: ${err.message}\n` });
            resolve(key === 'check_env' ? 0 : 127);
          });
          child.on('close', (c) => resolve(c ?? 0));
        });
        if (code !== 0 && key !== 'check_env') break;
      }
      emit('done', { exitCode: code });
      res.end();
      return;
    }

    sendJson(res, 404, { error: 'Route niet gevonden.' });
  } catch (err) {
    sendJson(res, 500, { error: err?.message || 'Interne serverfout.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\nHashDesk: Silicon Empire Studio draait op http://${HOST}:${PORT}`);
  console.log(`Workspace locatie: ${WORKSPACE_ROOT}`);
  console.log(`Gemini API key via env: ${getApiKey() ? 'Geconfigureerd' : 'Niet ingesteld (export GEMINI_API_KEY=...)'}\n`);
});
