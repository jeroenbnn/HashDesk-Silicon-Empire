import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  FileCode2,
  Package,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react';
import type { GameConfig } from '../lib/gameBible';
import {
  downloadMacOsAppBundle,
  type ClientAssetSnapshot,
  type MacOsDownloadResult,
} from '../lib/macosDownload';
import type { ManifestAssetData } from './AssetStudioTab';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  config: GameConfig;
  manifest: ManifestAssetData | null;
  clientAssets: ClientAssetSnapshot[];
  serverRuntime?: 'vercel' | 'node';
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  config,
  manifest,
  clientAssets,
  serverRuntime = 'node',
}) => {
  const [downloading, setDownloading] = useState(false);
  const [downloadResult, setDownloadResult] = useState<MacOsDownloadResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const totalAssets = Math.max(
    (manifest?.images.length || 0) + (manifest?.animations.length || 0),
    clientAssets.length
  );

  async function handleDownloadApp() {
    setDownloading(true);
    setErrorMsg('');
    try {
      const result = await downloadMacOsAppBundle({ config, clientAssets });
      setDownloadResult(result);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Kon macOS .app bestand niet downloaden.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Download macOS .app & Vercel Deployment"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="bg-[#0F172A] border border-slate-700 rounded-xl max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              macOS .app Download &amp; Vercel Cloud Suite
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Bouw en download direct een werkende <code className="font-mono text-slate-300">HashDesk Silicon Empire.app</code> vanaf Vercel of lokaal.
            </p>
          </div>
          <button
            type="button"
            aria-label="Sluit venster"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. Primary Direct macOS .app Download */}
        <section className="rounded-lg border border-[#F7931A]/40 bg-[#0B1120] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Package className="w-5 h-5 text-[#F7931A] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-white">
                  HashDesk Silicon Empire.app (.zip)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Native macOS Cocoa + Menu Bar bundel (Apple Silicon &amp; Intel) met jouw {config.miners.length} miners, economie en {totalAssets} gegenereerde assets ingebakken.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadApp}
              className="px-4 py-2.5 rounded-md bg-[#F7931A] hover:bg-[#EA850C] disabled:opacity-50 text-[#0B1120] text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {downloading ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{downloading ? 'Bundelen...' : 'Download macOS .app (.zip)'}</span>
            </button>
          </div>

          {downloadResult && (
            <div className="rounded-md border border-emerald-800/60 bg-emerald-950/35 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                <strong>{downloadResult.filename}</strong> gedownload (
                {(downloadResult.sizeBytes / 1024).toFixed(1)} KB · {downloadResult.entriesCount}{' '}
                bestanden · {downloadResult.assetsCount} assets). Pak uit in Finder en klik de eerste keer met <strong>rechtermuisknop → Open</strong>.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-md border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800 pt-2.5">
            Bevat <code className="font-mono text-slate-300">Contents/Info.plist</code>, uitvoerbare{' '}
            <code className="font-mono text-slate-300">Contents/MacOS/HashDesk</code> (chmod +x), alle gegenereerde sprite sheets én de GitHub Actions workflow voor optionele Flutter Universal builds.
          </div>
        </section>

        {/* 2. Vercel Cloud Server Deployment */}
        <section className="rounded-lg border border-slate-800 bg-[#080D1A] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-white flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#06B6D4]" />
              <span>Vercel Serverless Ready (vercel.json + api/index.ts)</span>
            </div>
            <span className="text-[11px] font-mono text-[#06B6D4]">
              Runtime: {serverRuntime === 'vercel' ? 'Vercel Serverless' : 'Node.js Server'}
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Deze volledige Creation Suite is direct deploybaar op Vercel. De API-routes draaien automatisch via{' '}
            <code className="font-mono text-slate-300">/api/index.ts</code> (60s functie-limiet, schrijfbaar{' '}
            <code className="font-mono text-slate-300">/tmp</code> workspace + browser-sync voor directe{' '}
            <code className="font-mono text-slate-300">.app</code> exports).
          </p>
          <pre className="text-[11px] font-mono text-slate-300 bg-[#0B1120] border border-slate-800 rounded p-3 overflow-x-auto leading-relaxed">{`# Deploy naar Vercel (CLI of via GitHub Import op vercel.com)
vercel --prod
# Stel in Vercel Project Settings → Environment Variables in:
GEMINI_API_KEY="jouw_gemini_api_key"`}</pre>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-400">
              Ook een native Flutter Universal Binary (.app) compileren zonder Mac?
            </span>
            <a
              href="/api/export/github-workflow"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#06B6D4] hover:text-cyan-300"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Download GitHub Actions macOS Workflow (.yml)</span>
            </a>
          </div>
        </section>

        {/* 3. Optional Local Standalone macOS Suite */}
        <section className="rounded-lg border border-slate-800 bg-[#0B1120] p-4 space-y-3">
          <div className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 text-slate-400" />
            <span>Optioneel: Lokale Zero-Dependency Studio (127.0.0.1:4848)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <a
              href="/api/export/standalone/server.mjs?download=1"
              className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-md border border-slate-700 bg-[#080D1A] hover:border-[#F7931A]/70 transition-colors"
            >
              <div>
                <div className="text-xs font-mono font-semibold text-white">server.mjs</div>
                <div className="text-[11px] text-slate-400">Node.js 18+ lokale server</div>
              </div>
              <Download className="w-4 h-4 text-[#F7931A] shrink-0" />
            </a>

            <a
              href="/api/export/standalone/index.html?download=1"
              className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-md border border-slate-700 bg-[#080D1A] hover:border-[#06B6D4]/70 transition-colors"
            >
              <div>
                <div className="text-xs font-mono font-semibold text-white">public/index.html</div>
                <div className="text-[11px] text-slate-400">Vanilla JS + Canvas SPA</div>
              </div>
              <Download className="w-4 h-4 text-[#06B6D4] shrink-0" />
            </a>
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white"
          >
            Sluiten
          </button>
        </div>
      </div>
    </div>
  );
};
