import React from 'react';
import { Download, Terminal, X } from 'lucide-react';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export macOS Standalone Studio"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="bg-[#0F172A] border border-slate-700 rounded-xl max-w-xl w-full p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              macOS Standalone Zero-Dependency Suite
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Draait lokaal op macOS (Apple Silicon & Intel) op 127.0.0.1:4848 zonder npm install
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="/api/export/standalone/server.mjs?download=1"
            className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-700 bg-[#0B1120] hover:border-[#F7931A]/70 transition-colors"
          >
            <div>
              <div className="text-xs font-mono font-semibold text-white">server.mjs</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Node.js 18+ Zero-Dependency Server</div>
            </div>
            <Download className="w-4 h-4 text-[#F7931A] shrink-0" />
          </a>

          <a
            href="/api/export/standalone/index.html?download=1"
            className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-700 bg-[#0B1120] hover:border-[#06B6D4]/70 transition-colors"
          >
            <div>
              <div className="text-xs font-mono font-semibold text-white">public/index.html</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Volledige Vanilla JS + Canvas SPA</div>
            </div>
            <Download className="w-4 h-4 text-[#06B6D4] shrink-0" />
          </a>
        </div>

        <div className="bg-[#080D1A] border border-slate-800 rounded-lg p-4 space-y-2">
          <div className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 text-[#06B6D4]" />
            <span>Starten op macOS (4 stappen)</span>
          </div>
          <pre className="text-xs font-mono text-slate-300 leading-relaxed overflow-x-auto">{`mkdir -p hashdesk-studio/public
# Plaats server.mjs in hashdesk-studio/ en index.html in hashdesk-studio/public/
export GEMINI_API_KEY="jouw_key_hier"
node server.mjs
# Open http://127.0.0.1:4848 in Safari of Chrome`}</pre>
        </div>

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
