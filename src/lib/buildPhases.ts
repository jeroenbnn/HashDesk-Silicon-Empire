/**
 * Pure definitions & helpers for Vercel-safe, chunked AI Code Builder phases,
 * robust JSON output parsing, and client-side workspace tree merging.
 */

export interface BuildSubStep {
  id: string;
  label: string;
  targetFiles: string[];
  prompt: string;
}

export interface BuildPhaseDefinition {
  id: string;
  title: string;
  prompt: string;
  subSteps: BuildSubStep[];
}

export interface WorkspaceTreeNode {
  name: string;
  path: string;
  type: 'file' | 'dir';
  size?: number;
  children?: WorkspaceTreeNode[];
}

export interface GeneratedCodeFile {
  path: string;
  content: string;
}

export const BUILD_PHASES: BuildPhaseDefinition[] = [
  {
    id: 'phase1',
    title: 'Fase 1: Prisma Schema & NestJS Core',
    prompt:
      'Genereer het volledige Prisma schema (backend/prisma/schema.prisma) met alle tabellen uit Sectie F van de Game Bible plus de NestJS Auth, GameState, Thermal Cooling, Block Cracking en Offline Idle Sync modules (backend/src/...). 100% server-authoritative.',
    subSteps: [
      {
        id: 'phase1_prisma',
        label: 'Prisma Schema (13 tabellen)',
        targetFiles: ['backend/prisma/schema.prisma'],
        prompt:
          'Genereer uitsluitend het complete, geldige Prisma schema in backend/prisma/schema.prisma met alle 13 modellen uit Sectie F van de Game Bible (User, UserDevice, MinerCatalog, UserRig, DatacenterState, ShortlinkProvider, ShortlinkSession, AdRewardLog, SponsorBanner, PayoutRequest, LeaderboardSeason, AuditLog, RemoteConfig) inclusief relaties, enums en indexen.',
      },
      {
        id: 'phase1_core',
        label: 'NestJS Auth & GameState Core',
        targetFiles: [
          'backend/src/auth/auth.service.ts',
          'backend/src/game/game-state.service.ts',
        ],
        prompt:
          'Genereer 2 compacte, productierijpe NestJS services: (1) backend/src/auth/auth.service.ts (JWT + device binding + platform tracking) en (2) backend/src/game/game-state.service.ts (100% server-authoritative balans, datacenter tiers Attic/Bunker/Moonbase, rig-aankopen en offline idle sync tot 8u/24u cap).',
      },
      {
        id: 'phase1_thermal',
        label: 'Thermal Cooling & Block Cracking',
        targetFiles: [
          'backend/src/game/thermal-cooling.service.ts',
          'backend/src/game/block-cracking.service.ts',
        ],
        prompt:
          'Genereer 2 compacte, productierijpe NestJS services: (1) backend/src/game/thermal-cooling.service.ts (thermale simulatie, 90C throttling -60%, active cooling -20C, LN2 boost) en (2) backend/src/game/block-cracking.service.ts (server-side Hash Breaker & Circuit Overclock validatie, HashCredits + Golden Satoshi drops).',
      },
    ],
  },
  {
    id: 'phase2',
    title: 'Fase 2: Shortlink Anti-Cheat + Lightning Payout Service',
    prompt:
      'Bouw de volledige NestJS Shortlink Anti-Cheat Service (Redis UUID session_token TTL 30m, IP/UA validatie, minCompletionSeconds anti-bypass, Platform Switch filtering, WebSocket balance_updated push) en de Non-Custodial Lightning Payout Service (ZBD / Blink / LNbits adapter) in backend/src/monetization/ en backend/src/payouts/.',
    subSteps: [
      {
        id: 'phase2_shortlinks',
        label: 'Shortlink Anti-Cheat & Platform Switch',
        targetFiles: [
          'backend/src/monetization/shortlink-anticheat.service.ts',
          'backend/src/monetization/monetization.controller.ts',
        ],
        prompt:
          'Genereer 2 compacte, productierijpe NestJS bestanden: (1) backend/src/monetization/shortlink-anticheat.service.ts (Redis UUID session_token 30m TTL, IP/User-Agent hash, minCompletionSeconds anti-bypass, Store-veilige Platform Switch voor ios/ipados/macos_store/android_play vs web/macos_dmg/android_apk) en (2) backend/src/monetization/monetization.controller.ts.',
      },
      {
        id: 'phase2_lightning',
        label: 'Non-Custodial Lightning Payouts',
        targetFiles: [
          'backend/src/payouts/lightning-adapter.service.ts',
          'backend/src/payouts/payout.service.ts',
        ],
        prompt:
          'Genereer 2 compacte, productierijpe NestJS bestanden: (1) backend/src/payouts/lightning-adapter.service.ts (ZBD / Blink / LNbits HTTP adapter voor directe uitbetaling naar eigen Lightning-adres/LNURL, geen custodial wallet) en (2) backend/src/payouts/payout.service.ts (auto-approve drempel, daglimiet, treasury circuit-breaker en AuditLog).',
      },
    ],
  },
  {
    id: 'phase3',
    title: 'Fase 3: Next.js Online Admin Paneel & Publiek Web Portal',
    prompt:
      'Bouw de Next.js applicatie in admin-web/ met het beveiligde Admin Dashboard (2FA + RBAC, KPIs, RemoteConfig editor, Shortlinks CRUD + Platform Switches, Payout Approval Queue) en het Publieke Web Shortlink Portal gekoppeld aan hetzelfde cloud-account.',
    subSteps: [
      {
        id: 'phase3_admin',
        label: 'Next.js Admin Dashboard & Platform Switches',
        targetFiles: [
          'admin-web/app/admin/page.tsx',
          'admin-web/app/admin/shortlinks/page.tsx',
        ],
        prompt:
          'Genereer 2 compacte, productierijpe Next.js App Router React/Tailwind pagina-bestanden: (1) admin-web/app/admin/page.tsx (KPIs, Treasury Circuit Breaker, Payout Approval Queue en RemoteConfig editor) en (2) admin-web/app/admin/shortlinks/page.tsx (Shortlink Providers CRUD met per-platform toggles voor web, macos_dmg, macos_store, ios, ipados, android_play, android_apk).',
      },
      {
        id: 'phase3_portal',
        label: 'Publiek Web Shortlink Portal',
        targetFiles: [
          'admin-web/app/portal/page.tsx',
          'admin-web/lib/api-client.ts',
        ],
        prompt:
          'Genereer 2 compacte, productierijpe Next.js bestanden: (1) admin-web/app/portal/page.tsx (Store-veilig publiek Web Portal voor Encrypted Data Routing gekoppeld aan hetzelfde HashDesk cloud-account met live Sats/HC claim status) en (2) admin-web/lib/api-client.ts (typed API client naar de NestJS backend).',
      },
    ],
  },
  {
    id: 'phase4',
    title: 'Fase 4: Flutter + Flame Game Core & Mini-Games',
    prompt:
      'Bouw de Flutter + Flame game engine in game-client/lib/ met SpriteAnimationComponent loader op basis van assets/manifest.json, het Datacenter hoofdscherm (Attic/Bunker/Moonbase), Thermisch systeem met Smoke/LN2 VFX, Hash Breaker en Circuit Overclock 3x3 puzzel.',
    subSteps: [
      {
        id: 'phase4_flame_core',
        label: 'Flame Asset Manifest Loader & Datacenter',
        targetFiles: [
          'game-client/lib/game/asset_manifest_loader.dart',
          'game-client/lib/game/hashdesk_game.dart',
        ],
        prompt:
          'Genereer 2 compacte, productierijpe Flutter + Flame Dart bestanden: (1) game-client/lib/game/asset_manifest_loader.dart (leest assets/manifest.json en maakt SpriteAnimationData op exacte frameWidth/frameHeight/fps voor alle *_sheet.png bestanden) en (2) game-client/lib/game/hashdesk_game.dart (FlameGame met Attic/Bunker/Moonbase backdrop, geanimeerde rigs, thermal smoke en LN2 cryo burst VFX).',
      },
      {
        id: 'phase4_minigames',
        label: 'Hash Breaker & Circuit Overclock 3x3',
        targetFiles: [
          'game-client/lib/minigames/hash_breaker_widget.dart',
          'game-client/lib/minigames/circuit_overclock_widget.dart',
        ],
        prompt:
          'Genereer 2 compacte, productierijpe Flutter widgets: (1) game-client/lib/minigames/hash_breaker_widget.dart (timing bar mini-game met Golden Zone 2x HashCredits & Sats drop, server-validated) en (2) game-client/lib/minigames/circuit_overclock_widget.dart (3x3 PCB tile-rotation puzzel met 15m 2x Overclock reward).',
      },
    ],
  },
  {
    id: 'phase5',
    title: 'Fase 5: macOS Menu Bar, Mini-Rack Widget, iPad Split-View & Mobile Ads',
    prompt:
      'Bouw de platformspecifieke lagen in game-client/lib/platform/: macOS Universal Binary Menu Bar Ticker + Mini-Rack Widget, iPadOS Landscape Split-View Command Center en iOS/Android Rewarded Video Ad abstractielaag met Store-veilige Platform Switch.',
    subSteps: [
      {
        id: 'phase5_macos',
        label: 'macOS Menu Bar & Mini-Rack Widget',
        targetFiles: [
          'game-client/lib/platform/macos_menubar_controller.dart',
          'game-client/lib/platform/mini_rack_pip_window.dart',
        ],
        prompt:
          'Genereer 2 compacte, productierijpe Flutter macOS bestanden: (1) game-client/lib/platform/macos_menubar_controller.dart (tray_manager Menu Bar ticker met hashrate, temp, Sats en directe Active Cool actie) en (2) game-client/lib/platform/mini_rack_pip_window.dart (always-on-top zwevende Mini-Rack Picture-in-Picture desktop widget via window_manager).',
      },
      {
        id: 'phase5_mobile',
        label: 'iPad Split-View & Store-Veilige Mobile Ads',
        targetFiles: [
          'game-client/lib/platform/ipad_split_command_center.dart',
          'game-client/lib/platform/store_safe_monetization.dart',
        ],
        prompt:
          'Genereer 2 compacte, productierijpe Flutter bestanden: (1) game-client/lib/platform/ipad_split_command_center.dart (iPadOS Landscape Split-View met Datacenter links en Upgrades/Telemetry rechts) en (2) game-client/lib/platform/store_safe_monetization.dart (Rewarded Video Ad abstractielaag voor AdMob/AppLovin + strikte Platform Switch die externe shortlinks verbergt in App Store / Play Store builds).',
      },
    ],
  },
  {
    id: 'custom',
    title: 'Vrije Opdracht',
    prompt: '',
    subSteps: [],
  },
];

