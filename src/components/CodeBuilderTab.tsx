import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  Folder,
  FolderPlus,
  Play,
  RefreshCw,
  Save,
  Sparkles,
  Square,
} from 'lucide-react';

import {
  BUILD_PHASES,
  mergeWorkspaceTreeWithCachedFiles,
  type GeneratedCodeFile,
  type WorkspaceTreeNode as FileTreeNode,
} from '../lib/buildPhases';

const CODE_VAULT_STORAGE_KEY = 'hashdesk_code_vault_v1';

interface StudioContextSummary {
  bibleLength: number;
  configMiners: number;
  configShortlinks: number;
  staticAssetsCount: number;
  animatedAssetsCount: number;
  workspaceFilesCount: number;
}

interface StreamCodeResult {
  summary: string;
  writtenFiles: string[];
  files: GeneratedCodeFile[];
  modelUsed: string;
}

function loadCachedCodeFiles(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(CODE_VAULT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCachedCodeFiles(filesMap: Record<string, string>): void {
  try {
    window.localStorage.setItem(CODE_VAULT_STORAGE_KEY, JSON.stringify(filesMap));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

async function runStreamingCodeStep(params: {
  model: string;
  phaseTitle: string;
  prompt: string;
  onProgress?: (chars: number) => void;
  signal?: AbortSignal;
}): Promise<StreamCodeResult> {
  const res = await fetch('/api/gemini/code-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: params.model,
      phaseTitle: params.phaseTitle,
      prompt: params.prompt,
    }),
    signal: params.signal,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    const rawText = await res.text();
    try {
      const parsed = JSON.parse(rawText);
      throw new Error(parsed.error || `Serverfout (HTTP ${res.status})`);
    } catch {
      throw new Error(`Ongeldig server-antwoord (HTTP ${res.status}): ${rawText.slice(0, 140)}`);
    }
  }

  // Handle direct JSON fallback if any proxy stripped SSE content-type
  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    return data as StreamCodeResult;
  }

  if (!res.body) {
    throw new Error('Streaming respons wordt niet ondersteund door deze browser.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: StreamCodeResult | null = null;
  let streamError = '';

  const processBlock = (block: string) => {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const payloadStr = dataLines.join('\n');
    let payload: any;
    try {
      payload = JSON.parse(payloadStr);
    } catch {
      return;
    }

    if (eventName === 'progress' && typeof payload.chars === 'number') {
      params.onProgress?.(payload.chars);
    } else if (eventName === 'result') {
      finalResult = payload as StreamCodeResult;
    } else if (eventName === 'error') {
      streamError = payload.error || 'Code genereren mislukt.';
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex: number;
    while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);
      processBlock(block);
    }
  }

  if (buffer.trim()) {
    processBlock(buffer);
  }

  if (streamError) {
    throw new Error(streamError);
  }
  if (!finalResult) {
    throw new Error('Stream afgesloten zonder eindresultaat (mogelijk Vercel time-out). Probeer opnieuw.');
  }
  return finalResult;
}

export const CodeBuilderTab: React.FC = () => {
  const [serverTree, setServerTree] = useState<FileTreeNode[]>([]);
  const [cachedFiles, setCachedFiles] = useState<Record<string, string>>(() =>
    loadCachedCodeFiles()
  );
  const [contextInfo, setContextInfo] = useState<StudioContextSummary | null>(null);
  const [selectedPhaseId, setSelectedPhaseId] = useState<string>('phase1');
  const [model, setModel] = useState<string>('gemini-helium');
  const [prompt, setPrompt] = useState<string>(BUILD_PHASES[0].prompt);

  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({
    shared: true,
    'game-client': true,
    backend: true,
    'admin-web': true,
  });
  const [activeFilePath, setActiveFilePath] = useState<string>('shared/GAME_BIBLE.md');
  const [editorContent, setEditorContent] = useState<string>('');
  const [editorDirty, setEditorDirty] = useState<boolean>(false);

  const [busyMessage, setBusyMessage] = useState<string>('');
  const [resultMessage, setResultMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  // 1-Click All 5 Build Phases Sequential Runner state
  const [allPhasesRunning, setAllPhasesRunning] = useState<boolean>(false);
  const [phaseCompletedCount, setPhaseCompletedCount] = useState<number>(0);
  const [phaseStatusMap, setPhaseStatusMap] = useState<
    Record<string, 'pending' | 'running' | 'done' | 'error'>
  >({});
  const allPhasesCancelRef = useRef<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const tree = mergeWorkspaceTreeWithCachedFiles(serverTree, cachedFiles);

  function cacheGeneratedFiles(files: GeneratedCodeFile[]) {
    if (!files || files.length === 0) return;
    setCachedFiles((prev) => {
      const next = { ...prev };
      for (const f of files) {
        if (f.path && typeof f.content === 'string') {
          next[f.path] = f.content;
        }
      }
      saveCachedCodeFiles(next);
      return next;
    });
  }

  async function refreshWorkspace() {
    try {
      const [treeRes, ctxRes] = await Promise.all([
        fetch('/api/workspace/tree'),
        fetch('/api/studio/context'),
      ]);
      if (treeRes.ok) {
        const d = await treeRes.json();
        setServerTree(d.tree || []);
      }
      if (ctxRes.ok) {
        setContextInfo(await ctxRes.json());
      }
    } catch {
      // Ignore transient refresh error
    }
  }

  async function openFile(relPath: string, fallbackContent?: string) {
    setErrorMessage('');
    if (typeof fallbackContent === 'string') {
      setActiveFilePath(relPath);
      setEditorContent(fallbackContent);
      setEditorDirty(false);
      return;
    }
    try {
      const res = await fetch(`/api/workspace/file?path=${encodeURIComponent(relPath)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Kon bestand niet openen.');
      setActiveFilePath(relPath);
      setEditorContent(data.content);
      setEditorDirty(false);
    } catch (err: any) {
      // Fallback to browser-cached code file if Vercel routed to a cold container
      if (typeof cachedFiles[relPath] === 'string') {
        setActiveFilePath(relPath);
        setEditorContent(cachedFiles[relPath]);
        setEditorDirty(false);
        return;
      }
      setErrorMessage(err?.message || 'Fout bij openen bestand.');
    }
  }

  useEffect(() => {
    refreshWorkspace();
    openFile('shared/GAME_BIBLE.md');
  }, []);

  async function handleScaffold() {
    setErrorMessage('');
    setResultMessage('');
    setBusyMessage('Basisproject structuur aanmaken in ./workspace/...');
    try {
      const res = await fetch('/api/workspace/scaffold', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Scaffold mislukt.');
      setServerTree(data.tree || []);
      await refreshWorkspace();
      setResultMessage(
        `Init Basisproject voltooid (${(data.written || []).length} bestanden): ${(data.written || []).join(', ')}`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Scaffold mislukt.');
    } finally {
      setBusyMessage('');
    }
  }

  /**
   * Executes one phase using its atomic Vercel-safe sub-steps via SSE streaming.
   */
  async function executePhaseSubSteps(params: {
    phaseTitle: string;
    subSteps: Array<{ label: string; prompt: string }>;
    prefixLabel?: string;
  }): Promise<{ writtenFiles: string[]; files: GeneratedCodeFile[]; lastSummary: string }> {
    const allWritten: string[] = [];
    const allFiles: GeneratedCodeFile[] = [];
    let lastSummary = '';

    for (let i = 0; i < params.subSteps.length; i++) {
      if (allPhasesCancelRef.current) break;
      const step = params.subSteps[i];
      const stepPrefix = params.prefixLabel
        ? `${params.prefixLabel} · Deel ${i + 1}/${params.subSteps.length} (${step.label})`
        : `${params.phaseTitle} · Deel ${i + 1}/${params.subSteps.length} (${step.label})`;

      setBusyMessage(`${stepPrefix}: stream starten via ${model}...`);

      let stepOk = false;
      let lastStepErr = '';

      for (let attempt = 1; attempt <= 2 && !stepOk && !allPhasesCancelRef.current; attempt++) {
        const controller = new AbortController();
        abortControllerRef.current = controller;
        try {
          const res = await runStreamingCodeStep({
            model,
            phaseTitle: `${params.phaseTitle} — ${step.label}`,
            prompt: step.prompt,
            signal: controller.signal,
            onProgress: (chars) => {
              const kb = (chars / 1024).toFixed(1);
              setBusyMessage(`${stepPrefix}: streaming (${kb} KB ontvangen)...`);
            },
          });

          if (Array.isArray(res.files) && res.files.length > 0) {
            cacheGeneratedFiles(res.files);
            allFiles.push(...res.files);
          }
          if (Array.isArray(res.writtenFiles)) {
            allWritten.push(...res.writtenFiles);
          }
          lastSummary = res.summary || lastSummary;

          // Open first generated file immediately in editor so user sees progress live
          if (res.files?.[0]) {
            void openFile(res.files[0].path, res.files[0].content);
          }
          stepOk = true;
        } catch (err: any) {
          if (controller.signal.aborted || allPhasesCancelRef.current) {
            break;
          }
          lastStepErr = err?.message || 'Onbekende fout';
          const isQuotaOrAuthError =
            /\b(401|403|429)\b|spending cap|quota|RESOURCE_EXHAUSTED|PERMISSION_DENIED|API_KEY_INVALID/i.test(
              lastStepErr
            );
          if (isQuotaOrAuthError) {
            break;
          }
          if (attempt < 2) {
            setBusyMessage(`${stepPrefix}: opnieuw proberen (poging 2/2)...`);
            await new Promise((r) => setTimeout(r, 1200));
          }
        } finally {
          abortControllerRef.current = null;
        }
      }

      if (!stepOk && !allPhasesCancelRef.current) {
        throw new Error(`${step.label}: ${lastStepErr}`);
      }
    }

    await refreshWorkspace();
    return { writtenFiles: allWritten, files: allFiles, lastSummary };
  }

  async function handleGenerateCode() {
    if (!prompt.trim()) {
      setErrorMessage('Vul eerst een opdracht in voor de AI Code Builder.');
      return;
    }
    const phase = BUILD_PHASES.find((p) => p.id === selectedPhaseId);
    allPhasesCancelRef.current = false;
    setErrorMessage('');
    setResultMessage('');

    try {
      const useBuiltInSubSteps =
        phase && phase.subSteps.length > 0 && prompt.trim() === phase.prompt.trim();

      const stepsToRun = useBuiltInSubSteps
        ? phase.subSteps.map((s) => ({ label: s.label, prompt: s.prompt }))
        : [{ label: phase?.title || 'Vrije Opdracht', prompt }];

      const result = await executePhaseSubSteps({
        phaseTitle: phase?.title || 'Vrije Opdracht',
        subSteps: stepsToRun,
      });

      if (phase && phase.id !== 'custom') {
        setPhaseStatusMap((prev) => ({ ...prev, [phase.id]: 'done' }));
      }
      setResultMessage(
        `${result.lastSummary || phase?.title || 'Code generatie'} (${result.writtenFiles.length} bestanden geschreven naar workspace/)`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Code genereren mislukt.');
    } finally {
      setBusyMessage('');
    }
  }

  async function handleRunAllPhases() {
    if (allPhasesRunning || busyMessage) return;
    const sequentialPhases = BUILD_PHASES.filter((p) => p.id !== 'custom');
    allPhasesCancelRef.current = false;
    setAllPhasesRunning(true);
    setErrorMessage('');
    setResultMessage('');
    setPhaseCompletedCount(0);

    const initStatus: Record<string, 'pending' | 'running' | 'done' | 'error'> = {};
    for (const p of sequentialPhases) initStatus[p.id] = 'pending';
    setPhaseStatusMap(initStatus);

    let totalFilesWritten = 0;
    let completed = 0;
    let failed = 0;

    // Step 0: Ensure base project scaffold exists before Fase 1
    try {
      setBusyMessage('Voorbereiden: Basisproject structuur initialiseren...');
      await fetch('/api/workspace/scaffold', { method: 'POST' });
    } catch {
      // Non-fatal; continue to phases
    }

    for (const phase of sequentialPhases) {
      if (allPhasesCancelRef.current) break;

      setSelectedPhaseId(phase.id);
      setPrompt(phase.prompt);
      setPhaseStatusMap((prev) => ({ ...prev, [phase.id]: 'running' }));

      let ok = false;
      let lastErr = '';

      try {
        const res = await executePhaseSubSteps({
          phaseTitle: phase.title,
          subSteps: phase.subSteps.map((s) => ({ label: s.label, prompt: s.prompt })),
          prefixLabel: `Fase ${completed + 1}/${sequentialPhases.length}`,
        });
        totalFilesWritten += res.writtenFiles.length;
        ok = !allPhasesCancelRef.current;
      } catch (err: any) {
        lastErr = err?.message || 'Onbekende fout';
      }

      if (allPhasesCancelRef.current && !ok) {
        setPhaseStatusMap((prev) => ({ ...prev, [phase.id]: 'pending' }));
        break;
      }

      completed++;
      setPhaseCompletedCount(completed);
      if (ok) {
        setPhaseStatusMap((prev) => ({ ...prev, [phase.id]: 'done' }));
      } else {
        failed++;
        setPhaseStatusMap((prev) => ({ ...prev, [phase.id]: 'error' }));
        setErrorMessage(`Fout bij ${phase.title}: ${lastErr}`);
      }
    }

    setBusyMessage('');
    setAllPhasesRunning(false);
    if (allPhasesCancelRef.current) {
      setResultMessage(
        `Build fases gestopt na ${completed}/${sequentialPhases.length} fases (${totalFilesWritten} bestanden geschreven).`
      );
    } else if (failed === 0) {
      setResultMessage(
        `Alle ${sequentialPhases.length} build fases succesvol voltooid! (${totalFilesWritten} bestanden geschreven naar ./workspace/)`
      );
    } else {
      setResultMessage(
        `Build fases afgerond: ${completed - failed} geslaagd, ${failed} mislukt (${totalFilesWritten} bestanden geschreven).`
      );
    }
  }

  async function handleSaveFile() {
    if (!activeFilePath) return;
    setErrorMessage('');
    try {
      const res = await fetch('/api/workspace/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: activeFilePath, content: editorContent }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Opslaan mislukt.');
      cacheGeneratedFiles([{ path: activeFilePath, content: editorContent }]);
      setEditorDirty(false);
      setResultMessage(`Bestand opgeslagen: workspace/${activeFilePath}`);
      refreshWorkspace();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Bestand opslaan mislukt.');
    }
  }

  function renderTreeNodes(nodes: FileTreeNode[], depth = 0) {
    return nodes.map((node) => {
      if (node.type === 'dir') {
        const expanded = Boolean(expandedDirs[node.path]);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() =>
                setExpandedDirs((prev) => ({ ...prev, [node.path]: !prev[node.path] }))
              }
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full text-left py-1.5 pr-2 text-xs text-slate-300 hover:bg-slate-800/60 rounded flex items-center gap-1.5"
            >
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <Folder className="w-3.5 h-3.5 text-[#F7931A]/80 shrink-0" />
              <span className="truncate font-mono">{node.name}</span>
            </button>
            {expanded && node.children && renderTreeNodes(node.children, depth + 1)}
          </div>
        );
      }

      const isBinary = node.name.endsWith('.png') || node.name.endsWith('.jpg');
      const isSelected = activeFilePath === node.path;
      return (
        <button
          key={node.path}
          type="button"
          disabled={isBinary}
          onClick={() => openFile(node.path)}
          style={{ paddingLeft: `${22 + depth * 12}px` }}
          className={`w-full text-left py-1.5 pr-2 text-xs rounded flex items-center justify-between gap-2 ${
            isSelected
              ? 'bg-[#162033] text-[#67E8F9] font-medium'
              : isBinary
              ? 'text-slate-500 cursor-default'
              : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="truncate font-mono">{node.name}</span>
          </span>
          {typeof node.size === 'number' && (
            <span className="text-[10px] font-mono text-slate-500 shrink-0 tabular-nums">
              {node.size > 1024 ? `${(node.size / 1024).toFixed(1)}K` : `${node.size}B`}
            </span>
          )}
        </button>
      );
    });
  }

  return (
    <div className="space-y-6">
      {/* Top Bar: One-Click Scaffold & Automatic Context Injection Status */}
      <section className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">AI Game & Code Builder</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1 font-mono tabular-nums">
              <span>Automatische Context-Injectie:</span>
              <span className="text-slate-200">
                GAME_BIBLE.md ({contextInfo ? `${(contextInfo.bibleLength / 1024).toFixed(1)} KB` : '...'})
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-200">
                game_config.json ({contextInfo?.configMiners ?? 0} miners)
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#06B6D4]">
                Manifest ({contextInfo?.animatedAssetsCount ?? 0} anims, {contextInfo?.staticAssetsCount ?? 0} images)
              </span>
              <span aria-hidden="true">·</span>
              <span>{contextInfo?.workspaceFilesCount ?? 0} bestanden</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {allPhasesRunning ? (
              <button
                type="button"
                onClick={() => {
                  allPhasesCancelRef.current = true;
                  abortControllerRef.current?.abort();
                }}
                className="px-4 py-2 rounded-md border border-rose-500/60 bg-rose-950/50 hover:bg-rose-950 text-rose-200 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop Fases</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={Boolean(busyMessage)}
                onClick={handleRunAllPhases}
                className="px-4 py-2 rounded-md bg-[#F7931A] hover:bg-[#EA850C] disabled:opacity-50 text-[#0B1120] text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Alle 5 Fases Achter Elkaar Runnen</span>
              </button>
            )}

            <button
              type="button"
              disabled={Boolean(busyMessage) || allPhasesRunning}
              onClick={handleScaffold}
              className="px-4 py-2 rounded-md border border-[#06B6D4]/60 bg-[#06B6D4]/10 hover:bg-[#06B6D4]/20 disabled:opacity-50 text-[#67E8F9] text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Init Basisproject</span>
            </button>
          </div>
        </div>

        {(allPhasesRunning || phaseCompletedCount > 0) && (
          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-300">
                {allPhasesRunning
                  ? `Sequentiële Build Pipeline: Fase ${Math.min(phaseCompletedCount + 1, 5)} / 5 bezig...`
                  : `Pipeline voortgang: ${phaseCompletedCount} / 5 fases verwerkt`}
              </span>
              <span className="text-[#06B6D4]">{Math.round((phaseCompletedCount / 5) * 100)}%</span>
            </div>
            <div className="w-full h-1.5 bg-[#080D1A] rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-[#06B6D4] transition-all duration-300"
                style={{ width: `${Math.round((phaseCompletedCount / 5) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Phase Selector Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800">
          {BUILD_PHASES.map((phase) => {
            const active = selectedPhaseId === phase.id;
            const st = phaseStatusMap[phase.id];
            return (
              <button
                key={phase.id}
                type="button"
                disabled={allPhasesRunning}
                onClick={() => {
                  setSelectedPhaseId(phase.id);
                  if (phase.prompt) setPrompt(phase.prompt);
                }}
                className={`px-3 py-1.5 rounded-md text-xs transition-colors border whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#162033] border-[#F7931A]/70 text-white font-medium'
                    : st === 'done'
                    ? 'bg-emerald-950/30 border-emerald-700/50 text-emerald-300'
                    : st === 'error'
                    ? 'bg-rose-950/30 border-rose-700/50 text-rose-300'
                    : 'bg-[#0B1120] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {st === 'running' && <RefreshCw className="w-3 h-3 text-[#F7931A] animate-spin" />}
                {st === 'done' && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
                <span>{phase.title}</span>
              </button>
            );
          })}
        </div>

        {/* Prompt & Model Selector */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-4 items-start">
          <div>
            <label htmlFor="code-prompt" className="block text-xs text-slate-400 mb-1">
              Bouwopdracht (JSON Structured Output → schrijft bestanden direct naar ./workspace/)
            </label>
            <textarea
              id="code-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Beschrijf welke backend, admin-web of Flutter/Flame modules je wilt genereren..."
              className="w-full bg-[#0B1120] border border-slate-700 rounded-md p-3 text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-[#06B6D4]"
            />
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="code-model" className="block text-xs text-slate-400 mb-1">
                Code-generatie Model
              </label>
              <select
                id="code-model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-2 text-xs text-slate-100"
              >
                <option value="gemini-helium">gemini-helium (Snel · Vercel-safe)</option>
                <option value="gemini-4-neon">gemini-4-neon (Pro Coding)</option>
                <option value="gemini-4-argon">gemini-4-argon</option>
                <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
              </select>
            </div>

            <button
              type="button"
              disabled={Boolean(busyMessage)}
              onClick={handleGenerateCode}
              className="w-full px-4 py-2.5 rounded-md bg-[#F7931A] hover:bg-[#EA850C] disabled:opacity-50 text-[#0B1120] font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Genereer & Schrijf Code</span>
            </button>
          </div>
        </div>

        {busyMessage && (
          <div className="text-xs text-[#67E8F9] bg-[#06B6D4]/10 border border-[#06B6D4]/30 rounded-md px-3 py-2 flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>{busyMessage}</span>
          </div>
        )}
        {errorMessage && (
          <div className="text-xs text-rose-300 bg-rose-950/50 border border-rose-800/60 rounded-md px-3 py-2">
            {errorMessage}
          </div>
        )}
        {resultMessage && !busyMessage && (
          <div className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/60 rounded-md px-3 py-2">
            {resultMessage}
          </div>
        )}
      </section>

      {/* Split Workspace File Explorer & Code Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 items-stretch">
        <aside className="bg-[#0F172A] border border-slate-800 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">Workspace Explorer</span>
            <button
              type="button"
              aria-label="Vernieuw workspace bestanden"
              onClick={refreshWorkspace}
              className="p-1 text-slate-400 hover:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-2 overflow-y-auto max-h-[540px] flex-1 space-y-0.5">
            {tree.length === 0 ? (
              <p className="text-xs text-slate-500 p-2">Geen bestanden gevonden.</p>
            ) : (
              renderTreeNodes(tree)
            )}
          </div>
        </aside>

        <section className="bg-[#0F172A] border border-slate-800 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Code2 className="w-4 h-4 text-[#06B6D4] shrink-0" />
              <span className="text-xs font-mono text-slate-100 truncate">
                workspace/{activeFilePath || '(selecteer een bestand)'}
              </span>
              {editorDirty && (
                <span className="text-xs text-amber-400 font-mono">· niet opgeslagen</span>
              )}
            </div>
            <button
              type="button"
              disabled={!activeFilePath || !editorDirty}
              onClick={handleSaveFile}
              className="px-3 py-1.5 rounded-md border border-emerald-600/60 bg-emerald-600/15 hover:bg-emerald-600/25 disabled:opacity-40 text-emerald-300 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Bestand Opslaan</span>
            </button>
          </div>
          <textarea
            aria-label="Workspace Code Editor"
            value={editorContent}
            onChange={(e) => {
              setEditorContent(e.target.value);
              setEditorDirty(true);
            }}
            spellCheck={false}
            className="w-full h-[520px] bg-[#080D1A] text-slate-200 font-mono text-xs leading-relaxed p-4 focus:outline-none resize-none"
          />
        </section>
      </div>
    </div>
  );
};
