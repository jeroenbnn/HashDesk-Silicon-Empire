import type { GameConfig, MinerConfig, PlatformKey } from './gameBible';

export interface DatacenterTier {
  id: 'attic' | 'bunker' | 'moonbase';
  name: string;
  minLevel: number;
  maxSlots: number;
  powerCapacityW: number;
  ambientHeatPerSec: number;
  upgradeCostHC: number;
}

export const DATACENTER_TIERS: DatacenterTier[] = [
  {
    id: 'attic',
    name: 'Zolderkamer HQ (Attic)',
    minLevel: 1,
    maxSlots: 4,
    powerCapacityW: 100,
    ambientHeatPerSec: 0.5,
    upgradeCostHC: 0,
  },
  {
    id: 'bunker',
    name: 'Ondergrondse Bunker',
    minLevel: 4,
    maxSlots: 8,
    powerCapacityW: 500,
    ambientHeatPerSec: 0.15,
    upgradeCostHC: 1800,
  },
  {
    id: 'moonbase',
    name: 'Maanbasis Orbital Dome',
    minLevel: 7,
    maxSlots: 12,
    powerCapacityW: 2000,
    ambientHeatPerSec: 0,
    upgradeCostHC: 7500,
  },
];

export interface PlacedRig {
  uid: string;
  minerId: string;
  slotIndex: number;
}

export interface ThermalStepResult {
  nextTempC: number;
  thermalState: 'nominal' | 'warning' | 'throttled';
  effectiveHashrateHS: number;
  rawHashrateHS: number;
  usedPowerW: number;
}

export function getTierForLevel(level: number): DatacenterTier {
  if (level >= 7) return DATACENTER_TIERS[2];
  if (level >= 4) return DATACENTER_TIERS[1];
  return DATACENTER_TIERS[0];
}

export function stepThermalAndHashrate(params: {
  currentTempC: number;
  rigs: PlacedRig[];
  minersById: Record<string, MinerConfig>;
  tier: DatacenterTier;
  coolingLevel: number;
  baseCoolingPower: number;
  overclockMultiplier: number;
  dtSec: number;
}): ThermalStepResult {
  const { currentTempC, rigs, minersById, tier, coolingLevel, baseCoolingPower, overclockMultiplier, dtSec } = params;

  let rawHashrateHS = 0;
  let rigHeat = 0;
  let usedPowerW = 0;

  for (const r of rigs) {
    const def = minersById[r.minerId];
    if (!def) continue;
    rawHashrateHS += def.hashrateHS;
    rigHeat += def.heatPerSec;
    usedPowerW += def.powerWatts;
  }

  const totalCooling = baseCoolingPower + coolingLevel * 1.1;
  const netHeatRate = (rigs.length > 0 ? tier.ambientHeatPerSec : -1.5) + rigHeat - totalCooling;
  const nextTempC = Math.min(100, Math.max(24, currentTempC + netHeatRate * dtSec));

  let thermalState: 'nominal' | 'warning' | 'throttled' = 'nominal';
  let throttleFactor = 1.0;

  if (nextTempC >= 90) {
    thermalState = 'throttled';
    throttleFactor = 0.4; // 60% hashrate drop
  } else if (nextTempC >= 75) {
    thermalState = 'warning';
  }

  const effectiveHashrateHS = Math.round(rawHashrateHS * overclockMultiplier * throttleFactor);

  return {
    nextTempC: Math.round(nextTempC * 10) / 10,
    thermalState,
    effectiveHashrateHS,
    rawHashrateHS,
    usedPowerW,
  };
}

export function applyActiveCool(currentTempC: number, dropC = 20): number {
  return Math.max(24, Math.round((currentTempC - dropC) * 10) / 10);
}

/**
 * Mini-Game 1: Hash Breaker scoring.
 * Marker oscillates 0..100. Golden center zone is 42..58.
 */
export function evaluateHashBreakerHit(
  markerPos: number,
  baseHC: number,
  goldenBlockRewardSats: number,
  goldenBoostActive: boolean
): {
  zone: 'golden' | 'good' | 'standard';
  hcReward: number;
  satsReward: number;
  isGoldenBlock: boolean;
} {
  if (markerPos >= 42 && markerPos <= 58) {
    const sats = goldenBoostActive ? goldenBlockRewardSats * 2 : goldenBlockRewardSats;
    return {
      zone: 'golden',
      hcReward: baseHC * 2,
      satsReward: sats,
      isGoldenBlock: true,
    };
  }
  if (markerPos >= 28 && markerPos <= 72) {
    return {
      zone: 'good',
      hcReward: Math.round(baseHC * 1.35),
      satsReward: 0,
      isGoldenBlock: false,
    };
  }
  return {
    zone: 'standard',
    hcReward: baseHC,
    satsReward: 0,
    isGoldenBlock: false,
  };
}

/**
 * Mini-Game 2: Circuit Overclock 3x3 PCB Pipe/Trace Puzzle.
 * Each cell has a piece type and rotation (0, 90, 180, 270).
 * Directions bitmask: Top=1, Right=2, Bottom=4, Left=8.
 */
export type CircuitTileKind = 'straight' | 'corner' | 'tee';

export interface CircuitTile {
  kind: CircuitTileKind;
  rotation: 0 | 90 | 180 | 270;
}

const BASE_CONNECTIONS: Record<CircuitTileKind, number[]> = {
  // [top, right, bottom, left]
  straight: [0, 1, 0, 1], // horizontal at 0deg
  corner: [0, 1, 1, 0], // right + bottom at 0deg
  tee: [0, 1, 1, 1], // right + bottom + left at 0deg
};

