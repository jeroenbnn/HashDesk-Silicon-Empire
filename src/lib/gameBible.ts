export type PlatformKey =
  | 'web'
  | 'macos_dmg'
  | 'macos_store'
  | 'ios'
  | 'ipados'
  | 'android_play'
  | 'android_apk';

export const ALL_PLATFORMS: { key: PlatformKey; label: string; storeSafeDefault: boolean }[] = [
  { key: 'web', label: 'Web Portal', storeSafeDefault: true },
  { key: 'macos_dmg', label: 'macOS (.dmg)', storeSafeDefault: true },
  { key: 'macos_store', label: 'macOS App Store', storeSafeDefault: false },
  { key: 'ios', label: 'iOS (App Store)', storeSafeDefault: false },
  { key: 'ipados', label: 'iPadOS (App Store)', storeSafeDefault: false },
  { key: 'android_play', label: 'Android (Play Store)', storeSafeDefault: false },
  { key: 'android_apk', label: 'Android (Direct APK)', storeSafeDefault: true },
];

export interface MinerConfig {
  id: string;
  name: string;
  tier: 1 | 2 | 3 | 4;
  costHC: number;
  hashrateHS: number;
  heatPerSec: number;
  powerWatts: number;
  unlockLevel: number;
  assetSlug: string;
  description: string;
}

export interface ShortlinkProviderConfig {
  id: string;
  name: string;
  rpmUsd: number;
  rewardSats: number;
  rewardHC: number;
  dailyLimit: number;
  minCompletionSeconds: number;
  enabled: boolean;
  platforms: Record<PlatformKey, boolean>;
}

export interface TreasuryConfig {
  minWithdrawSats: number;
  autoApproveMaxSats: number;
  dailyHotWalletLimitSats: number;
  circuitBreakerPayoutRatioPct: number;
  lightningProvider: 'ZBD' | 'Blink' | 'LNbits';
  feeReservePct: number;
}

export interface GlobalEconomyConfig {
  btcPriceUsd: number;
  dau: number;
  adCpmUsd: number;
  rewardedAdsPerDauPerDay: number;
  sponsorMonthlyUsd: number;
  shortlinkCompletionRatePct: number;
  offlineCapHours: number;
  offlineCapMaxHours: number;
  baseCoolingPowerPerSec: number;
  activeCoolDropC: number;
  activeCoolCooldownSec: number;
  goldenBlockChancePct: number;
  goldenBlockRewardSats: number;
  weeklyLeaderboardPotSats: number;
  minTargetProfitMarginPct: number;
}

export interface GameConfig {
  version: string;
  updatedAt: string;
  global: GlobalEconomyConfig;
  miners: MinerConfig[];
  shortlinks: ShortlinkProviderConfig[];
  treasury: TreasuryConfig;
}

export const STYLE_BIBLE_PROMPT =
  'HashDesk: Silicon Empire Style Bible Lock — 2.5D isometric view at exact 30-degree orthographic angle, Apple-inspired neo-cyberpunk hardware minimalism, machined dark slate aluminum (#0F172A), brushed titanium edges, subtle Bitcoin Amber (#F7931A) telemetry indicators, cool Silicon Cyan (#06B6D4) liquid cooling tubes and LED accents, razor-sharp crisp silhouette, clean studio rim lighting, zero text or watermarks.';

export interface AssetPreset {
  id: string;
  name: string;
  group: 'animated_rigs' | 'animated_vfx' | 'static_core';
  category: string;
  slug: string;
  isAnimated: boolean;
  defaultFrames: number;
  defaultAspectRatio: string;
  defaultFps: number;
  prompt: string;
}

