import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GAME_CONFIG } from './gameBible';
import {
  getActiveShortlinksForPlatform,
  satsToUsd,
  simulate30DayEconomy,
  usdToSats,
} from './economy';

test('satsToUsd and usdToSats convert accurately', () => {
  assert.equal(satsToUsd(100_000_000, 95000), 95000);
  assert.equal(usdToSats(95, 95000), 100_000);
});

test('30-day economy simulator returns 30 daily points and healthy baseline margin', () => {
  const result = simulate30DayEconomy(DEFAULT_GAME_CONFIG);
  assert.equal(result.days.length, 30);
  assert.ok(result.totalRevenue30dUsd > 0);
  assert.ok(result.totalPayout30dUsd > 0);
  assert.equal(result.warnings.length, 0);
  assert.equal(result.circuitBreakerTriggered, false);
});

test('economy simulator triggers circuit breaker and warning on extreme payouts', () => {
  const stressed = structuredClone(DEFAULT_GAME_CONFIG);
  stressed.global.goldenBlockRewardSats = 800;
  stressed.global.adCpmUsd = 2.0;
  const result = simulate30DayEconomy(stressed);
  assert.equal(result.circuitBreakerTriggered, true);
  assert.ok(result.warnings.length >= 2);
});

test('store compliance warning triggers if shortlinks enabled on iOS App Store', () => {
  const nonCompliant = structuredClone(DEFAULT_GAME_CONFIG);
  nonCompliant.shortlinks[0].platforms.ios = true;
  const result = simulate30DayEconomy(nonCompliant);
  assert.ok(result.warnings.some((w) => w.includes('Store Compliance')));
});

test('platform switch filters shortlinks strictly for App Store vs Web Portal', () => {
  const webLinks = getActiveShortlinksForPlatform(DEFAULT_GAME_CONFIG, 'web');
  const iosLinks = getActiveShortlinksForPlatform(DEFAULT_GAME_CONFIG, 'ios');
  const macDmgLinks = getActiveShortlinksForPlatform(DEFAULT_GAME_CONFIG, 'macos_dmg');
  assert.equal(webLinks.length, 3);
  assert.equal(macDmgLinks.length, 3);
  assert.equal(iosLinks.length, 0);
});
