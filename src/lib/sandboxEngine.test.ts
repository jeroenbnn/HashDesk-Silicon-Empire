import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GAME_CONFIG } from './gameBible';
import {
  applyActiveCool,
  checkCircuitSolved,
  createInitialCircuitPuzzle,
  evaluateHashBreakerHit,
  getTierForLevel,
  stepThermalAndHashrate,
  validateShortlinkCallback,
} from './sandboxEngine';

test('thermal throttling reduces effective hashrate by 60% at >= 90C', () => {
  const minersById = Object.fromEntries(DEFAULT_GAME_CONFIG.miners.map((m) => [m.id, m]));
  const tier = getTierForLevel(1);
  const rigs = [{ uid: 'r1', minerId: 'heater_gen', slotIndex: 0 }];

  const coolStep = stepThermalAndHashrate({
    currentTempC: 50,
    rigs,
    minersById,
    tier,
    coolingLevel: 0,
    baseCoolingPower: 1.0,
    overclockMultiplier: 1,
    dtSec: 1,
  });
  assert.equal(coolStep.thermalState, 'nominal');
  assert.equal(coolStep.effectiveHashrateHS, 45);

  const hotStep = stepThermalAndHashrate({
    currentTempC: 94,
    rigs,
    minersById,
    tier,
    coolingLevel: 0,
    baseCoolingPower: 1.0,
    overclockMultiplier: 1,
    dtSec: 1,
  });
  assert.equal(hotStep.thermalState, 'throttled');
  assert.equal(hotStep.effectiveHashrateHS, 18); // 45 * 0.4
});

test('applyActiveCool drops temperature by 20C clamped at 24C', () => {
  assert.equal(applyActiveCool(82, 20), 62);
  assert.equal(applyActiveCool(35, 20), 24);
});

test('Hash Breaker awards 2x HC and Golden Block Sats inside center zone', () => {
  const hit = evaluateHashBreakerHit(50, 100, 25, true);
  assert.equal(hit.zone, 'golden');
  assert.equal(hit.hcReward, 200);
  assert.equal(hit.satsReward, 50);
  assert.equal(hit.isGoldenBlock, true);
});

test('Circuit Overclock 3x3 puzzle starts unsolved and solves when path aligns', () => {
  const tiles = createInitialCircuitPuzzle();
  assert.equal(checkCircuitSolved(tiles).solved, false);

  // Align the 5 path cells: 0->0deg, 1->90deg, 4->90deg, 7->270deg, 8->0deg
  tiles[0].rotation = 0;
  tiles[1].rotation = 90;
  tiles[4].rotation = 90;
  tiles[7].rotation = 270;
  tiles[8].rotation = 0;

  const solved = checkCircuitSolved(tiles);
  assert.equal(solved.solved, true);
  assert.equal(solved.energized[8], true);
});

test('Shortlink Anti-Cheat blocks too-fast completion and App Store platforms', () => {
  const baseTime = 1_700_000_000_000;
  const tooFast = validateShortlinkCallback({
    session: {
      token: 'tok-1',
      providerId: 'route_alpha',
      platform: 'web',
      startedAtMs: baseTime,
      used: false,
    },
    config: DEFAULT_GAME_CONFIG,
    nowMs: baseTime + 5000,
  });
  assert.equal(tooFast.ok, false);

  const valid = validateShortlinkCallback({
    session: {
      token: 'tok-1',
      providerId: 'route_alpha',
      platform: 'web',
      startedAtMs: baseTime,
      used: false,
    },
    config: DEFAULT_GAME_CONFIG,
    nowMs: baseTime + 16000,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.rewardSats, 12);

  const iosBlocked = validateShortlinkCallback({
    session: {
      token: 'tok-2',
      providerId: 'route_alpha',
      platform: 'ios',
      startedAtMs: baseTime,
      used: false,
    },
    config: DEFAULT_GAME_CONFIG,
    nowMs: baseTime + 20000,
  });
  assert.equal(iosBlocked.ok, false);
});