/**
 * Safely extracts `{ summary, files }` from Gemini JSON output even when wrapped
 * in markdown fences or accompanied by preamble/trailing text.
 */
export function parseCodeBuilderJson(rawText: string): {
  summary: string;
  files: GeneratedCodeFile[];
} {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    throw new Error('Lege respons ontvangen van Gemini Code Builder.');
  }

  const candidates: string[] = [trimmed];

  // Strip ```json ... ``` fences if present
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    candidates.push(fenceMatch[1].trim());
  }

  // Extract outermost JSON object block { ... }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.files)) {
        const files: GeneratedCodeFile[] = [];
        for (const f of parsed.files) {
          if (f && typeof f.path === 'string' && typeof f.content === 'string') {
            const cleanPath = f.path.trim().replace(/^\/+/, '').replace(/^workspace\//, '');
            if (cleanPath && !cleanPath.includes('..') && !cleanPath.includes('\0')) {
              files.push({ path: cleanPath, content: f.content });
            }
          }
        }
        return {
          summary:
            typeof parsed.summary === 'string' && parsed.summary.trim()
              ? parsed.summary.trim()
              : `${files.length} bestanden gegenereerd.`,
          files,
        };
      }
    } catch {
      // Try next candidate
    }
  }

  throw new Error('Ongeldige JSON ontvangen van Gemini Code Builder.');
}