export function getTileConnections(tile: CircuitTile): [boolean, boolean, boolean, boolean] {
  const base = BASE_CONNECTIONS[tile.kind];
  const steps = (tile.rotation / 90) % 4;
  // Rotating clockwise shifts connections: top->right->bottom->left
  const rotated = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    rotated[(i + steps) % 4] = base[i];
  }
  return [rotated[0] === 1, rotated[1] === 1, rotated[2] === 1, rotated[3] === 1];
}

export function createInitialCircuitPuzzle(): CircuitTile[] {
  // Deterministic solvable 3x3 board from (0,0) Left input to (2,2) Right output.
  // Solved path: (0,0) straight(0) -> (0,1) corner(90: bottom+left) -> (1,1) straight(90: top+bottom) -> (2,1) corner(270: top+right) -> (2,2) straight(0)
  // Scrambled cleanly so 3-4 clicks solve it!
  return [
    { kind: 'straight', rotation: 90 }, // (0,0) needs 0
    { kind: 'corner', rotation: 0 },    // (0,1) needs 90 (bottom+left)
    { kind: 'corner', rotation: 180 },  // (0,2) decoy
    { kind: 'tee', rotation: 90 },      // (1,0) decoy
    { kind: 'straight', rotation: 0 },  // (1,1) needs 90 (top+bottom)
    { kind: 'corner', rotation: 270 },  // (1,2) decoy
    { kind: 'corner', rotation: 0 },    // (2,0) decoy
    { kind: 'corner', rotation: 180 },  // (2,1) needs 270 (top+right)
    { kind: 'straight', rotation: 90 }, // (2,2) needs 0
  ];
}

export function checkCircuitSolved(tiles: CircuitTile[]): { solved: boolean; energized: boolean[] } {
  const energized = new Array(9).fill(false);
  if (tiles.length !== 9) return { solved: false, energized };

  // Power enters (0,0) from the Left edge (index 3)
  const startConn = getTileConnections(tiles[0]);
  if (!startConn[3]) return { solved: false, energized };

  const queue: number[] = [0];
  energized[0] = true;

  while (queue.length > 0) {
    const idx = queue.shift()!;
    const r = Math.floor(idx / 3);
    const c = idx % 3;
    const [top, right, bottom, left] = getTileConnections(tiles[idx]);

    const neighbors: Array<{ nr: number; nc: number; myOpen: boolean; oppositeDir: 0 | 1 | 2 | 3 }> = [
      { nr: r - 1, nc: c, myOpen: top, oppositeDir: 2 },
      { nr: r, nc: c + 1, myOpen: right, oppositeDir: 3 },
      { nr: r + 1, nc: c, myOpen: bottom, oppositeDir: 0 },
      { nr: r, nc: c - 1, myOpen: left, oppositeDir: 1 },
    ];

    for (const n of neighbors) {
      if (!n.myOpen) continue;
      if (n.nr < 0 || n.nr > 2 || n.nc < 0 || n.nc > 2) continue;
      const nIdx = n.nr * 3 + n.nc;
      if (energized[nIdx]) continue;
      const nConn = getTileConnections(tiles[nIdx]);
      if (nConn[n.oppositeDir]) {
        energized[nIdx] = true;
        queue.push(nIdx);
      }
    }
  }

  // Output exits (2,2) through the Right edge (index 1)
  const endConn = getTileConnections(tiles[8]);
  const solved = energized[8] && endConn[1];
  return { solved, energized };
}

/**
 * Shortlink Anti-Cheat session evaluator (simulating Redis TTL + minCompletionSeconds + Platform Switch).
 */
export interface ShortlinkSessionRecord {
  token: string;
  providerId: string;
  platform: PlatformKey;
  startedAtMs: number;
  used: boolean;
}

export function validateShortlinkCallback(params: {
  session: ShortlinkSessionRecord | undefined;
  config: GameConfig;
  nowMs: number;
}): { ok: boolean; reason: string; rewardSats: number; rewardHC: number } {
  const { session, config, nowMs } = params;
  if (!session) {
    return { ok: false, reason: 'Ongeldige of verlopen sessietoken (Redis miss).', rewardSats: 0, rewardHC: 0 };
  }
  if (session.used) {
    return { ok: false, reason: 'Replay-aanval geblokkeerd: sessietoken is al verzilverd.', rewardSats: 0, rewardHC: 0 };
  }
  const provider = config.shortlinks.find((p) => p.id === session.providerId);
  if (!provider || !provider.enabled) {
    return { ok: false, reason: 'Shortlink-provider is uitgeschakeld.', rewardSats: 0, rewardHC: 0 };
  }
  if (!provider.platforms[session.platform]) {
    return {
      ok: false,
      reason: `Geblokkeerd door Platform Switch: niet toegestaan op ${session.platform} (Store Compliance).`,
      rewardSats: 0,
      rewardHC: 0,
    };
  }
  const elapsedSec = (nowMs - session.startedAtMs) / 1000;
  if (elapsedSec < provider.minCompletionSeconds) {
    const remaining = Math.ceil(provider.minCompletionSeconds - elapsedSec);
    return {
      ok: false,
      reason: `Anti-bypass geweigerd: route te snel voltooid (${elapsedSec.toFixed(1)}s < ${provider.minCompletionSeconds}s). Wacht nog ${remaining}s.`,
      rewardSats: 0,
      rewardHC: 0,
    };
  }
  return {
    ok: true,
    reason: 'Geverifieerd door Anti-Cheat engine. Beloning bijgeschreven via WebSocket.',
    rewardSats: provider.rewardSats,
    rewardHC: provider.rewardHC,
  };
}