export const ASSET_PRESETS: AssetPreset[] = [
  // Geanimeerde Rigs (4)
  {
    id: 'rig_heater_gen',
    name: 'Lvl 1: Heater-Gen Legacy Rig (Anim)',
    group: 'animated_rigs',
    category: 'rigs',
    slug: 'rig_heater_gen_legacy',
    isAnimated: true,
    defaultFrames: 4,
    defaultAspectRatio: '4:1',
    defaultFps: 10,
    prompt:
      '4-frame horizontal sprite sheet animation loop of a noisy retro beige-and-dark-slate desktop tower server rig ("Heater-Gen Legacy"), spinning copper cooling fan blades, flickering amber load LEDs, subtle heat shimmer vents, consistent scale and isometric 30-degree footing across all 4 frames, transparent background.',
  },
  {
    id: 'rig_dual_gpu',
    name: 'Lvl 2: Open-Frame Dual GPU Rig (Anim)',
    group: 'animated_rigs',
    category: 'rigs',
    slug: 'rig_open_frame_dual_gpu',
    isAnimated: true,
    defaultFrames: 4,
    defaultAspectRatio: '4:1',
    defaultFps: 12,
    prompt:
      '4-frame horizontal sprite sheet animation loop of a sleek anodized aluminum open-frame dual GPU mining rack, synchronized twin fans spinning smoothly, pulsing cyan telemetry LEDs and warm amber power rail glow, identical isometric 30-degree framing in all 4 cells, transparent background.',
  },
  {
    id: 'rig_quantum_monolith',
    name: 'Lvl 3: Quantum Silicon Monolith (Anim)',
    group: 'animated_rigs',
    category: 'rigs',
    slug: 'rig_quantum_silicon_monolith',
    isAnimated: true,
    defaultFrames: 8,
    defaultAspectRatio: '8:1',
    defaultFps: 12,
    prompt:
      '8-frame horizontal sprite sheet animation loop of a precision-milled matte obsidian and brushed silver Apple-Silicon inspired monolithic compute cube ("Quantum Silicon Monolith"), gentle hovering cyan holographic neural core ring pulsing with energy waves, frost-cold micro vents, exact aligned 30-degree isometric geometry per frame, transparent background.',
  },
  {
    id: 'rig_cryo_tank',
    name: 'Lvl 4: Cryo Immersion ASIC Tank (Anim)',
    group: 'animated_rigs',
    category: 'rigs',
    slug: 'rig_cryo_immersion_tank',
    isAnimated: true,
    defaultFrames: 8,
    defaultAspectRatio: '8:1',
    defaultFps: 12,
    prompt:
      '8-frame horizontal sprite sheet animation loop of a futuristic glass and dark titanium liquid-immersion cryo ASIC cooling tank, rising luminous cyan dielectric bubbles, pulsing amber silicon wafer blades submerged inside, steady isometric 30-degree tank base in every frame, transparent background.',
  },

  // Geanimeerde Valuta & VFX (5)
  {
    id: 'vfx_hc_coin',
    name: 'HashCredit Coin Spin (Anim)',
    group: 'animated_vfx',
    category: 'currency',
    slug: 'vfx_hashcredit_coin_spin',
    isAnimated: true,
    defaultFrames: 8,
    defaultAspectRatio: '8:1',
    defaultFps: 14,
    prompt:
      '8-frame horizontal sprite sheet animation loop of a 360-degree rotating metallic silicon-cyan and brushed-titanium hexagonal HashCredit game token with etched microchip circuit pattern, crisp specular shine, centered in each frame, transparent background.',
  },
  {
    id: 'vfx_golden_satoshi',
    name: 'Golden Satoshi Block Hover (Anim)',
    group: 'animated_vfx',
    category: 'currency',
    slug: 'vfx_golden_satoshi_block',
    isAnimated: true,
    defaultFrames: 4,
    defaultAspectRatio: '4:1',
    defaultFps: 8,
    prompt:
      '4-frame horizontal sprite sheet animation loop of a radiant isometric golden cryptographic block (#F7931A) levitating gently up and down with refined amber energy facets and subtle light rays, centered in every frame, transparent background.',
  },
  {
    id: 'vfx_ln2_cryo',
    name: 'Liquid Nitrogen Cryo Burst VFX (Anim)',
    group: 'animated_vfx',
    category: 'vfx',
    slug: 'vfx_ln2_cryo_burst',
    isAnimated: true,
    defaultFrames: 8,
    defaultAspectRatio: '8:1',
    defaultFps: 16,
    prompt:
      '8-frame horizontal sprite sheet animation sequence of a crisp stylized liquid nitrogen frost burst effect expanding outward in icy cyan (#06B6D4) vapor plumes and geometric ice crystals then dissipating cleanly, game VFX, transparent background.',
  },
  {
    id: 'vfx_overheat_smoke',
    name: 'Overheat Smoke & Sparks VFX (Anim)',
    group: 'animated_vfx',
    category: 'vfx',
    slug: 'vfx_overheat_smoke_sparks',
    isAnimated: true,
    defaultFrames: 4,
    defaultAspectRatio: '4:1',
    defaultFps: 12,
    prompt:
      '4-frame horizontal sprite sheet animation loop of stylized dark slate rising thermal smoke wisps mixed with sharp amber-orange electrical sparks (#F7931A) for an overheating server rig, clean game VFX, transparent background.',
  },
  {
    id: 'vfx_sponsor_drone',
    name: 'Sponsor Airdrop Drone (Anim)',
    group: 'animated_vfx',
    category: 'vfx',
    slug: 'vfx_sponsor_airdrop_drone',
    isAnimated: true,
    defaultFrames: 4,
    defaultAspectRatio: '4:1',
    defaultFps: 14,
    prompt:
      '4-frame horizontal sprite sheet animation loop of a sleek minimalist quad-rotor delivery drone in matte slate titanium carrying a glowing amber-and-cyan holo airdrop crate underneath, spinning rotor blur and subtle hover bob, isometric 30-degree angle, transparent background.',
  },

  // Statische Core Assets & Omgevingen (7)
  {
    id: 'static_app_icon',
    name: 'App Icoon (Squircle)',
    group: 'static_core',
    category: 'icons',
    slug: 'app_icon_squircle',
    isAnimated: false,
    defaultFrames: 1,
    defaultAspectRatio: '1:1',
    defaultFps: 1,
    prompt:
      'macOS and iOS squircle app icon design for HashDesk: Silicon Empire, deep obsidian slate (#0F172A) machined background, precision isometric silicon processor core glowing with Bitcoin Amber (#F7931A) circuits and Silicon Cyan (#06B6D4) liquid cooling rim, Apple industrial design quality, zero text.',
  },
  {
    id: 'static_menubar_icon',
    name: 'macOS Menu Bar Template Icoon',
    group: 'static_core',
    category: 'icons',
    slug: 'macos_menubar_template',
    isAnimated: false,
    defaultFrames: 1,
    defaultAspectRatio: '1:1',
    defaultFps: 1,
    prompt:
      'Minimalist monochrome solid black silhouette template icon on pure transparent background for macOS menu bar, crisp geometric isometric microchip cube with single hash bolt emblem, clean vector-like sharp edges, 100% black foreground only.',
  },
  {
    id: 'static_env_attic',
    name: 'Env Lvl 1: Zolderkamer HQ (16:9)',
    group: 'static_core',
    category: 'environments',
    slug: 'env_lvl1_attic_hq',
    isAnimated: false,
    defaultFrames: 1,
    defaultAspectRatio: '16:9',
    defaultFps: 1,
    prompt:
      '2.5D isometric 30-degree diorama environment of Level 1 Attic HQ room for an idle datacenter game, warm exposed wooden rafters blended with sleek dark slate workbench, 4 empty modular server rack floor pads, coiled power cables, skylight window showing twilight city, clean empty wall space for holo billboard, zero characters.',
  },
  {
    id: 'static_env_bunker',
    name: 'Env Lvl 2: Ondergrondse Bunker (16:9)',
    group: 'static_core',
    category: 'environments',
    slug: 'env_lvl2_underground_bunker',
    isAnimated: false,
    defaultFrames: 1,
    defaultAspectRatio: '16:9',
    defaultFps: 1,
    prompt:
      '2.5D isometric 30-degree diorama environment of Level 2 Underground Concrete & Titanium Bunker datacenter, brushed steel reinforced walls with glowing cyan liquid cooling manifolds, 8 clean recessed floor rack bays, subtle amber power busbars, minimalist Apple industrial architectural lighting.',
  },
  {
    id: 'static_env_moonbase',
    name: 'Env Lvl 3: Maanbasis Orbital Dome (16:9)',
    group: 'static_core',
    category: 'environments',
    slug: 'env_lvl3_moonbase_dome',
    isAnimated: false,
    defaultFrames: 1,
    defaultAspectRatio: '16:9',
    defaultFps: 1,
    prompt:
      '2.5D isometric 30-degree diorama environment of Level 3 Orbital Glass-Dome Moonbase datacenter, panoramic curved glass dome looking out onto lunar craters and deep space Earthrise, 12 high-tech cryo-floor rack slots, solar collector conduits in amber gold and cyan cryo pipes, pristine architectural minimalism.',
  },
  {
    id: 'static_holo_billboard',
    name: 'Sponsor Holo-Billboard',
    group: 'static_core',
    category: 'ui',
    slug: 'sponsor_holo_billboard',
    isAnimated: false,
    defaultFrames: 1,
    defaultAspectRatio: '16:9',
    defaultFps: 1,
    prompt:
      'Wall-mounted futuristic anodized aluminum holographic display frame for in-game sponsor banners, ultra-thin dark bezel (#0F172A) with subtle cyan edge-lit glass projection surface and amber mounting brackets, blank clean interior display area ready for dynamic banner overlay, transparent background.',
  },
  {
    id: 'static_pcb_board',
    name: 'Circuit Overclock PCB Board',
    group: 'static_core',
    category: 'minigames',
    slug: 'circuit_overclock_pcb_board',
    isAnimated: false,
    defaultFrames: 1,
    defaultAspectRatio: '1:1',
    defaultFps: 1,
    prompt:
      'Top-down orthographic view of a precision dark slate matte printed circuit board (PCB) for a 3x3 puzzle mini-game, subtle gold copper traces (#F7931A) and cyan micro-capacitors around the outer bezel, clean 3x3 recessed socket grid in the center, minimalist Apple-grade hardware engineering aesthetic.',
  },
];

