import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateDataUrlBytes,
  getEnvironmentSlugForTier,
  makeVaultKey,
  mergeManifestWithVault,
  type MergedAssetManifest,
  type VaultAssetRecord,
} from './assetVault';

test('getEnvironmentSlugForTier maps all 3 datacenter tiers to exact preset slugs', () => {
  assert.equal(getEnvironmentSlugForTier('attic'), 'env_lvl1_attic_hq');
  assert.equal(getEnvironmentSlugForTier('bunker'), 'env_lvl2_underground_bunker');
  assert.equal(getEnvironmentSlugForTier('moonbase'), 'env_lvl3_moonbase_dome');
});

test('mergeManifestWithVault attaches inlineDataUrl to server entries and restores Vercel cold-start assets', () => {
  const serverManifest: MergedAssetManifest = {
    updatedAt: '2026-01-01T00:00:00.000Z',
    images: [],
    animations: [
      {
        name: 'rig_heater_gen_legacy',
        category: 'rigs',
        sheetPath: 'game-client/assets/animations/rigs/rig_heater_gen_legacy_sheet.png',
        sheetUrl: '/workspace-assets/animations/rigs/rig_heater_gen_legacy_sheet.png',
        atlasPath: 'game-client/assets/animations/rigs/rig_heater_gen_legacy_atlas.json',
        atlas: {
          name: 'rig_heater_gen_legacy',
          category: 'rigs',
          sheetFile: 'rig_heater_gen_legacy_sheet.png',
          frameWidth: 256,
          frameHeight: 256,
          frameCount: 4,
          fps: 10,
          loop: true,
        },
      },
    ],
  };

  const vault: VaultAssetRecord[] = [
    {
      key: makeVaultKey(true, 'rigs', 'rig_heater_gen_legacy'),
      name: 'rig_heater_gen_legacy',
      category: 'rigs',
      isAnimated: true,
      dataUrl: 'data:image/png;base64,AAAA',
      frameCount: 4,
      fps: 12,
      cellSize: 256,
      sizeBytes: 3,
      updatedAt: '2026-01-02T00:00:00.000Z',
    },
    {
      key: makeVaultKey(false, 'environments', 'env_lvl1_attic_hq'),
      name: 'env_lvl1_attic_hq',
      category: 'environments',
      isAnimated: false,
      dataUrl: 'data:image/png;base64,BBBBBBBB',
      frameCount: 1,
      fps: 1,
      cellSize: 256,
      sizeBytes: estimateDataUrlBytes('data:image/png;base64,BBBBBBBB'),
      updatedAt: '2026-01-02T00:00:00.000Z',
    },
  ];

  const merged = mergeManifestWithVault(serverManifest, vault);
  assert.equal(merged.animations.length, 1);
  assert.equal(merged.animations[0].inlineDataUrl, 'data:image/png;base64,AAAA');
  assert.equal(merged.animations[0].atlas.fps, 12);
  assert.equal(merged.images.length, 1);
  assert.equal(merged.images[0].name, 'env_lvl1_attic_hq');
  assert.equal(merged.images[0].inlineDataUrl, 'data:image/png;base64,BBBBBBBB');
});
