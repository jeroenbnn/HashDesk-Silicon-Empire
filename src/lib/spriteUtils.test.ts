import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSpriteAtlas,
  computeCenteredPlacement,
  findAlphaBoundingBox,
} from './spriteUtils';

test('findAlphaBoundingBox locates exact opaque region', () => {
  const w = 10;
  const h = 10;
  const rgba = new Uint8ClampedArray(w * h * 4);
  // Set pixels at (2,3) and (6,7)
  rgba[(3 * w + 2) * 4 + 3] = 255;
  rgba[(7 * w + 6) * 4 + 3] = 200;

  const box = findAlphaBoundingBox(rgba, w, h);
  assert.equal(box.empty, false);
  assert.equal(box.minX, 2);
  assert.equal(box.minY, 3);
  assert.equal(box.maxX, 6);
  assert.equal(box.maxY, 7);
  assert.equal(box.width, 5);
  assert.equal(box.height, 5);
});

test('computeCenteredPlacement centers sprite uniformly inside 256x256 cell', () => {
  const bbox = { minX: 10, minY: 20, maxX: 109, maxY: 69, width: 100, height: 50, empty: false };
  const placement = computeCenteredPlacement(bbox, 256, 256, 0.1);
  assert.ok(placement.dstW > 0 && placement.dstH > 0);
  assert.equal(Math.round(placement.dstW / placement.dstH), 2);
  assert.ok(placement.dstX >= 0 && placement.dstY >= 0);
  const rightMargin = 256 - (placement.dstX + placement.dstW);
  assert.ok(Math.abs(rightMargin - placement.dstX) <= 1);
});

test('buildSpriteAtlas generates valid Flame-compatible atlas metadata', () => {
  const atlas = buildSpriteAtlas({
    name: 'rig_quantum_silicon_monolith',
    category: 'rigs',
    frameWidth: 256,
    frameHeight: 256,
    frameCount: 8,
    fps: 12,
  });
  assert.equal(atlas.sheetFile, 'rig_quantum_silicon_monolith_sheet.png');
  assert.equal(atlas.columns, 8);
  assert.equal(atlas.rows, 1);
  assert.equal(atlas.fps, 12);
  assert.equal(atlas.loop, true);
});