export const DEFAULT_GAME_CONFIG: GameConfig = {
  version: '1.0.0',
  updatedAt: '2026-01-01T00:00:00.000Z',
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
    {
      id: 'heater_gen',
      name: 'Heater-Gen Legacy Rig',
      tier: 1,
      costHC: 120,
      hashrateHS: 45,
      heatPerSec: 1.4,
      powerWatts: 30,
      unlockLevel: 1,
      assetSlug: 'rig_heater_gen_legacy',
      description: 'Luidruchtige legacy tower die snel warm wordt maar goedkoop start.',
    },
    {
      id: 'dual_gpu',
      name: 'Open-Frame Dual GPU Rig',
      tier: 2,
      costHC: 650,
      hashrateHS: 240,
      heatPerSec: 2.1,
      powerWatts: 75,
      unlockLevel: 4,
      assetSlug: 'rig_open_frame_dual_gpu',
      description: 'Geanodiseerd open frame met dubbele GPU en gebalanceerde luchtkoeling.',
    },
    {
      id: 'quantum_monolith',
      name: 'Quantum Silicon Monolith',
      tier: 3,
      costHC: 2800,
      hashrateHS: 1150,
      heatPerSec: 0.7,
      powerWatts: 55,
      unlockLevel: 5,
      assetSlug: 'rig_quantum_silicon_monolith',
      description: 'Fluisterstille, ijskoude en hyper-efficiënte Apple-Silicon geïnspireerde kubus.',
    },
    {
      id: 'cryo_tank',
      name: 'Cryo Immersion ASIC Tank',
      tier: 4,
      costHC: 11000,
      hashrateHS: 5400,
      heatPerSec: 1.1,
      powerWatts: 180,
      unlockLevel: 7,
      assetSlug: 'rig_cryo_immersion_tank',
      description: 'Volledig ondergedompelde diëlektrische vloeistof-ASIC voor de Maanbasis.',
    },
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
      platforms: {
        web: true,
        macos_dmg: true,
        macos_store: false,
        ios: false,
        ipados: false,
        android_play: false,
        android_apk: true,
      },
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
      platforms: {
        web: true,
        macos_dmg: true,
        macos_store: false,
        ios: false,
        ipados: false,
        android_play: false,
        android_apk: true,
      },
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
      platforms: {
        web: true,
        macos_dmg: true,
        macos_store: false,
        ios: false,
        ipados: false,
        android_play: false,
        android_apk: true,
      },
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

export const GAME_BIBLE_MARKDOWN = `# HashDesk: Silicon Empire — Complete Game Bible

> **Bron van waarheid** voor Game Design, Compliance, Economie, UI/UX, Database Schema en API Contract.
> Automatisch beheerd door *HashDesk: Silicon Empire — Complete Game & Animation Studio*.

---

## A. Productidentiteit & Compliance Regels
- **Titel:** *HashDesk: Silicon Empire* (Genre: Desktop Companion, Idle Tycoon & Circuit-Puzzel).
- **Doelplatforms:** macOS (Universal Binary: Apple Silicon \`arm64\` + Intel \`x86_64\`), iOS (iPhone), iPadOS (iPad), Android en Web Portal.
- **Compliance (Strikt):**
  1. **Géén echte on-device mining** (conform Apple App Store Guidelines 3.1.5(ii) & 2.4.2): 100% simulatie. CPU/GPU van het apparaat wordt nooit gebruikt voor crypto-hashing.
  2. **100% Server-Authoritative:** De client rendert alleen graphics en stuurt gebruikersacties. Alle balansen, block-drops, koel-events, advertentie-rewards, shortlink-callbacks en uitbetalingen worden server-side berekend en gevalideerd.
  3. **Géén Custodial Wallet (EU MiCA & Google Play):** Gebruikers sparen in-game loyalty-punten (\`Satoshis / Sats\`). Bij "Claim / Withdraw" worden deze via een externe Lightning API (ZBD, Blink of LNbits) direct overgemaakt naar het eigen externe Lightning-adres / LNURL van de speler.
  4. **Store-Veilige Shortlinks (Platform Switch):** Vanwege Apple (3.1.5(v)) en Google Play-regels worden externe shortlink-netwerken in officiële App Store / Play Store builds verborgen via een per-provider Platform Switch (\`web\`, \`macos_dmg\`, \`macos_store\`, \`ios\`, \`ipados\`, \`android_play\`, \`android_apk\`). Op het gekoppelde Web Portal en directe \`.dmg\`/\`.apk\` builds staan alle shortlinks wel actief op hetzelfde cloud-account.
  5. **Géén ROI / Pay-to-Earn beloftes in IAP:** Alleen cosmetische skins, QoL-upgrades of ad-free perks; nooit "koop miner voor €X en verdien gegarandeerd €Y terug".

---

## B. Progressie, Datacenter-Levels & Hardware
- **Datacenter Omgevingen (Ontgrendelen via Player Level / HashCredits):**
  1. *Level 1–3: Zolderkamer HQ (Attic)* — max 4 rack-slots, basis-stroomcapaciteit 100W, hogere omgevingstemperatuur (+0.5°C/s). Start met luidruchtige **"Heater-Gen Legacy Rigs"** (humoristische Intel-knipoog die snel oververhitten).
  2. *Level 4–6: Ondergrondse Bunker* — max 8 rack-slots, basis-stroomcapaciteit 500W, vloeistofgekoelde muren. Ontgrendelt **Open-Frame Dual GPU Rigs** en **Quantum Silicon Monoliths** (Apple Silicon M-serie knipoog: ijskoud en hyper-efficiënt).
  3. *Level 7+: Maanbasis (Orbital Glass-Dome)* — max 12 rack-slots, 2000W zonne-energie, geen hitte-straf, ontgrendelt **Cryo Immersion ASIC Tanks**.
- **Upgrades naast Miners:**
  - *Koelunits (Cooling Fans / Liquid Loops):* Verlagen passieve hitte-opbouw per seconde.
  - *Zonnepanelen / Power Grid:* Vergroten het maximale aantal actieve slots en verminderen virtuele stroomkosten.
  - *Offline Idle Cap:* Spelers verdienen offline door tot maximaal **4 uur** (uitbreidbaar tot 8 uur via upgrades), mits hun rigs bij afsluiten onder 90°C stonden.

---

## C. Thermisch Beheer, Actieve Mini-Games & Events
- **Thermisch Systeem (24°C – 100°C):**
  - Elke rig voegt \`heatPerSec\` toe minus \`coolingPower\`.
  - **75°C–89°C:** Waarschuwing + rook/vonken VFX animatie op oververhitte rigs.
  - **90°C–100°C:** *Thermal Throttling* (effectieve Hashrate daalt met 60%).
  - **Actief Koelen:** Klikken/tappen op *"Koel / Stof Wegblazen"* (of vinger-veeg op mobiel / trackpad-actie op Mac) verlaagt temperatuur direct met 20°C (met korte cooldown).
- **Mini-Game 1: *Hash Breaker* (Block Kraken):**
  - Zodra de globale Block-balk 100% bereikt, kan de speler het block bevestigen via een snelle timing/ritme-balk.
  - Raken in de gouden middenzone = 2x HashCredits + verhoogde kans op een **Golden Block** (direct echte \`Sats\`!).
- **Mini-Game 2: *Circuit Overclock* (Puzzel):**
  - Top-down 3x3 (of 4x4) PCB-moederbord puzzel waarbij koelbuizen en stroomkabels binnen 20 seconden aaneengesloten worden gedraaid.
  - Succes = directe temperatuur-reset naar 24°C + 15 minuten **1.5x Hashrate Overclock**.
- **Sponsor Airdrop Drone:**
  - Vliegt periodiek door het datacenter; aanklikken biedt een vrijwillige *Rewarded Video Ad* of *Directe Sponsor-actie* voor directe bonus-Sats + HC.

---

## D. Verdienmechanieken & Anti-Cheat Flows
1. **Rewarded Video Ads:** *"Liquid Nitrogen Overclock"* (2x Hashrate & 2x Golden Block-kans voor 2 uur).
2. **Directe In-Game Sponsor Billboards:** Virtueel holo-scherm op de muur van het datacenter dat banners + doel-URL's toont vanuit het Admin Paneel (essentieel voor desktop/macOS-omzet waar mobiele ad-SDK's beperkt zijn).
3. **Shortlinks (*"Encrypted Data Routing"*):**
   - Stap 1: Client vraagt route aan via \`POST /api/v1/shortlinks/start\`.
   - Stap 2: Backend controleert platform-switch & daglimiet, slaat een eenmalig \`UUID session_token\` + \`userId\` + \`startTimestamp\` + \`ipHash\` op in Redis (TTL 30 min) en geeft ingekorte URL (richting \`GET /api/v1/shortlinks/callback?token=...\`) terug.
   - Stap 3: Gebruiker rondt shortlink af in browser en landt op callback.
   - Stap 4: Backend verifieert: token bestaat & ongebruikt? IP/User-Agent matcht? Verstreken tijd >= \`minCompletionSeconds\` (tegen bypass-extensies)? Zo ja: markeer als \`used\`, schrijf Sats + HC bij en push live via WebSocket \`balance_updated\`.
4. **Wekelijkse Leaderboards:** Topspelers op totale Hashrate/Blocks delen een wekelijkse bonus-Sats pot.

---

## E. UI Schermen & Platformspecifieke Ervaring
- **App Schermen:**
  1. Login / Cloud Sync (Apple, Google, E-mail)
  2. Datacenter Hoofdscherm (Rigs, Temp, Block-balk, Sponsor-muur)
  3. Shop & Upgrades (Miners, Koeling, Solar, Datacenter-level)
  4. Mini-Games Modal (*Hash Breaker* & *Circuit Overclock*)
  5. Encrypted Data Routes (Shortlinks / Web Portal koppeling)
  6. Leaderboard
  7. Lightning Kluis & Claim Geschiedenis
  8. Instellingen
- **macOS (Silicon & Intel Universal):**
  - Live **Menu Bar Ticker** bovenin macOS (\`tray_manager\`) met live H/s en Sats + quick-popover.
  - Zwevend **Picture-in-Picture Mini-Rack Desktop Widget** (\`window_manager\`, always-on-top optioneel).
  - Trackpad Haptic Feedback bij kraken van een block + sneltoetsen.
- **iPhone (iOS) & Android:** Portrait-first bediening met één hand, swipe-gebaar om stof weg te vegen, mobiele Rewarded Video Ads (AdMob/AppLovin abstractielaag), en Home Screen Widgets.
- **iPad (iPadOS):** Responsive Landscape Split-View Command Center (telemetrie/grafieken links, volledige interactieve serverfarm rechts) met touch, muis en Apple Pencil.

---

## F. Database Schema & API Contract (Backend <-> Client <-> Admin)
- **Prisma Tabellen (\`backend/prisma/schema.prisma\`):**
  \`User\`, \`UserDevice\` (fingerprint, OS, pushToken, isEmulator, isVpnFlagged), \`MinerCatalog\`, \`UserRig\`, \`DatacenterState\` (level, temp, hcBalance, satBalance, boostUntil, lastIdleSync), \`ShortlinkProvider\`, \`ShortlinkSession\`, \`AdRewardLog\`, \`SponsorBanner\`, \`PayoutRequest\` (status: \`PENDING_APPROVAL\`, \`AUTO_APPROVED\`, \`PAID\`, \`REJECTED\`), \`LeaderboardSeason\`, \`AuditLog\`, \`RemoteConfig\`.
- **API Endpoints (\`/api/v1\`):**
  - Auth & State: \`POST /auth/login\`, \`GET /game/state\`, \`POST /game/sync-idle\`, \`POST /game/buy-rig\`, \`POST /game/upgrade-datacenter\`, \`POST /game/cool\`, \`POST /game/crack-block\`, \`POST /game/circuit-win\`.
  - Monetization: \`POST /ads/claim\`, \`GET /sponsors/active\`, \`GET /shortlinks/available\`, \`POST /shortlinks/start\`, \`GET /shortlinks/callback\`.
  - Payouts: \`POST /payouts/request\`, \`GET /payouts/history\`.
  - Admin (\`/admin/*\`, 2FA + RBAC): \`GET /admin/kpis\`, \`PUT /admin/config\`, \`CRUD /admin/shortlinks\`, \`CRUD /admin/sponsors\`, \`GET /admin/payouts\`, \`POST /admin/payouts/:id/approve\`, \`GET /admin/fraud/users\`, \`POST /admin/users/:id/ban\`, \`POST /admin/events/broadcast\`.
- **WebSocket Events (Socket.io):** \`balance_updated\`, \`block_ready\`, \`sponsor_updated\`, \`global_event\`.
`;
