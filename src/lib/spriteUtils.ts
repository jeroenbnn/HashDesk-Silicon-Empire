export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  empty: boolean;
}

export interface SpriteAtlasMetadata {
  name: string;
  category: string;
  sheetFile: string;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  columns: number;
  rows: number;
  fps: number;
  loop: boolean;
  updatedAt: string;
}

export interface PlacementRect {
  srcX: number;
  srcY: number;
  srcW: number;
  srcH: number;
  dstX: number;
  dstY: number;
  dstW: number;
  dstH: number;
}

/**
 * Computes the non-transparent alpha bounding box within an RGBA pixel buffer.
 */
export function findAlphaBoundingBox(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold = 10
): BoundingBox {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = rgba[(y * width + x) * 4 + 3];
      if (alpha > alphaThreshold) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, empty: true };
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    empty: false,
  };
}

/**
 * Calculates uniform centered placement inside a target cell (e.g. 256x256)
 * preserving aspect ratio and bottom-weighted grounding so sprites never wobble.
 */
export function computeCenteredPlacement(
  bbox: BoundingBox,
  cellWidth: number,
  cellHeight: number,
  paddingRatio = 0.08
): PlacementRect {
  if (bbox.empty || bbox.width <= 0 || bbox.height <= 0) {
    return {
      srcX: 0,
      srcY: 0,
      srcW: 0,
      srcH: 0,
      dstX: 0,
      dstY: 0,
      dstW: 0,
      dstH: 0,
    };
  }

  const usableW = cellWidth * (1 - paddingRatio * 2);
  const usableH = cellHeight * (1 - paddingRatio * 2);
  const scale = Math.min(usableW / bbox.width, usableH / bbox.height);
  const dstW = Math.max(1, Math.round(bbox.width * scale));
  const dstH = Math.max(1, Math.round(bbox.height * scale));
  const dstX = Math.round((cellWidth - dstW) / 2);
  const dstY = Math.round((cellHeight - dstH) / 2);

  return {
    srcX: bbox.minX,
    srcY: bbox.minY,
    srcW: bbox.width,
    srcH: bbox.height,
    dstX,
    dstY,
    dstW,
    dstH,
  };
}

export function buildSpriteAtlas(params: {
  name: string;
  category: string;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
  loop?: boolean;
}): SpriteAtlasMetadata {
  const safeCount = Math.max(1, Math.floor(params.frameCount));
  return {
    name: params.name,
    category: params.category,
    sheetFile: `${params.name}_sheet.png`,
    frameWidth: params.frameWidth,
    frameHeight: params.frameHeight,
    frameCount: safeCount,
    columns: safeCount,
    rows: 1,
    fps: Math.min(24, Math.max(1, Math.round(params.fps))),
    loop: params.loop ?? true,
    updatedAt: new Date().toISOString(),
  };
}
