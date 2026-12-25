export interface VaultAssetRecord {
  key: string;
  name: string;
  category: string;
  isAnimated: boolean;
  dataUrl: string;
  frameCount: number;
  fps: number;
  cellSize: number;
  sizeBytes: number;
  updatedAt: string;
}

export interface MergedManifestImage {
  name: string;
  category: string;
  relativePath: string;
  url: string;
  inlineDataUrl?: string;
  sizeBytes: number;
}

export interface MergedManifestAnimation {
  name: string;
  category: string;
  sheetPath: string;
  sheetUrl: string;
  inlineDataUrl?: string;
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
}

export interface MergedAssetManifest {
  updatedAt: string;
  images: MergedManifestImage[];
  animations: MergedManifestAnimation[];
}

export function getEnvironmentSlugForTier(tierId: string): string {
  switch (tierId) {
    case 'bunker':
      return 'env_lvl2_underground_bunker';
    case 'moonbase':
      return 'env_lvl3_moonbase_dome';
    case 'attic':
    default:
      return 'env_lvl1_attic_hq';
  }
}

export function makeVaultKey(isAnimated: boolean, category: string, name: string): string {
  return `${isAnimated ? 'anim' : 'img'}:${category}/${name}`;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.floor((b64.length * 3) / 4);
}

/**
 * Merges server manifest (workspace/game-client/assets/manifest.json) with browser IndexedDB vault entries.
 * Ensures generated images persist across reloads and Vercel Serverless cold starts, with inlineDataUrl fallback.
 */
export function mergeManifestWithVault(
  serverManifest: MergedAssetManifest | null,
  vaultRecords: VaultAssetRecord[]
): MergedAssetManifest {
  const imageMap = new Map<string, MergedManifestImage>();
  const animMap = new Map<string, MergedManifestAnimation>();

  if (serverManifest) {
    for (const img of serverManifest.images ?? []) {
      imageMap.set(img.name, { ...img });
    }
    for (const anim of serverManifest.animations ?? []) {
      animMap.set(anim.name, { ...anim });
    }
  }

  for (const rec of vaultRecords) {
    if (!rec?.name || !rec?.dataUrl) continue;
    if (rec.isAnimated) {
      const existing = animMap.get(rec.name);
      if (existing) {
        animMap.set(rec.name, {
          ...existing,
          inlineDataUrl: rec.dataUrl,
          atlas: {
            ...existing.atlas,
            frameCount: rec.frameCount || existing.atlas.frameCount,
            fps: rec.fps || existing.atlas.fps,
            frameWidth: rec.cellSize || existing.atlas.frameWidth,
            frameHeight: rec.cellSize || existing.atlas.frameHeight,
          },
        });
      } else {
        animMap.set(rec.name, {
          name: rec.name,
          category: rec.category,
          sheetPath: `game-client/assets/animations/${rec.category}/${rec.name}_sheet.png`,
          sheetUrl: `/workspace-assets/animations/${rec.category}/${rec.name}_sheet.png`,
          inlineDataUrl: rec.dataUrl,
          atlasPath: `game-client/assets/animations/${rec.category}/${rec.name}_atlas.json`,
          atlas: {
            name: rec.name,
            category: rec.category,
            sheetFile: `${rec.name}_sheet.png`,
            frameWidth: rec.cellSize || 256,
            frameHeight: rec.cellSize || 256,
            frameCount: rec.frameCount || 4,
            fps: rec.fps || 10,
            loop: true,
          },
        });
      }
    } else {
      const existing = imageMap.get(rec.name);
      if (existing) {
        imageMap.set(rec.name, {
          ...existing,
          inlineDataUrl: rec.dataUrl,
          sizeBytes: rec.sizeBytes || existing.sizeBytes,
        });
      } else {
        imageMap.set(rec.name, {
          name: rec.name,
          category: rec.category,
          relativePath: `game-client/assets/images/${rec.category}/${rec.name}.png`,
          url: `/workspace-assets/images/${rec.category}/${rec.name}.png`,
          inlineDataUrl: rec.dataUrl,
          sizeBytes: rec.sizeBytes || estimateDataUrlBytes(rec.dataUrl),
        });
      }
    }
  }

  return {
    updatedAt: new Date().toISOString(),
    images: Array.from(imageMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    animations: Array.from(animMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

// --- Browser IndexedDB Persistence (gracefully no-ops outside browser) ---

const DB_NAME = 'hashdesk_asset_vault_v1';
const STORE_NAME = 'assets';
const DB_VERSION = 1;

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadAllAssetsFromVault(): Promise<VaultAssetRecord[]> {
  const db = await openVaultDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as VaultAssetRecord[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveAssetToVault(
  input: Omit<VaultAssetRecord, 'key' | 'sizeBytes' | 'updatedAt'>
): Promise<VaultAssetRecord> {
  const record: VaultAssetRecord = {
    ...input,
    key: makeVaultKey(input.isAnimated, input.category, input.name),
    sizeBytes: estimateDataUrlBytes(input.dataUrl),
    updatedAt: new Date().toISOString(),
  };

  const db = await openVaultDb();
  if (!db) return record;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => resolve(record);
    } catch {
      resolve(record);
    }
  });
}