/**
 * Merges browser-cached generated files into the server's workspace tree so files
 * remain visible in the Explorer even across ephemeral Vercel serverless containers.
 */
export function mergeWorkspaceTreeWithCachedFiles(
  serverTree: WorkspaceTreeNode[],
  cachedFiles: Record<string, string>
): WorkspaceTreeNode[] {
  const cloneNode = (node: WorkspaceTreeNode): WorkspaceTreeNode => ({
    ...node,
    children: node.children ? node.children.map(cloneNode) : undefined,
  });

  const rootChildren: WorkspaceTreeNode[] = serverTree.map(cloneNode);

  for (const [relPath, content] of Object.entries(cachedFiles)) {
    const clean = relPath.replace(/^\/+/, '').replace(/^workspace\//, '');
    if (!clean || clean.includes('..')) continue;
    const segments = clean.split('/').filter(Boolean);
    if (segments.length === 0) continue;

    let currentLevel = rootChildren;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const currentPath = segments.slice(0, i + 1).join('/');
      const isLeaf = i === segments.length - 1;

      let existing = currentLevel.find((n) => n.name === seg && n.type === (isLeaf ? 'file' : 'dir'));
      if (!existing) {
        existing = isLeaf
          ? { name: seg, path: currentPath, type: 'file', size: content.length }
          : { name: seg, path: currentPath, type: 'dir', children: [] };
        currentLevel.push(existing);
      } else if (isLeaf) {
        existing.size = content.length;
      }

      if (!isLeaf) {
        if (!existing.children) existing.children = [];
        currentLevel = existing.children;
      }
    }
  }

  const sortNodes = (nodes: WorkspaceTreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.children) sortNodes(n.children);
    }
  };

  sortNodes(rootChildren);
  return rootChildren;
}
