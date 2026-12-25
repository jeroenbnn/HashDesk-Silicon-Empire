import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_GAME_CONFIG, type GameConfig } from './lib/gameBible';
import {
  loadAllAssetsFromVault,
  mergeManifestWithVault,
  saveAssetToVault,
  type MergedAssetManifest,
  type VaultAssetRecord,
} from './lib/assetVault';
import { AssetStudioTab } from './components/AssetStudioTab';
import { EconomyTab } from './components/EconomyTab';
import { CodeBuilderTab } from './components/CodeBuilderTab';
import { SandboxBuildTab } from './components/SandboxBuildTab';
import { ExportModal } from './components/ExportModal';
import type { ClientAssetSnapshot } from './lib/macosDownload';

type StudioTab = 'assets' | 'economy' | 'code' | 'sandbox';

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('assets');
  const [config, setConfig] = useState<GameConfig>(DEFAULT_GAME_CONFIG);
  const [serverManifest, setServerManifest] = useState<MergedAssetManifest | null>(null);
  const [vaultRecords, setVaultRecords] = useState<VaultAssetRecord[]>([]);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [serverRuntime, setServerRuntime] = useState<'vercel' | 'node'>('node');

  useEffect(() => {
    Promise.all([
      fetch('/api/config').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/assets/manifest').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/studio/context').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      loadAllAssetsFromVault().catch(() => [] as VaultAssetRecord[]),
    ]).then(([cfg, man, ctx, vault]) => {
      if (cfg && cfg.global) setConfig(cfg);
      if (man) setServerManifest(man);
      if (ctx?.runtime === 'vercel' || ctx?.runtime === 'node') {
        setServerRuntime(ctx.runtime);
      }
      if (Array.isArray(vault) && vault.length > 0) {
        setVaultRecords(vault);
      }
    });
  }, []);

  const effectiveManifest = useMemo(
    () => mergeManifestWithVault(serverManifest, vaultRecords),
    [serverManifest, vaultRecords]
  );

  const clientAssetsList = useMemo<ClientAssetSnapshot[]>(
    () =>
      vaultRecords.map((rec) => ({
        name: rec.name,
        category: rec.category,
        isAnimated: rec.isAnimated,
        dataUrl: rec.dataUrl,
        frameCount: rec.frameCount,
        fps: rec.fps,
        cellSize: rec.cellSize,
      })),
    [vaultRecords]
  );

  async function handleSaveConfig(nextConfig: GameConfig) {
    const res = await fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextConfig),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Opslaan mislukt.');
    setConfig(data);
  }

  async function handleAssetCached(asset: ClientAssetSnapshot) {
    const saved = await saveAssetToVault({
      name: asset.name,
      category: asset.category,
      isAnimated: asset.isAnimated,
      dataUrl: asset.dataUrl,
      frameCount: asset.frameCount || 1,
      fps: asset.fps || 10,
      cellSize: asset.cellSize || 256,
    });
    setVaultRecords((prev) => {
      const idx = prev.findIndex((r) => r.key === saved.key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [...prev, saved];
    });
  }

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0B1120]/95 backdrop-blur border-b border-slate-800">
        <div className="max-w-[1440px] mx-auto px-5 h-15 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('assets');
            }}
            className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            HashDesk: Silicon Empire
          </a>

          {/* Zone 2: 4 Single-line Studio Workspace Nav Links */}
          <nav
            aria-label="Studio werkruimtes"
            className="flex items-center gap-6 overflow-x-auto no-scrollbar"
          >
            {[
              { id: 'assets', label: 'Assets & Animatie' },
              { id: 'economy', label: 'Economy' },
              { id: 'code', label: 'Code Builder' },
              { id: 'sandbox', label: 'Sandbox & Build' },
            ].map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(item.id as StudioTab)}
                  className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#F7931A] text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="px-4 py-2 rounded-md bg-[#F7931A] hover:bg-[#EA850C] text-[#0B1120] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Download .app &amp; Vercel
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-5 py-6">
        {activeTab === 'assets' && (
          <AssetStudioTab
            manifest={effectiveManifest}
            onManifestUpdated={setServerManifest}
            onAssetCached={handleAssetCached}
          />
        )}
        {activeTab === 'economy' && (
          <EconomyTab
            config={config}
            onConfigChange={setConfig}
            onSaveConfig={handleSaveConfig}
          />
        )}
        {activeTab === 'code' && <CodeBuilderTab />}
        {activeTab === 'sandbox' && (
          <SandboxBuildTab
            config={config}
            manifest={effectiveManifest}
            onOpenMacOsDownload={() => setExportOpen(true)}
          />
        )}
      </main>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        config={config}
        manifest={effectiveManifest}
        clientAssets={clientAssetsList}
        serverRuntime={serverRuntime}
      />
    </div>
  );
}
