import type { GameConfig } from './gameBible';

export interface ClientAssetSnapshot {
  name: string;
  category: string;
  isAnimated: boolean;
  dataUrl: string;
  frameCount?: number;
  fps?: number;
  cellSize?: number;
}

export interface MacOsDownloadResult {
  filename: string;
  sizeBytes: number;
  assetsCount: number;
  entriesCount: number;
}

export async function downloadMacOsAppBundle(params: {
  config: GameConfig;
  clientAssets: ClientAssetSnapshot[];
}): Promise<MacOsDownloadResult> {
  const res = await fetch('/api/export/macos-app', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      config: params.config,
      clientAssets: params.clientAssets,
    }),
  });

  if (!res.ok) {
    let errMsg = `Download mislukt (HTTP ${res.status}).`;
    try {
      const json = await res.json();
      if (json?.error) errMsg = json.error;
    } catch {
      // Non-JSON error body
    }
    throw new Error(errMsg);
  }

  const blob = await res.blob();
  const assetsCount = Number(res.headers.get('X-HashDesk-Assets-Count') || '0');
  const entriesCount = Number(res.headers.get('X-HashDesk-Entries-Count') || '0');
  const filename = 'HashDesk-Silicon-Empire.app.zip';

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);

  return {
    filename,
    sizeBytes: blob.size,
    assetsCount,
    entriesCount,
  };
}
