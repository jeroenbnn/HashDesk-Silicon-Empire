import { GAME_BIBLE_MARKDOWN, type GameConfig } from './gameBible.js';
import { sanitizeSegment } from './workspacePaths.js';
import { buildZipArchive, type ZipEntryInput } from './zipBuilder.js';

export interface BundledAssetFile {
  /** Relative path under game-client/assets/, e.g. animations/rigs/rig_heater_gen_legacy_sheet.png */
  relativeAssetPath: string;
  /** Raw binary or UTF-8 content */
  data: Buffer;
}

export interface MacOsBundleManifest {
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
    atlas: {
      name: string;
      category: string;
      sheetFile: string;
      frameWidth: number;
      frameHeight: number;
      frameCount: number;
      fps: number;
      loop: boolean;
    };
  }>;
}

export interface BuildMacOsAppParams {
  config: GameConfig;
  manifest: MacOsBundleManifest;
  assetFiles: BundledAssetFile[];
  workspaceTextFiles?: Array<{ relativePath: string; content: string }>;
  appVersion?: string;
}

export const MACOS_APP_BUNDLE_DIR = 'HashDesk Silicon Empire.app';
export const MACOS_APP_ZIP_FILENAME = 'HashDesk-Silicon-Empire.app.zip';

function escapeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function generateInfoPlist(version = '1.0.0'): string {
  const safeVersion = version.replace(/[^0-9.]/g, '') || '1.0.0';
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>nl</string>
  <key>CFBundleDisplayName</key>
  <string>HashDesk: Silicon Empire</string>
  <key>CFBundleExecutable</key>
  <string>HashDesk</string>
  <key>CFBundleIdentifier</key>
  <string>com.hashdesk.siliconempire</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>HashDesk Silicon Empire</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${safeVersion}</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSPrincipalClass</key>
  <string>NSApplication</string>
</dict>
</plist>
`;
}

/**
 * Native macOS Universal launcher (arm64 + x86_64) using built-in Cocoa + WKWebView + NSStatusBar
 * via /usr/bin/osascript -l JavaScript, requiring zero external runtimes on macOS 12+.
 */
export function generateMacOsLauncherScript(): string {
  return `#!/bin/bash
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
RESOURCES_DIR="$(cd "$SCRIPT_DIR/../Resources" && pwd)"
export HASHDESK_RES_DIR="$RESOURCES_DIR"

/usr/bin/osascript -l JavaScript <<'JXA_EOF'
ObjC.import('Cocoa');
ObjC.import('WebKit');
ObjC.import('Foundation');

const env = $.NSProcessInfo.processInfo.environment;
const resDir = ObjC.unwrap(env.objectForKey('HASHDESK_RES_DIR'));
const gameDir = resDir + '/game';
const indexPath = gameDir + '/index.html';
const iconPath = resDir + '/AppIcon.png';

const app = $.NSApplication.sharedApplication;
app.setActivationPolicy($.NSApplicationActivationPolicyRegular);

ObjC.registerSubclass({
  name: 'HashDeskAppDelegate',
  superclass: 'NSObject',
  protocols: ['NSApplicationDelegate'],
  methods: {
    'applicationShouldTerminateAfterLastWindowClosed:': {
      types: ['bool', ['id']],
      implementation: function () {
        return true;
      },
    },
    'showMainWindow:': {
      types: ['void', ['id']],
      implementation: function () {
        if (globalThis.__hdWindow) {
          globalThis.__hdWindow.makeKeyAndOrderFront(null);
          app.activateIgnoringOtherApps(true);
        }
      },
    },
  },
});

const delegate = $.HashDeskAppDelegate.alloc.init;
app.delegate = delegate;

if ($.NSFileManager.defaultManager.fileExistsAtPath(iconPath)) {
  const icon = $.NSImage.alloc.initWithContentsOfFile(iconPath);
  if (icon) {
    app.setApplicationIconImage(icon);
  }
}

// Standard macOS application menu (Cmd+Q support)
const mainMenu = $.NSMenu.alloc.init;
const appMenuItem = $.NSMenuItem.alloc.init;
mainMenu.addItem(appMenuItem);
const appMenu = $.NSMenu.alloc.init;
const quitItem = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(
  'Sluit HashDesk: Silicon Empire',
  'terminate:',
  'q'
);
appMenu.addItem(quitItem);
appMenuItem.submenu = appMenu;
app.mainMenu = mainMenu;

// macOS Menu Bar Companion Status Item
const statusBar = $.NSStatusBar.systemStatusBar;
const statusItem = statusBar.statusItemWithLength($.NSVariableStatusItemLength);
statusItem.button.title = 'HashDesk';
const trayMenu = $.NSMenu.alloc.init;
const openItem = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(
  'Open Datacenter',
  'showMainWindow:',
  ''
);
openItem.target = delegate;
trayMenu.addItem(openItem);
trayMenu.addItem($.NSMenuItem.separatorItem);
const trayQuit = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(
  'Afsluiten',
  'terminate:',
  'q'
);
trayMenu.addItem(trayQuit);
statusItem.menu = trayMenu;

// Main Cocoa Window hosting WKWebView
const styleMask = 1 | 2 | 4 | 8; // Titled | Closable | Miniaturizable | Resizable
const frame = $.NSMakeRect(0, 0, 1280, 820);
const win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(
  frame,
  styleMask,
  2, // NSBackingStoreBuffered
  false
);
win.title = 'HashDesk: Silicon Empire';
win.minSize = $.NSMakeSize(960, 640);
win.backgroundColor = $.NSColor.colorWithSRGBRedGreenBlueAlpha(0.043, 0.067, 0.125, 1.0);
win.center;

const wkConfig = $.WKWebViewConfiguration.alloc.init;
const webView = $.WKWebView.alloc.initWithFrameConfiguration(win.contentView.bounds, wkConfig);
webView.autoresizingMask = 2 | 16; // WidthSizable | HeightSizable
win.contentView.addSubview(webView);

const gameDirUrl = $.NSURL.fileURLWithPathIsDirectory(gameDir, true);
const indexUrl = $.NSURL.fileURLWithPathIsDirectory(indexPath, false);
webView.loadFileURLAllowingReadAccessToURL(indexUrl, gameDirUrl);

globalThis.__hdWindow = win;
globalThis.__hdStatusItem = statusItem;

win.makeKeyAndOrderFront(null);
app.activateIgnoringOtherApps(true);
app.run;
JXA_EOF

STATUS=$?
if [ "$STATUS" -ne 0 ]; then
  /usr/bin/open "$RESOURCES_DIR/game/index.html"
fi
`;
}

export function generateGitHubMacOsWorkflow(): string {
  return `name: Build HashDesk macOS Universal (.app)

on:
  workflow_dispatch:
  push:
    branches: [ main ]

jobs:
  build-macos:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Flutter
        uses: subosito/flutter-action@v2
        with:
          channel: stable

      - name: Initialize macOS Platform & Fetch Packages
        working-directory: workspace/game-client
        run: |
          flutter create --platforms=macos .
          flutter pub get

      - name: Build macOS Universal Release (.app)
        working-directory: workspace/game-client
        run: flutter build macos --release

      - name: Zip .app Bundle
        working-directory: workspace/game-client/build/macos/Build/Products/Release
        run: zip -r HashDesk-Flutter-macOS.app.zip *.app

      - name: Upload macOS .app Artifact
        uses: actions/upload-artifact@v4
        with:
          name: HashDesk-Flutter-macOS-App
          path: workspace/game-client/build/macos/Build/Products/Release/HashDesk-Flutter-macOS.app.zip
`;
}

export function generateStandaloneMacOsGameHtml(
  config: GameConfig,
  manifest: MacOsBundleManifest
): string {
  // Rewrite workspace-assets URLs to local relative ./assets/ paths inside Resources/game/
  const localManifest = {
    updatedAt: manifest.updatedAt,
    images: manifest.images.map((img) => ({
      ...img,
      localUrl: './assets/' + img.url.replace(/^\/workspace-assets\//, '').split('?')[0],
    })),
    animations: manifest.animations.map((anim) => ({
      ...anim,
      localSheetUrl: './assets/' + anim.sheetUrl.replace(/^\/workspace-assets\//, '').split('?')[0],
    })),
  };

  const embeddedConfig = escapeJsonForHtmlScript(config);
  const embeddedManifest = escapeJsonForHtmlScript(localManifest);

  return `<!doctype html>
<html lang="nl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>HashDesk: Silicon Empire</title>
  <style>
    :root {
      --bg: #0B1120;
      --surface: #0F172A;
      --surface-2: #162033;
      --border: #1E293B;
      --text: #F1F5F9;
      --muted: #94A3B8;
      --amber: #F7931A;
      --cyan: #06B6D4;
      --emerald: #10B981;
      --rose: #F43F5E;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      user-select: none;
    }
    header {
      height: 54px;
      padding: 0 20px;
      background: #080D1A;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 14px; letter-spacing: 0.01em; }
    .brand-dot { width: 10px; height: 10px; border-radius: 3px; background: var(--amber); }
    .hud-stats { display: flex; align-items: center; gap: 18px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
    .stat { display: flex; flex-direction: column; align-items: flex-end; }
    .stat-label { color: var(--muted); font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
    .stat-val { font-weight: 700; font-size: 13px; }
    .amber { color: var(--amber); }
    .cyan { color: var(--cyan); }
    .emerald { color: var(--emerald); }
    .rose { color: var(--rose); }
    main {
      flex: 1;
      display: grid;
      grid-template-columns: 1fr 330px;
      gap: 16px;
      padding: 16px 20px 20px;
      max-width: 1400px;
      width: 100%;
      margin: 0 auto;
    }
    @media (max-width: 960px) {
      main { grid-template-columns: 1fr; }
    }
    .stage-card, .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
    }
    .stage-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
      font-size: 12px;
    }
    canvas {
      width: 100%;
      height: 460px;
      display: block;
      background: #070C17;
      cursor: pointer;
    }
    .actions-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 12px 16px;
      border-top: 1px solid var(--border);
      background: #0A1120;
    }
    button {
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      padding: 8px 12px;
      border-radius: 7px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s, border-color 0.15s, opacity 0.15s;
    }
    button:hover:not(:disabled) { border-color: var(--cyan); background: #1D2B44; }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    button.primary { background: var(--amber); color: #0B1120; border-color: var(--amber); }
    button.primary:hover:not(:disabled) { background: #EA850C; }
    button.cryo { border-color: rgba(6,182,212,0.5); color: var(--cyan); }
    .sidebar { display: flex; flex-direction: column; gap: 14px; }
    .panel-head { padding: 12px 14px; border-bottom: 1px solid var(--border); font-size: 12px; font-weight: 700; display: flex; justify-content: space-between; align-items: center; }
    .panel-body { padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
    .miner-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 10px;
      background: #0B1120;
      border: 1px solid var(--border);
      border-radius: 7px;
      font-size: 12px;
    }
    .miner-meta { color: var(--muted); font-size: 11px; margin-top: 2px; font-family: ui-monospace, monospace; }
    .bar-wrap { height: 7px; background: #0B1120; border-radius: 99px; overflow: hidden; border: 1px solid var(--border); }
    .bar-fill { height: 100%; background: var(--cyan); transition: width 0.2s; }
    .log-list { font-family: ui-monospace, monospace; font-size: 11px; color: var(--muted); display: flex; flex-direction: column; gap: 5px; max-height: 150px; overflow-y: auto; }
    .modal-backdrop {
      position: fixed; inset: 0; background: rgba(0,0,0,0.75);
      display: none; align-items: center; justify-content: center; padding: 16px; z-index: 40;
    }
    .modal-backdrop.open { display: flex; }
    .modal {
      background: var(--surface); border: 1px solid #334155; border-radius: 12px;
      width: 100%; max-width: 440px; padding: 18px; display: flex; flex-direction: column; gap: 14px;
    }
    .breaker-track { position: relative; height: 34px; border-radius: 8px; background: #0B1120; border: 1px solid var(--border); overflow: hidden; }
    .breaker-sweet { position: absolute; left: 42%; width: 16%; top: 0; bottom: 0; background: rgba(247,147,26,0.35); border-left: 2px solid var(--amber); border-right: 2px solid var(--amber); }
    .breaker-needle { position: absolute; top: 2px; bottom: 2px; width: 6px; border-radius: 3px; background: var(--cyan); transform: translateX(-50%); }
    .pcb-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: 220px; margin: 0 auto; }
    .pcb-tile { height: 66px; border-radius: 8px; background: #0B1120; border: 1px solid var(--border); font-size: 22px; color: var(--cyan); display: flex; align-items: center; justify-content: center; }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <div class="brand-dot"></div>
      <span>HashDesk: Silicon Empire</span>
      <span style="font-size:11px;color:var(--muted);font-weight:500;">macOS Desktop Edition · 100% Simulatie</span>
    </div>
    <div class="hud-stats">
      <div class="stat"><span class="stat-label">HashCredits</span><span class="stat-val amber" id="statHc">450 HC</span></div>
      <div class="stat"><span class="stat-label">Satoshi Points</span><span class="stat-val emerald" id="statSats">120 Sats</span></div>
      <div class="stat"><span class="stat-label">Hashrate</span><span class="stat-val cyan" id="statHash">0 H/s</span></div>
      <div class="stat"><span class="stat-label">Temperatuur</span><span class="stat-val" id="statTemp">42°C</span></div>
    </div>
  </header>

  <main>
    <section class="stage-card">
      <div class="stage-top">
        <div>
          <strong id="tierTitle">Level 1: Zolderkamer HQ</strong>
          <span style="color:var(--muted);margin-left:8px;" id="tierSlots">Slots: 2 / 4</span>
        </div>
        <div style="display:flex;align-items:center;gap:12px;">
          <span style="color:var(--muted);font-family:monospace;" id="boostBadge"></span>
          <span style="color:var(--cyan);font-family:monospace;" id="blockPct">Block: 65%</span>
        </div>
      </div>

      <canvas id="gameCanvas" width="960" height="460"></canvas>

      <div class="actions-bar">
        <button class="cryo" id="btnCool">Liquid Nitrogen Koeling (-20°C) [Spatie]</button>
        <button class="primary" id="btnHashBreaker">Hash Breaker (2x Block)</button>
        <button id="btnCircuit">Circuit Overclock (+50% 60s)</button>
        <button id="btnUpgradeCool">Upgrade Koeling (120 HC)</button>
        <button id="btnUpgradeTier">Volgend Datacenter (800 HC)</button>
      </div>
    </section>

    <aside class="sidebar">
      <div class="panel">
        <div class="panel-head">
          <span>Hardware Catalogus</span>
          <span style="color:var(--muted);font-size:11px;" id="assetCountLabel">0 assets</span>
        </div>
        <div class="panel-body" id="minerShop"></div>
      </div>

      <div class="panel">
        <div class="panel-head"><span>Block Voortgang</span><span id="tempWarn" class="rose"></span></div>
        <div class="panel-body">
          <div class="bar-wrap"><div class="bar-fill" id="blockBar" style="width:65%"></div></div>
          <div style="font-size:11px;color:var(--muted);">Bereik 100% of win Hash Breaker om een nieuw simulatie-block + bonus Sats te claimen.</div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><span>Datacenter Logboek</span></div>
        <div class="panel-body">
          <div class="log-list" id="eventLog"></div>
        </div>
      </div>
    </aside>
  </main>

  <!-- Hash Breaker Modal -->
  <div class="modal-backdrop" id="breakerModal">
    <div class="modal">
      <strong style="font-size:15px;">Hash Breaker Timing Challenge</strong>
      <p style="font-size:12px;color:var(--muted);">Klik op STOP wanneer de cyan indicator exact in het gouden doelvlak staat voor 2x HashCredits + Golden Satoshi Block!</p>
      <div class="breaker-track">
        <div class="breaker-sweet"></div>
        <div class="breaker-needle" id="breakerNeedle" style="left:10%;"></div>
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button id="btnCloseBreaker">Sluiten</button>
        <button class="primary" id="btnHitBreaker">STOP NU!</button>
      </div>
    </div>
  </div>

  <!-- Circuit Overclock Modal -->
  <div class="modal-backdrop" id="circuitModal">
    <div class="modal">
      <strong style="font-size:15px;">Circuit Overclock (3×3 PCB)</strong>
      <p style="font-size:12px;color:var(--muted);">Draai alle middelste printplaat-pijlen naar horizontaal (═) om de +50% Overclock te activeren.</p>
      <div class="pcb-grid" id="pcbGrid"></div>
      <div style="display:flex;justify-content:flex-end;">
        <button id="btnCloseCircuit">Sluiten</button>
      </div>
    </div>
  </div>

  <script>
    const GAME_CONFIG = ${embeddedConfig};
    const ASSET_MANIFEST = ${embeddedManifest};

    const TIERS = [
      { level: 1, name: 'Level 1: Zolderkamer HQ', maxSlots: 4, ambientHeat: 0.45, upgradeCost: 800, envSlug: 'env_lvl1_attic_hq' },
      { level: 4, name: 'Level 4: Ondergrondse Bunker', maxSlots: 8, ambientHeat: 0.15, upgradeCost: 2400, envSlug: 'env_lvl2_underground_bunker' },
      { level: 7, name: 'Level 7: Maanbasis Orbital Dome', maxSlots: 12, ambientHeat: 0.0, upgradeCost: 0, envSlug: 'env_lvl3_moonbase_dome' }
    ];

    const STORAGE_KEY = 'hashdesk_macos_save_v1';
    const defaultState = {
      tierIndex: 0,
      hc: 450,
      sats: 120,
      tempC: 42,
      coolingLevel: 1,
      blockProgress: 65,
      overclockSec: 0,
      rigs: ['heater_gen', 'heater_gen']
    };

    let state = { ...defaultState };
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && Array.isArray(saved.rigs)) state = { ...defaultState, ...saved };
    } catch {}

    function persist() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
    }

    const logs = ['HashDesk: Silicon Empire opgestart (100% simulatie, geen on-device crypto mining).'];
    function addLog(msg) {
      logs.unshift(msg);
      if (logs.length > 10) logs.pop();
      document.getElementById('eventLog').innerHTML = logs.map((l) => '<div>• ' + l.replace(/</g, '&lt;') + '</div>').join('');
    }

    // Load bundled generated sprite sheets & static images
    const loadedAnims = {};
    const loadedImages = {};
    for (const anim of ASSET_MANIFEST.animations || []) {
      const img = new Image();
      img.onload = () => { loadedAnims[anim.name] = { img, atlas: anim.atlas }; };
      img.src = anim.localSheetUrl;
    }
    for (const im of ASSET_MANIFEST.images || []) {
      const img = new Image();
      img.onload = () => { loadedImages[im.name] = img; };
      img.src = im.localUrl;
    }

    document.getElementById('assetCountLabel').textContent =
      ((ASSET_MANIFEST.animations || []).length + (ASSET_MANIFEST.images || []).length) + ' assets';

    const minersById = Object.fromEntries((GAME_CONFIG.miners || []).map((m) => [m.id, m]));
    let cryoFlash = 0;
    let droneX = 120;
    let droneVisible = true;
    let frameTick = 0;

    function getTier() { return TIERS[state.tierIndex] || TIERS[0]; }

    function calcStats() {
      let rawHash = 0;
      let rawHeat = getTier().ambientHeat;
      for (const id of state.rigs) {
        const m = minersById[id];
        if (!m) continue;
        rawHash += m.hashrateHS ?? m.baseHashrateHS ?? 0;
        rawHeat += m.heatPerSec ?? 0;
      }
      const cool = (GAME_CONFIG.global?.baseCoolingPowerPerSec || 1.2) + state.coolingLevel * 0.75;
      const throttled = state.tempC >= 90;
      const boost = state.overclockSec > 0 ? 1.5 : 1.0;
      const effHash = rawHash * (throttled ? 0.4 : 1.0) * boost;
      return { effHash, netHeat: rawHeat - cool, throttled };
    }

    function renderShop() {
      const wrap = document.getElementById('minerShop');
      const tier = getTier();
      wrap.innerHTML = '';
      for (const m of GAME_CONFIG.miners || []) {
        const hashVal = m.hashrateHS ?? m.baseHashrateHS ?? 0;
        const costVal = m.costHC ?? m.costHc ?? 100;
        const row = document.createElement('div');
        row.className = 'miner-row';
        const info = document.createElement('div');
        info.innerHTML = '<div style="font-weight:600">' + m.name.replace(/</g, '&lt;') + '</div>' +
          '<div class="miner-meta">' + hashVal + ' H/s · +' + m.heatPerSec + '°C/s</div>';
        const btn = document.createElement('button');
        btn.textContent = costVal + ' HC';
        btn.disabled = state.hc < costVal || state.rigs.length >= tier.maxSlots;
        btn.onclick = () => {
          if (state.hc < costVal || state.rigs.length >= tier.maxSlots) return;
          state.hc -= costVal;
          state.rigs.push(m.id);
          addLog('Geplaatst: ' + m.name + ' op rack-slot #' + state.rigs.length);
          persist();
          syncHud();
        };
        row.appendChild(info);
        row.appendChild(btn);
        wrap.appendChild(row);
      }
    }

    function syncHud() {
      const tier = getTier();
      const { effHash, throttled } = calcStats();
      document.getElementById('statHc').textContent = Math.floor(state.hc).toLocaleString('nl-NL') + ' HC';
      document.getElementById('statSats').textContent = Math.floor(state.sats).toLocaleString('nl-NL') + ' Sats';
      document.getElementById('statHash').textContent = effHash.toFixed(1) + ' H/s';
      const tempEl = document.getElementById('statTemp');
      tempEl.textContent = Math.round(state.tempC) + '°C';
      tempEl.className = 'stat-val ' + (throttled ? 'rose' : state.tempC > 72 ? 'amber' : 'cyan');
      document.getElementById('tierTitle').textContent = tier.name;
      document.getElementById('tierSlots').textContent = 'Slots: ' + state.rigs.length + ' / ' + tier.maxSlots;
      document.getElementById('blockPct').textContent = 'Block: ' + Math.floor(state.blockProgress) + '%';
      document.getElementById('blockBar').style.width = Math.min(100, state.blockProgress) + '%';
      document.getElementById('tempWarn').textContent = throttled ? 'OVERVERHIT (-60%)' : '';
      document.getElementById('boostBadge').textContent = state.overclockSec > 0 ? 'OVERCLOCK +50% (' + Math.ceil(state.overclockSec) + 's)' : '';

      const coolCost = 120 * state.coolingLevel;
      const btnCoolUp = document.getElementById('btnUpgradeCool');
      btnCoolUp.textContent = 'Koeling Lvl ' + (state.coolingLevel + 1) + ' (' + coolCost + ' HC)';
      btnCoolUp.disabled = state.hc < coolCost;

      const btnTier = document.getElementById('btnUpgradeTier');
      if (tier.upgradeCost > 0) {
        btnTier.textContent = 'Volgend Datacenter (' + tier.upgradeCost + ' HC)';
        btnTier.disabled = state.hc < tier.upgradeCost;
      } else {
        btnTier.textContent = 'Max Datacenter (Maanbasis)';
        btnTier.disabled = true;
      }
      renderShop();
    }

    function activeCool() {
      state.tempC = Math.max(24, state.tempC - 20);
      cryoFlash = 14;
      addLog('Liquid Nitrogen Cryo Burst! Temperatuur verlaagd naar ' + Math.round(state.tempC) + '°C.');
      persist();
      syncHud();
    }

    document.getElementById('btnCool').onclick = activeCool;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !document.querySelector('.modal-backdrop.open')) {
        e.preventDefault();
        activeCool();
      }
    });

    document.getElementById('btnUpgradeCool').onclick = () => {
      const cost = 120 * state.coolingLevel;
      if (state.hc < cost) return;
      state.hc -= cost;
      state.coolingLevel += 1;
      addLog('Koelsysteem geüpgraded naar Level ' + state.coolingLevel + '.');
      persist();
      syncHud();
    };

    document.getElementById('btnUpgradeTier').onclick = () => {
      const tier = getTier();
      if (!tier.upgradeCost || state.hc < tier.upgradeCost) return;
      state.hc -= tier.upgradeCost;
      state.tierIndex = Math.min(TIERS.length - 1, state.tierIndex + 1);
      addLog('Ontgrendeld: ' + getTier().name + '!');
      persist();
      syncHud();
    };

    // Hash Breaker Mini-Game
    let breakerPos = 10, breakerDir = 1, breakerTimer = null;
    const breakerModal = document.getElementById('breakerModal');
    document.getElementById('btnHashBreaker').onclick = () => {
      breakerModal.classList.add('open');
      breakerPos = 10; breakerDir = 1;
      clearInterval(breakerTimer);
      breakerTimer = setInterval(() => {
        breakerPos += breakerDir * 3.4;
        if (breakerPos >= 96) { breakerPos = 96; breakerDir = -1; }
        if (breakerPos <= 4) { breakerPos = 4; breakerDir = 1; }
        document.getElementById('breakerNeedle').style.left = breakerPos + '%';
      }, 24);
    };
    document.getElementById('btnCloseBreaker').onclick = () => {
      clearInterval(breakerTimer);
      breakerModal.classList.remove('open');
    };
    document.getElementById('btnHitBreaker').onclick = () => {
      clearInterval(breakerTimer);
      breakerModal.classList.remove('open');
      if (breakerPos >= 42 && breakerPos <= 58) {
        state.hc += 220;
        state.sats += 15;
        state.blockProgress = 0;
        addLog('PERFECTE HASH BREAKER! +220 HC en +15 Golden Block Sats!');
      } else {
        state.hc += 60;
        addLog('Hash Breaker geraakt buiten doelvlak: +60 HC troostprijs.');
      }
      persist();
      syncHud();
    };

    // Circuit Overclock 3x3 PCB Mini-Game
    const circuitModal = document.getElementById('circuitModal');
    let pcbAngles = [0, 90, 0, 90, 90, 90, 0, 90, 0];
    function renderPcb() {
      const grid = document.getElementById('pcbGrid');
      grid.innerHTML = '';
      pcbAngles.forEach((deg, idx) => {
        const b = document.createElement('button');
        b.className = 'pcb-tile';
        b.textContent = (deg % 180 === 0) ? '═' : '║';
        if (idx >= 3 && idx <= 5) b.style.borderColor = (deg % 180 === 0) ? 'var(--emerald)' : 'var(--amber)';
        b.onclick = () => {
          pcbAngles[idx] = (pcbAngles[idx] + 90) % 360;
          renderPcb();
          if (pcbAngles[3] % 180 === 0 && pcbAngles[4] % 180 === 0 && pcbAngles[5] % 180 === 0) {
            state.overclockSec = 60;
            circuitModal.classList.remove('open');
            addLog('Circuit Overclock voltooid! +50% Hashrate voor 60 seconden.');
            persist();
            syncHud();
          }
        };
        grid.appendChild(b);
      });
    }
    document.getElementById('btnCircuit').onclick = () => {
      pcbAngles = [0, 90, 0, 90, 0, 90, 0, 90, 0];
      renderPcb();
      circuitModal.classList.add('open');
    };
    document.getElementById('btnCloseCircuit').onclick = () => circuitModal.classList.remove('open');

    // Canvas click -> collect Sponsor Airdrop Drone
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (canvas.width / rect.width);
      const y = (e.clientY - rect.top) * (canvas.height / rect.height);
      if (droneVisible && Math.hypot(x - droneX, y - 62) < 52) {
        droneVisible = false;
        state.hc += 140;
        state.sats += 8;
        addLog('Sponsor Airdrop Drone opgepikt! +140 HC & +8 Sats.');
        persist();
        syncHud();
        setTimeout(() => { droneVisible = true; droneX = 40; }, 12000);
      }
    });

    // Main simulation tick (2 Hz)
    setInterval(() => {
      const { effHash, netHeat } = calcStats();
      state.tempC = Math.max(24, Math.min(115, state.tempC + netHeat * 0.5));
      state.hc += effHash * 0.14;
      state.blockProgress += Math.max(1.2, effHash * 0.045);
      if (state.blockProgress >= 100) {
        state.blockProgress = 0;
        state.hc += 95;
        state.sats += 4;
        addLog('Simulatie-block voltooid! +95 HC & +4 Sats.');
      }
      if (state.overclockSec > 0) state.overclockSec = Math.max(0, state.overclockSec - 0.5);
      if (cryoFlash > 0) cryoFlash--;
      persist();
      syncHud();
    }, 500);

    // 60 FPS Isometric Datacenter Renderer
    function drawFallbackRig(x, y, minerId, t) {
      ctx.save();
      ctx.translate(x, y);
      const colors = {
        heater_gen: ['#64748B', '#F7931A'],
        dual_gpu: ['#334155', '#06B6D4'],
        quantum_monolith: ['#0F172A', '#38BDF8'],
        cryo_asic: ['#164E63', '#22D3EE']
      }[minerId] || ['#334155', '#F7931A'];
      ctx.fillStyle = colors[0];
      ctx.strokeStyle = colors[1];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -34); ctx.lineTo(36, -16); ctx.lineTo(36, 22); ctx.lineTo(0, 40); ctx.lineTo(-36, 22); ctx.lineTo(-36, -16); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = colors[1];
      ctx.globalAlpha = 0.65 + Math.sin(t * 0.12) * 0.3;
      ctx.beginPath(); ctx.arc(0, -2, 8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    function drawFrame() {
      frameTick++;
      const tier = getTier();
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Background environment image if generated, else sleek dark isometric grid
      const envImg = loadedImages[tier.envSlug];
      if (envImg) {
        ctx.globalAlpha = 0.42;
        ctx.drawImage(envImg, 0, 0, canvas.width, canvas.height);
        ctx.globalAlpha = 1;
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
        grad.addColorStop(0, '#091224');
        grad.addColorStop(1, '#060A13');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      // Isometric floor grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      for (let i = -6; i <= 10; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 95, 130);
        ctx.lineTo(i * 95 + 360, 460);
        ctx.stroke();
      }

      // Render rack slots & rigs
      const cols = 4;
      const startX = 190;
      const startY = 175;
      for (let slot = 0; slot < tier.maxSlots; slot++) {
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const cx = startX + col * 190 + (row % 2 === 1 ? 35 : 0);
        const cy = startY + row * 105;

        // Slot pedestal
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = 'rgba(6, 182, 212, 0.32)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 22);
        ctx.lineTo(cx + 52, cy + 4);
        ctx.lineTo(cx, cy + 30);
        ctx.lineTo(cx - 52, cy + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const rigId = state.rigs[slot];
        if (rigId) {
          const miner = minersById[rigId];
          const slug = miner ? (miner.assetSlug || miner.spriteAssetSlug) : null;
          const anim = slug ? loadedAnims[slug] : null;
          if (anim && anim.img.complete && anim.img.naturalWidth > 0) {
            const fc = Math.max(1, anim.atlas.frameCount || 4);
            const fps = Math.max(2, anim.atlas.fps || 10);
            const fIdx = Math.floor((frameTick / (60 / fps)) % fc);
            const fw = anim.img.naturalWidth / fc;
            const fh = anim.img.naturalHeight;
            ctx.drawImage(anim.img, fIdx * fw, 0, fw, fh, cx - 56, cy - 82, 112, 112);
          } else {
            drawFallbackRig(cx, cy - 18, rigId, frameTick + slot * 9);
          }
        }
      }

      // Sponsor Airdrop Drone
      if (droneVisible) {
        droneX += 1.4;
        if (droneX > canvas.width + 60) droneX = -60;
        const dy = 62 + Math.sin(frameTick * 0.08) * 6;
        const droneAnim = loadedAnims['vfx_sponsor_airdrop_drone'];
        if (droneAnim && droneAnim.img.complete) {
          const fc = Math.max(1, droneAnim.atlas.frameCount || 4);
          const fIdx = Math.floor((frameTick / 6) % fc);
          const fw = droneAnim.img.naturalWidth / fc;
          ctx.drawImage(droneAnim.img, fIdx * fw, 0, fw, droneAnim.img.naturalHeight, droneX - 38, dy - 38, 76, 76);
        } else {
          ctx.fillStyle = '#F7931A';
          ctx.beginPath(); ctx.roundRect(droneX - 24, dy - 12, 48, 24, 6); ctx.fill();
          ctx.fillStyle = '#0B1120'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('AIRDROP', droneX, dy + 4);
        }
      }

      // Cryo flash overlay
      if (cryoFlash > 0) {
        ctx.fillStyle = 'rgba(6, 182, 212, ' + (cryoFlash / 34).toFixed(2) + ')';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      requestAnimationFrame(drawFrame);
    }

    addLog('Klaar! Gebruik Spatie voor actieve koeling en klik op de Airdrop Drone.');
    syncHud();
    requestAnimationFrame(drawFrame);
  </script>
</body>
</html>
`;
}

/**
 * Packages a complete, ready-to-launch macOS `.app` bundle inside a standard `.zip` archive
 * with preserved Unix executable permissions (0o755) on `Contents/MacOS/HashDesk`.
 */
export function buildMacOsAppZip(params: BuildMacOsAppParams): {
  zipBuffer: Buffer;
  filename: string;
  includedAssetsCount: number;
  entriesCount: number;
} {
  const root = MACOS_APP_BUNDLE_DIR;
  const entries: ZipEntryInput[] = [];

  // 1. Core macOS Application Bundle structure
  entries.push({
    name: `${root}/Contents/Info.plist`,
    data: generateInfoPlist(params.appVersion || '1.0.0'),
    mode: 0o644,
  });

  entries.push({
    name: `${root}/Contents/MacOS/HashDesk`,
    data: generateMacOsLauncherScript(),
    mode: 0o755, // CRITICAL: executable permission bit for macOS Finder / LaunchServices
  });

  // 2. Standalone playable game HTML + config + manifest
  entries.push({
    name: `${root}/Contents/Resources/game/index.html`,
    data: generateStandaloneMacOsGameHtml(params.config, params.manifest),
    mode: 0o644,
  });

  entries.push({
    name: `${root}/Contents/Resources/game/game_config.json`,
    data: JSON.stringify(params.config, null, 2),
    mode: 0o644,
  });

  entries.push({
    name: `${root}/Contents/Resources/game/manifest.json`,
    data: JSON.stringify(params.manifest, null, 2),
    mode: 0o644,
  });

  // 3. All generated workspace assets (PNGs, sprite sheets, atlases)
  let includedAssetsCount = 0;
  let appIconBuffer: Buffer | null = null;
  for (const file of params.assetFiles) {
    const cleanSegments = file.relativeAssetPath
      .replace(/\\/g, '/')
      .split('/')
      .filter((s) => s && s !== '.' && s !== '..' && !s.startsWith('.'))
      .map((s, idx, arr) => {
        if (idx === arr.length - 1) {
          const extMatch = s.match(/(\.[a-zA-Z0-9]+)$/);
          const ext = extMatch ? extMatch[1].toLowerCase() : '';
          const base = sanitizeSegment(ext ? s.slice(0, -ext.length) : s, 'asset');
          return `${base}${ext}`;
        }
        return sanitizeSegment(s, 'misc');
      });

    if (cleanSegments.length === 0) continue;
    const safeRel = cleanSegments.join('/');
    entries.push({
      name: `${root}/Contents/Resources/game/assets/${safeRel}`,
      data: file.data,
      mode: 0o644,
    });
    includedAssetsCount++;

    if (safeRel.includes('app_icon_squircle') && safeRel.endsWith('.png')) {
      appIconBuffer = file.data;
    }
  }

  if (appIconBuffer) {
    entries.push({
      name: `${root}/Contents/Resources/AppIcon.png`,
      data: appIconBuffer,
      mode: 0o644,
    });
  }

  // 4. Studio project blueprint + GitHub Actions macOS Flutter Universal workflow
  entries.push({
    name: `${root}/Contents/Resources/studio-project/GAME_BIBLE.md`,
    data: GAME_BIBLE_MARKDOWN,
    mode: 0o644,
  });

  entries.push({
    name: `${root}/Contents/Resources/studio-project/.github/workflows/build-macos-app.yml`,
    data: generateGitHubMacOsWorkflow(),
    mode: 0o644,
  });

  if (params.workspaceTextFiles && params.workspaceTextFiles.length > 0) {
    for (const wf of params.workspaceTextFiles.slice(0, 60)) {
      const safeRel = wf.relativePath
        .replace(/\\/g, '/')
        .split('/')
        .filter((s) => s && s !== '.' && s !== '..' && !s.startsWith('.'))
        .join('/');
      if (!safeRel) continue;
      entries.push({
        name: `${root}/Contents/Resources/studio-project/workspace/${safeRel}`,
        data: wf.content,
        mode: 0o644,
      });
    }
  }

  // 5. README next to the .app inside the ZIP explaining Gatekeeper 1st-launch tip
  entries.push({
    name: 'LEESMIJ_MACOS.txt',
    data: `HashDesk: Silicon Empire — macOS App Bundle
==========================================

1. Pak dit .zip bestand uit (dubbelklik in Finder).
2. Sleep "HashDesk Silicon Empire.app" naar je map Programma's (Applications).
3. Eerste keer openen (macOS Gatekeeper):
   Klik met de RECHTERMUISKNOP op "HashDesk Silicon Empire.app" -> kies "Open" -> klik op "Open".
   (Of in Terminal: xattr -cr "HashDesk Silicon Empire.app")

Het spel draait 100% lokaal als native macOS Cocoa + Menu Bar app op zowel Apple Silicon (M1-M4) als Intel Macs.
Alle door jou gegenereerde sprite sheets en economie-instellingen zitten al ingebakken in het pakket.
`,
    mode: 0o644,
  });

  const zipBuffer = buildZipArchive(entries);
  return {
    zipBuffer,
    filename: MACOS_APP_ZIP_FILENAME,
    includedAssetsCount,
    entriesCount: entries.length,
  };
}
