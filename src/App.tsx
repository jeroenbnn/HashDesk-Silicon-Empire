import { useEffect, useState } from 'react';
import { DEFAULT_GAME_CONFIG, type GameConfig } from './lib/gameBible';
import { AssetStudioTab, type ManifestAssetData } from './components/AssetStudioTab';
import { EconomyTab } from './components/EconomyTab';
import { CodeBuilderTab } from './components/CodeBuilderTab';
import { SandboxBuildTab } from './components/SandboxBuildTab';
import { ExportModal } from './components/ExportModal';

type StudioTab = 'assets' | 'economy' | 'code' | 'sandbox';

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('assets');
  const [config, setConfig] = useState<GameConfig>(DEFAULT_GAME_CONFIG);
  const [manifest, setManifest] = useState<ManifestAssetData | null>(null);
  const [exportOpen, setExportOpen] = useState<boolean>(false);

  useEffect(() => {
    Promise.all([
      fetch('/api/config').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/assets/manifest').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([cfg, man]) => {
        if (cfg && cfg.global) setConfig(cfg);
        if (man) setManifest(man);
      })
      .catch(() => {
        // Fallback to default config in memory
      });
  }, []);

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
              Export macOS Suite
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-5 py-6">
        {activeTab === 'assets' && (
          <AssetStudioTab manifest={manifest} onManifestUpdated={setManifest} />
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
          <SandboxBuildTab config={config} manifest={manifest} />
        )}
      </main>

      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}
