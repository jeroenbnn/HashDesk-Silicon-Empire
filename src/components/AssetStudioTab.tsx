import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  RefreshCw,
  Save,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  ASSET_PRESETS,
  STYLE_BIBLE_PROMPT,
  type AssetPreset,
} from '../lib/gameBible';
import {
  buildSpriteAtlas,
  computeCenteredPlacement,
  findAlphaBoundingBox,
} from '../lib/spriteUtils';
import { createProceduralSpriteSheetDataUrl } from '../lib/proceduralSprites';
import type { MergedAssetManifest } from '../lib/assetVault';

export type ManifestAssetData = MergedAssetManifest;

interface AssetStudioTabProps {
  manifest: ManifestAssetData | null;
  onManifestUpdated: (manifest: ManifestAssetData) => void;
  onAssetCached?: (asset: {
    name: string;
    category: string;
    isAnimated: boolean;
    dataUrl: string;
    frameCount?: number;
    fps?: number;
    cellSize?: number;
  }) => void;
}

type WorkflowMode = 'strip' | 'frame_by_frame' | 'static';
type BackdropMode = 'alpha' | 'dark' | 'light';
type BatchPresetStatus = 'pending' | 'running' | 'done' | 'skipped' | 'error';

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 140);
    throw new Error(
      `Server gaf geen geldige JSON terug (HTTP ${res.status}): ${snippet || 'lege respons'}`
    );
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Kon gegenereerde PNG niet laden in het canvas.'));
    img.src = src;
  });
}

function autoAlignSpriteSheet(
  srcImg: HTMLImageElement,
  frameCount: number,
  cellSize: number
): string {
  const safeCount = Math.max(1, frameCount);
  const sliceW = Math.max(1, Math.floor(srcImg.width / safeCount));
  const sliceH = Math.max(1, srcImg.height);

  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = sliceW;
  tmpCanvas.height = sliceH;
  const tmpCtx = tmpCanvas.getContext('2d', { willReadFrequently: true })!;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = cellSize * safeCount;
  outCanvas.height = cellSize;
  const outCtx = outCanvas.getContext('2d')!;

  for (let i = 0; i < safeCount; i++) {
    tmpCtx.clearRect(0, 0, sliceW, sliceH);
    tmpCtx.drawImage(srcImg, i * sliceW, 0, sliceW, sliceH, 0, 0, sliceW, sliceH);
    const imageData = tmpCtx.getImageData(0, 0, sliceW, sliceH);
    const bbox = findAlphaBoundingBox(imageData.data, sliceW, sliceH, 10);

    if (!bbox.empty) {
      const placement = computeCenteredPlacement(bbox, cellSize, cellSize, 0.08);
      outCtx.drawImage(
        tmpCanvas,
        placement.srcX,
        placement.srcY,
        placement.srcW,
        placement.srcH,
        i * cellSize + placement.dstX,
        placement.dstY,
        placement.dstW,
        placement.dstH
      );
    } else {
      outCtx.drawImage(tmpCanvas, 0, 0, sliceW, sliceH, i * cellSize, 0, cellSize, cellSize);
    }
  }

  return outCanvas.toDataURL('image/png');
}

export const AssetStudioTab: React.FC<AssetStudioTabProps> = ({
  manifest,
  onManifestUpdated,
  onAssetCached,
}) => {
  const [selectedPreset, setSelectedPreset] = useState<AssetPreset>(ASSET_PRESETS[2]);
  const [workflow, setWorkflow] = useState<WorkflowMode>('strip');
  const [styleLock, setStyleLock] = useState<boolean>(true);
  const [model, setModel] = useState<string>('gemini-nano-banana-3');
  const [imageSize, setImageSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [aspectRatio, setAspectRatio] = useState<string>('8:1');
  const [frameCount, setFrameCount] = useState<number>(8);
  const [fps, setFps] = useState<number>(12);
  const [transparent, setTransparent] = useState<boolean>(true);
  const [prompt, setPrompt] = useState<string>(ASSET_PRESETS[2].prompt);
  const [customSlug, setCustomSlug] = useState<string>(ASSET_PRESETS[2].slug);
  const [customCategory, setCustomCategory] = useState<string>(ASSET_PRESETS[2].category);

  // Canvas & Animation Player state
  const [sheetDataUrl, setSheetDataUrl] = useState<string>('');
  const [baseFrameDataUrl, setBaseFrameDataUrl] = useState<string>('');
  const [referenceDataUrl, setReferenceDataUrl] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [currentFrame, setCurrentFrame] = useState<number>(0);
  const [backdrop, setBackdrop] = useState<BackdropMode>('alpha');
  const [cellSize, setCellSize] = useState<number>(256);
  const [isAligned, setIsAligned] = useState<boolean>(false);

  // Async & 1-Click Batch states
  const [busyMessage, setBusyMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [batchRunning, setBatchRunning] = useState<boolean>(false);
  const [batchOverwrite, setBatchOverwrite] = useState<boolean>(false);
  const [batchCompleted, setBatchCompleted] = useState<number>(0);
  const [batchFailed, setBatchFailed] = useState<number>(0);
  const [batchCurrentName, setBatchCurrentName] = useState<string>('');
  const [batchStatusMap, setBatchStatusMap] = useState<Record<string, BatchPresetStatus>>({});
  const batchCancelRef = useRef<boolean>(false);

  const playerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedSheetImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const demoUrl = createProceduralSpriteSheetDataUrl(
      selectedPreset.slug,
      selectedPreset.defaultFrames,
      256
    );
    setSheetDataUrl(demoUrl);
    setIsAligned(false);
  }, []);

  useEffect(() => {
    if (!sheetDataUrl) {
      loadedSheetImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedSheetImgRef.current = img;
      drawPlayerFrame(0, img);
    };
    img.src = sheetDataUrl;
  }, [sheetDataUrl, frameCount, backdrop]);

  useEffect(() => {
    if (!isPlaying || frameCount <= 1) return;
    const ms = Math.max(40, Math.round(1000 / Math.max(1, fps)));
    const timer = window.setInterval(() => {
      setCurrentFrame((prev) => (prev + 1) % Math.max(1, frameCount));
    }, ms);
    return () => window.clearInterval(timer);
  }, [isPlaying, fps, frameCount]);

  useEffect(() => {
    if (loadedSheetImgRef.current) {
      drawPlayerFrame(currentFrame, loadedSheetImgRef.current);
    }
  }, [currentFrame, frameCount, backdrop]);

  function drawPlayerFrame(frameIdx: number, img: HTMLImageElement) {
    const canvas = playerCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const safeCount = Math.max(1, frameCount);
    const idx = frameIdx % safeCount;
    const srcW = img.width / safeCount;
    const srcH = img.height;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const scale = Math.min((canvas.width * 0.86) / srcW, (canvas.height * 0.86) / srcH);
    const dw = srcW * scale;
    const dh = srcH * scale;
    const dx = (canvas.width - dw) / 2;
    const dy = (canvas.height - dh) / 2;

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, idx * srcW, 0, srcW, srcH, dx, dy, dw, dh);
  }

  function selectPreset(preset: AssetPreset) {
    setSelectedPreset(preset);
    setPrompt(preset.prompt);
    setCustomSlug(preset.slug);
    setCustomCategory(preset.category);
    setFrameCount(preset.defaultFrames);
    setAspectRatio(preset.defaultAspectRatio);
    setFps(preset.defaultFps);
    setWorkflow(preset.isAnimated ? 'strip' : 'static');
    setTransparent(preset.category !== 'environments');
    setCurrentFrame(0);
    setErrorMessage('');
    setStatusMessage('');

    // If already saved in manifest, show the real saved asset! Otherwise show procedural demo
    const savedAnim = manifest?.animations.find((a) => a.name === preset.slug);
    const savedImg = manifest?.images.find((i) => i.name === preset.slug);
    if (savedAnim) {
      setSheetDataUrl(savedAnim.inlineDataUrl || `${savedAnim.sheetUrl}?t=${Date.now()}`);
      setIsAligned(true);
    } else if (savedImg) {
      setSheetDataUrl(savedImg.inlineDataUrl || `${savedImg.url}?t=${Date.now()}`);
      setIsAligned(false);
    } else {
      const demoUrl = createProceduralSpriteSheetDataUrl(
        preset.slug,
        preset.defaultFrames,
        256
      );
      setSheetDataUrl(demoUrl);
      setIsAligned(false);
    }
  }

  function buildFullPrompt(basePrompt: string, extraInstruction = ''): string {
    const parts: string[] = [];
    if (styleLock) parts.push(STYLE_BIBLE_PROMPT);
    parts.push(basePrompt.trim());
    if (extraInstruction) parts.push(extraInstruction);
    return parts.join('\n\n');
  }

  /**
   * Uses async server-side image jobs (POST /api/gemini/image-jobs -> poll GET /api/gemini/image-jobs/:id)
   * returning a compact previewUrl on disk so reverse proxies NEVER time out or choke on huge base64 JSON.
   */
  async function callGeminiImageJob(payload: {
    prompt: string;
    aspectRatio: string;
    transparentOverride?: boolean;
    referenceSource?: string;
    task?: 'UPSCALE';
  }): Promise<{ previewUrl: string; modelUsed: string }> {
    const refSource = payload.referenceSource || referenceDataUrl || '';
    const isWorkspaceRef = refSource.startsWith('/workspace-assets/');

    const startRes = await fetch('/api/gemini/image-jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt: payload.prompt,
        aspectRatio: payload.aspectRatio,
        imageSize,
        transparent: payload.transparentOverride ?? transparent,
        referenceUrl: isWorkspaceRef ? refSource : undefined,
        referenceBase64: !isWorkspaceRef && refSource ? refSource : undefined,
        task: payload.task,
      }),
    });
    const started = await parseJsonSafe(startRes);
    if (!startRes.ok) {
      throw new Error(started.error || 'Kon Gemini generatietaak niet starten.');
    }

    // Vercel serverless returns the finished job immediately in the POST response
    if (started.status === 'done' && (started.inlineDataUrl || started.previewUrl)) {
      return {
        previewUrl: (started.inlineDataUrl || started.previewUrl) as string,
        modelUsed: started.modelUsed || model,
      };
    }

    if (!started.jobId) {
      throw new Error(started.error || 'Kon Gemini generatietaak niet starten.');
    }

    const jobId = started.jobId as string;
    const deadline = Date.now() + 240_000; // up to 4 minutes safely via tiny polls

    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1200));
      const pollRes = await fetch(`/api/gemini/image-jobs/${encodeURIComponent(jobId)}`);
      const job = await parseJsonSafe(pollRes);
      if (!pollRes.ok) {
        throw new Error(job.error || 'Fout bij ophalen van generatiestatus.');
      }
      if (job.status === 'done' && (job.inlineDataUrl || job.previewUrl)) {
        return {
          previewUrl: (job.inlineDataUrl || job.previewUrl) as string,
          modelUsed: job.modelUsed || model,
        };
      }
      if (job.status === 'error') {
        throw new Error(job.error || 'Gemini afbeelding genereren mislukt.');
      }
    }

    throw new Error('Time-out bij wachten op Gemini afbeelding.');
  }

  async function ensureInlinePngDataUrl(urlOrData: string, maxDim = 1024): Promise<string> {
    if (urlOrData.startsWith('data:image/png;base64,')) return urlOrData;
    const img = await loadImageElement(urlOrData);
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx?.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/png');
  }

  async function handleGeneratePrimary() {
    setErrorMessage('');
    setStatusMessage('');
    try {
      if (workflow === 'strip') {
        const stripRatio = frameCount >= 6 ? '8:1' : frameCount >= 4 ? '4:1' : aspectRatio;
        setAspectRatio(stripRatio);
        setBusyMessage(`Sprite Strip (${frameCount} frames, ${stripRatio}) genereren via ${model}...`);
        const res = await callGeminiImageJob({
          prompt: buildFullPrompt(
            prompt,
            `Create an exact ${frameCount}-frame horizontal sprite strip in a single row (${stripRatio}). Keep consistent isometric footing, size, and lighting across all ${frameCount} cells with zero grid lines.`
          ),
          aspectRatio: stripRatio,
        });
        setBusyMessage('Uitlijnen (256×256) en automatisch bewaren in Assets & Sandbox...');
        const loaded = await loadImageElement(res.previewUrl);
        const alignedDataUrl = autoAlignSpriteSheet(loaded, frameCount, cellSize);
        setSheetDataUrl(alignedDataUrl);
        setIsAligned(true);
        const nextManifest = await saveAssetToServer({
          category: customCategory,
          slug: customSlug,
          isAnimated: frameCount > 1,
          sourceUrlOrData: alignedDataUrl,
          frameCount,
          fps,
          cellSize,
        });
        onManifestUpdated(nextManifest);
        setStatusMessage(
          `Sprite strip gegenereerd (${res.modelUsed}), uitgelijnd én direct bewaard voor Assets & Sandbox!`
        );
      } else if (workflow === 'frame_by_frame') {
        setBusyMessage(`Base Frame 1 genereren via ${model}...`);
        const res = await callGeminiImageJob({
          prompt: buildFullPrompt(
            prompt,
            'Generate ONLY Frame 1 (single centered sprite, 1:1 square) as the canonical reference pose for a multi-frame animation loop.'
          ),
          aspectRatio: '1:1',
        });
        const inlineData = await ensureInlinePngDataUrl(res.previewUrl, 1024);
        setBaseFrameDataUrl(inlineData);
        setReferenceDataUrl(inlineData);
        setSheetDataUrl(inlineData);
        setFrameCount(1);
        setStatusMessage('Base Frame 1 gereed. Klik nu op "2. Genereer Frames 2..N" voor de sequentiële animatie-loop.');
      } else {
        setBusyMessage(`Statisch asset (${aspectRatio}) genereren via ${model}...`);
        const res = await callGeminiImageJob({
          prompt: buildFullPrompt(prompt),
          aspectRatio,
        });
        setBusyMessage('Afbeelding automatisch bewaren in Assets & Sandbox...');
        const inlineData = await ensureInlinePngDataUrl(res.previewUrl, 1280);
        setFrameCount(1);
        setSheetDataUrl(inlineData);
        const nextManifest = await saveAssetToServer({
          category: customCategory,
          slug: customSlug,
          isAnimated: false,
          sourceUrlOrData: inlineData,
          frameCount: 1,
          fps: 1,
          cellSize,
        });
        onManifestUpdated(nextManifest);
        setStatusMessage(`Statisch asset gegenereerd (${res.modelUsed}) én direct bewaard voor Assets & Sandbox!`);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Onbekende fout tijdens genereren.');
    } finally {
      setBusyMessage('');
    }
  }

  async function handleGenerateSequentialFrames() {
    const baseImgUrl = baseFrameDataUrl || referenceDataUrl || sheetDataUrl;
    if (!baseImgUrl) {
      setErrorMessage('Genereer of upload eerst Base Frame 1.');
      return;
    }
    const targetCount = Math.max(4, frameCount === 1 ? selectedPreset.defaultFrames || 4 : frameCount);
    setErrorMessage('');
    setStatusMessage('');

    try {
      const frames: HTMLImageElement[] = [];
      frames.push(await loadImageElement(baseImgUrl));

      for (let i = 2; i <= targetCount; i++) {
        setBusyMessage(`Sequentiële AI-loop: Frame ${i} van ${targetCount} genereren met Frame 1 als referentie...`);
        const nextRes = await callGeminiImageJob({
          prompt: buildFullPrompt(
            prompt,
            `Using the provided Frame 1 image as exact character/hardware reference, generate Frame ${i} of ${targetCount} in a seamless looping animation. Keep identical silhouette, camera angle, lighting, and scale while advancing moving fans, LEDs, hover motion, or VFX to phase ${i}/${targetCount}.`
          ),
          aspectRatio: '1:1',
          referenceSource: baseImgUrl,
        });
        frames.push(await loadImageElement(nextRes.previewUrl));
      }

      const packCanvas = document.createElement('canvas');
      packCanvas.width = cellSize * frames.length;
      packCanvas.height = cellSize;
      const pctx = packCanvas.getContext('2d')!;
      frames.forEach((im, idx) => {
        pctx.drawImage(im, idx * cellSize, 0, cellSize, cellSize);
      });

      const packedDataUrl = packCanvas.toDataURL('image/png');
      setFrameCount(frames.length);
      setSheetDataUrl(packedDataUrl);
      setIsAligned(true);
      const nextManifest = await saveAssetToServer({
        category: customCategory,
        slug: customSlug,
        isAnimated: true,
        sourceUrlOrData: packedDataUrl,
        frameCount: frames.length,
        fps,
        cellSize,
      });
      onManifestUpdated(nextManifest);
      setStatusMessage(`${frames.length} consistente frames gepackt én direct bewaard in Assets & Sandbox.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Sequentiële animatie mislukt.');
    } finally {
      setBusyMessage('');
    }
  }

  async function handleUpscale() {
    if (!sheetDataUrl) return;
    if (model !== 'gemini-nano-banana-3') {
      setErrorMessage('Native UPSCALE wordt ondersteund door gemini-nano-banana-3. Selecteer dat model eerst.');
      return;
    }
    setErrorMessage('');
    setStatusMessage('');
    setBusyMessage('Native Upscale uitvoeren via gemini-nano-banana-3...');
    try {
      const res = await callGeminiImageJob({
        prompt: '',
        aspectRatio,
        referenceSource: sheetDataUrl,
        task: 'UPSCALE',
      });
      const upscaledInline = await ensureInlinePngDataUrl(res.previewUrl);
      setSheetDataUrl(upscaledInline);
      const nextManifest = await saveAssetToServer({
        category: customCategory,
        slug: customSlug,
        isAnimated: frameCount > 1,
        sourceUrlOrData: upscaledInline,
        frameCount: frameCount > 1 ? frameCount : 1,
        fps,
        cellSize,
      });
      onManifestUpdated(nextManifest);
      setStatusMessage('Afbeelding succesvol ge-upscaled én direct bewaard in Assets & Sandbox.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Upscale mislukt.');
    } finally {
      setBusyMessage('');
    }
  }

  function handleAutoAlignAndRepack() {
    const srcImg = loadedSheetImgRef.current;
    if (!srcImg) {
      setErrorMessage('Geen afbeelding geladen op het canvas.');
      return;
    }
    const packedUrl = autoAlignSpriteSheet(srcImg, frameCount, cellSize);
    setSheetDataUrl(packedUrl);
    setIsAligned(true);
    setErrorMessage('');
    setStatusMessage(
      `Auto-Align & Re-Pack voltooid: ${frameCount} frames exact gecentreerd in ${cellSize}×${cellSize}px raster.`
    );
  }

  async function saveAssetToServer(params: {
    category: string;
    slug: string;
    isAnimated: boolean;
    sourceUrlOrData: string;
    frameCount: number;
    fps: number;
    cellSize: number;
  }): Promise<ManifestAssetData> {
    const isWorkspaceUrl = params.sourceUrlOrData.startsWith('/workspace-assets/');
    let vaultDataUrl = params.sourceUrlOrData;
    if (!vaultDataUrl.startsWith('data:image/png;base64,')) {
      try {
        vaultDataUrl = await ensureInlinePngDataUrl(params.sourceUrlOrData, 1280);
      } catch {
        // Fallback to original URL
      }
    }

    if (params.isAnimated && params.frameCount > 1) {
      const atlas = buildSpriteAtlas({
        name: params.slug,
        category: params.category,
        frameWidth: params.cellSize,
        frameHeight: params.cellSize,
        frameCount: params.frameCount,
        fps: params.fps,
        loop: true,
      });
      const res = await fetch('/api/assets/save-animation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: params.category,
          slug: params.slug,
          sourceAssetUrl: isWorkspaceUrl ? params.sourceUrlOrData : undefined,
          base64SheetPng: isWorkspaceUrl ? undefined : vaultDataUrl,
          atlas,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Animatie opslaan mislukt.');
      if (onAssetCached && vaultDataUrl.startsWith('data:image/png;base64,')) {
        onAssetCached({
          name: params.slug,
          category: params.category,
          isAnimated: true,
          dataUrl: vaultDataUrl,
          frameCount: params.frameCount,
          fps: params.fps,
          cellSize: params.cellSize,
        });
      }
      return data.manifest;
    }

    const res = await fetch('/api/assets/save-static', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: params.category,
        slug: params.slug,
        sourceAssetUrl: isWorkspaceUrl ? params.sourceUrlOrData : undefined,
        base64Png: isWorkspaceUrl ? undefined : vaultDataUrl,
      }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) throw new Error(data.error || 'Statisch asset opslaan mislukt.');
    if (onAssetCached && vaultDataUrl.startsWith('data:image/png;base64,')) {
      onAssetCached({
        name: params.slug,
        category: params.category,
        isAnimated: false,
        dataUrl: vaultDataUrl,
      });
    }
    return data.manifest;
  }

  async function handleSaveToWorkspace() {
    if (!sheetDataUrl) {
      setErrorMessage('Genereer of laad eerst een asset voordat je opslaat.');
      return;
    }
    setErrorMessage('');
    setBusyMessage('Opslaan naar ./workspace/game-client/assets/...');
    try {
      const isAnim = workflow !== 'static' && frameCount > 1;
      const nextManifest = await saveAssetToServer({
        category: customCategory,
        slug: customSlug,
        isAnimated: isAnim,
        sourceUrlOrData: sheetDataUrl,
        frameCount,
        fps,
        cellSize,
      });
      onManifestUpdated(nextManifest);
      setStatusMessage(
        isAnim
          ? `Opgeslagen: animations/${customCategory}/${customSlug}_sheet.png + _atlas.json`
          : `Opgeslagen: images/${customCategory}/${customSlug}.png`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Opslaan mislukt.');
    } finally {
      setBusyMessage('');
    }
  }

  /**
   * 1-Click Full Suite Batch Generator: designs, auto-aligns, packs, and saves all 16 mandatory presets in 1 run.
   */
  async function handleGenerateAll16Graphics() {
    if (batchRunning || busyMessage) return;
    batchCancelRef.current = false;
    setBatchRunning(true);
    setErrorMessage('');
    setStatusMessage('');
    setBatchCompleted(0);
    setBatchFailed(0);

    const initialMap: Record<string, BatchPresetStatus> = {};
    for (const p of ASSET_PRESETS) {
      initialMap[p.id] = 'pending';
    }
    setBatchStatusMap(initialMap);

    let currentManifest = manifest;
    let completed = 0;
    let failed = 0;
    let skipped = 0;

    for (const preset of ASSET_PRESETS) {
      if (batchCancelRef.current) break;

      const alreadyExists =
        currentManifest?.animations.some((a) => a.name === preset.slug) ||
        currentManifest?.images.some((i) => i.name === preset.slug);

      if (alreadyExists && !batchOverwrite) {
        skipped++;
        completed++;
        setBatchCompleted(completed);
        setBatchStatusMap((prev) => ({ ...prev, [preset.id]: 'skipped' }));
        continue;
      }

      setBatchCurrentName(preset.name);
      setBatchStatusMap((prev) => ({ ...prev, [preset.id]: 'running' }));
      setSelectedPreset(preset);
      setCustomSlug(preset.slug);
      setCustomCategory(preset.category);
      setFrameCount(preset.defaultFrames);
      setFps(preset.defaultFps);
      setAspectRatio(preset.defaultAspectRatio);
      setWorkflow(preset.isAnimated ? 'strip' : 'static');
      setPrompt(preset.prompt);
      setCurrentFrame(0);
      setIsAligned(false);
      setSheetDataUrl(createProceduralSpriteSheetDataUrl(preset.slug, preset.defaultFrames, 256));

      let success = false;
      let lastErr = '';

      for (let attempt = 1; attempt <= 2 && !success && !batchCancelRef.current; attempt++) {
        try {
          const isTransparent = preset.category !== 'environments';
          const extra = preset.isAnimated
            ? `Create an exact ${preset.defaultFrames}-frame horizontal sprite strip in a single row (${preset.defaultAspectRatio}). Keep consistent isometric footing, size, and lighting across all ${preset.defaultFrames} cells with zero grid lines.`
            : '';

          const jobRes = await callGeminiImageJob({
            prompt: buildFullPrompt(preset.prompt, extra),
            aspectRatio: preset.defaultAspectRatio,
            transparentOverride: isTransparent,
            referenceSource: '',
          });

          if (batchCancelRef.current) break;

          let finalPayload = jobRes.previewUrl;
          if (preset.isAnimated && preset.defaultFrames > 1) {
            const loaded = await loadImageElement(jobRes.previewUrl);
            finalPayload = autoAlignSpriteSheet(loaded, preset.defaultFrames, cellSize);
            setIsAligned(true);
          } else {
            setIsAligned(false);
          }

          setSheetDataUrl(finalPayload);

          currentManifest = await saveAssetToServer({
            category: preset.category,
            slug: preset.slug,
            isAnimated: preset.isAnimated,
            sourceUrlOrData: finalPayload,
            frameCount: preset.defaultFrames,
            fps: preset.defaultFps,
            cellSize,
          });
          onManifestUpdated(currentManifest);
          success = true;
        } catch (err: any) {
          lastErr = err?.message || 'Generatie fout';
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 2000));
          }
        }
      }

      if (batchCancelRef.current && !success) {
        setBatchStatusMap((prev) => ({ ...prev, [preset.id]: 'pending' }));
        break;
      }

      completed++;
      setBatchCompleted(completed);
      if (success) {
        setBatchStatusMap((prev) => ({ ...prev, [preset.id]: 'done' }));
      } else {
        failed++;
        setBatchFailed(failed);
        setBatchStatusMap((prev) => ({ ...prev, [preset.id]: 'error' }));
        setErrorMessage(`Laatste fout bij ${preset.name}: ${lastErr}`);
      }
    }

    setBatchRunning(false);
    setBatchCurrentName('');
    if (batchCancelRef.current) {
      setStatusMessage(`Batch gestopt op ${completed}/${ASSET_PRESETS.length} assets.`);
    } else if (failed === 0) {
      setStatusMessage(
        `Alle 16 HashDesk graphics gereed! (${ASSET_PRESETS.length - skipped} nieuw gegenereerd & uitgelijnd, ${skipped} overgeslagen).`
      );
    } else {
      setStatusMessage(
        `Batch afgerond: ${completed - failed - skipped} gegenereerd, ${skipped} overgeslagen, ${failed} mislukt (klik nogmaals om mislukte assets opnieuw te proberen).`
      );
    }
  }

  function handleReferenceUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReferenceDataUrl(reader.result);
        setBaseFrameDataUrl(reader.result);
        setStatusMessage(`Referentie-afbeelding geladen: ${file.name}`);
      }
    };
    reader.readAsDataURL(file);
  }

  const rigPresets = ASSET_PRESETS.filter((p) => p.group === 'animated_rigs');
  const vfxPresets = ASSET_PRESETS.filter((p) => p.group === 'animated_vfx');
  const staticPresets = ASSET_PRESETS.filter((p) => p.group === 'static_core');

  const savedPresetCount = ASSET_PRESETS.filter(
    (p) =>
      manifest?.animations.some((a) => a.name === p.slug) ||
      manifest?.images.some((i) => i.name === p.slug)
  ).length;

  const backdropClass =
    backdrop === 'alpha'
      ? 'checkerboard-bg'
      : backdrop === 'dark'
      ? 'bg-[#080D1A]'
      : 'bg-slate-200';

  return (
    <div className="space-y-5">
      {/* 1-Click Full Graphic Suite Batch Strip */}
      <section className="bg-[#0F172A] border border-slate-800 rounded-lg px-5 py-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">
              1-Klik Complete Graphic Suite ({savedPresetCount} / {ASSET_PRESETS.length} opgeslagen)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Ontwerpt automatisch alle 16 verplichte HashDesk rigs, VFX, iconen &amp; omgevingen met Style Bible Lock, Auto-Align (256×256) en opslag in manifest.json.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={batchOverwrite}
                disabled={batchRunning}
                onChange={(e) => setBatchOverwrite(e.target.checked)}
                className="accent-[#06B6D4]"
              />
              <span>Overschrijf bestaande</span>
            </label>

            {batchRunning ? (
              <button
                type="button"
                onClick={() => {
                  batchCancelRef.current = true;
                }}
                className="px-4 py-2 rounded-md border border-rose-500/60 bg-rose-950/50 hover:bg-rose-950 text-rose-200 font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop Batch</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={Boolean(busyMessage)}
                onClick={handleGenerateAll16Graphics}
                className="px-4 py-2 rounded-md bg-[#F7931A] hover:bg-[#EA850C] disabled:opacity-50 text-[#0B1120] font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Alle 16 Graphics Genereren</span>
              </button>
            )}
          </div>
        </div>

        {(batchRunning || batchCompleted > 0) && (
          <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-300">
                {batchRunning
                  ? `Bezig (${batchCompleted + 1}/${ASSET_PRESETS.length}): ${batchCurrentName}`
                  : `Batch resultaat: ${batchCompleted}/${ASSET_PRESETS.length} verwerkt${batchFailed > 0 ? ` · ${batchFailed} fout(en)` : ''}`}
              </span>
              <span className="text-[#06B6D4]">
                {Math.round((batchCompleted / ASSET_PRESETS.length) * 100)}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#06B6D4] transition-all duration-300"
                style={{ width: `${(batchCompleted / ASSET_PRESETS.length) * 100}%` }}
              />
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[296px_1fr] gap-6 items-start">
        {/* Left Preset Sidebar */}
        <aside className="bg-[#0F172A] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-100">HashDesk Asset Presets</h2>
            <p className="text-xs text-slate-400 mt-0.5">16 verplichte kern-assets · 2.5D 30°</p>
          </div>

          <div className="divide-y divide-slate-800/80 max-h-[760px] overflow-y-auto">
            {[
              { title: 'Geanimeerde Rigs', items: rigPresets },
              { title: 'Geanimeerde Valuta & VFX', items: vfxPresets },
              { title: 'Statische Core & Omgevingen', items: staticPresets },
            ].map((group) => (
              <div key={group.title} className="p-2.5">
                <div className="px-2 py-1 text-xs font-medium text-slate-400">{group.title}</div>
                <div className="space-y-0.5 mt-1">
                  {group.items.map((preset) => {
                    const active = selectedPreset.id === preset.id;
                    const savedAnim = manifest?.animations.some((a) => a.name === preset.slug);
                    const savedStatic = manifest?.images.some((i) => i.name === preset.slug);
                    const isSaved = savedAnim || savedStatic;
                    const batchSt = batchStatusMap[preset.id];
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={batchRunning}
                        onClick={() => selectPreset(preset)}
                        className={`w-full text-left px-2.5 py-2 rounded-md text-xs transition-colors flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-[#162033] text-white font-medium border border-[#06B6D4]/50'
                            : 'text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent'
                        }`}
                      >
                        <span className="truncate">{preset.name}</span>
                        <span
                          className={`font-mono text-[11px] shrink-0 tabular-nums ${
                            batchSt === 'running'
                              ? 'text-[#F7931A]'
                              : batchSt === 'error'
                              ? 'text-rose-400'
                              : isSaved
                              ? 'text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {batchSt === 'running'
                            ? 'Bezig...'
                            : batchSt === 'error'
                            ? 'Fout'
                            : isSaved
                            ? 'Opgeslagen'
                            : preset.isAnimated
                            ? `${preset.defaultFrames}f`
                            : 'PNG'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Main Studio Workspace */}
        <div className="space-y-6 min-w-0">
          {/* Top Inspector Row: Animation Player + Generation Controls */}
          <div className="grid grid-cols-1 xl:grid-cols-[1.15fr_1fr] gap-6 items-start">
            {/* Live Animation Player & Sprite Slicer */}
            <section className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-white truncate">{selectedPreset.name}</h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                    <span>{customCategory}/{customSlug}</span>
                    <span aria-hidden="true">·</span>
                    <span>{frameCount} {frameCount === 1 ? 'frame' : 'frames'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{fps} FPS</span>
                    {isAligned && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#06B6D4]">Uitgelijnd {cellSize}×{cellSize}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-md shrink-0">
                  {(['alpha', 'dark', 'light'] as BackdropMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setBackdrop(mode)}
                      className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                        backdrop === mode
                          ? 'bg-[#1E293B] text-white font-medium'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {mode === 'alpha' ? 'Alpha' : mode === 'dark' ? 'Dark' : 'Light'}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className={`relative w-full h-[320px] rounded-md border border-slate-800 flex items-center justify-center overflow-hidden ${backdropClass}`}
              >
                <canvas
                  ref={playerCanvasRef}
                  width={320}
                  height={320}
                  data-testid="sprite-player-canvas"
                  className="max-w-full max-h-full"
                />
                {(batchRunning || busyMessage) && (
                  <div className="absolute inset-0 bg-[#0B1120]/65 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-center px-4">
                    <RefreshCw className="w-6 h-6 text-[#F7931A] animate-spin" />
                    <span className="text-xs font-medium text-white">
                      {batchRunning && batchCurrentName
                        ? `Gemini ontwerpt: ${batchCurrentName}...`
                        : busyMessage}
                    </span>
                  </div>
                )}
                <div className="absolute bottom-2.5 right-3 text-xs font-mono text-slate-300 bg-[#0B1120]/85 px-2 py-0.5 rounded border border-slate-700/70 tabular-nums">
                  Frame {Math.min(currentFrame + 1, frameCount)} / {frameCount}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Vorige frame"
                    onClick={() => {
                      setIsPlaying(false);
                      setCurrentFrame((prev) => (prev - 1 + frameCount) % Math.max(1, frameCount));
                    }}
                    className="p-2 rounded-md border border-slate-700 bg-[#162033] text-slate-200 hover:bg-slate-800 transition-colors"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={isPlaying ? 'Pauzeer animatie' : 'Speel animatie af'}
                    onClick={() => setIsPlaying((p) => !p)}
                    className="px-3.5 py-2 rounded-md border border-slate-700 bg-[#162033] text-slate-100 hover:bg-slate-800 transition-colors flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? 'Pauze' : 'Afspelen'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Volgende frame"
                    onClick={() => {
                      setIsPlaying(false);
                      setCurrentFrame((prev) => (prev + 1) % Math.max(1, frameCount));
                    }}
                    className="p-2 rounded-md border border-slate-700 bg-[#162033] text-slate-200 hover:bg-slate-800 transition-colors"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-3 flex-1 min-w-[160px] max-w-[240px]">
                  <label htmlFor="fps-slider" className="text-xs text-slate-400 whitespace-nowrap">
                    FPS
                  </label>
                  <input
                    id="fps-slider"
                    type="range"
                    min={4}
                    max={24}
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="w-full accent-[#06B6D4]"
                  />
                  <span className="text-xs font-mono text-slate-200 w-7 text-right tabular-nums">
                    {fps}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={batchRunning}
                    onClick={handleAutoAlignAndRepack}
                    className="px-3 py-2 rounded-md border border-[#06B6D4]/50 bg-[#06B6D4]/10 text-[#67E8F9] hover:bg-[#06B6D4]/20 disabled:opacity-50 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <AlignCenter className="w-3.5 h-3.5" />
                    <span>Auto-Align &amp; Pack</span>
                  </button>
                  <button
                    type="button"
                    disabled={batchRunning}
                    onClick={() => {
                      const demo = createProceduralSpriteSheetDataUrl(customSlug, Math.max(1, frameCount), cellSize);
                      setSheetDataUrl(demo);
                      setIsAligned(false);
                      setStatusMessage('Procedurele 2.5D demo sprite sheet geladen op het canvas.');
                    }}
                    className="px-3 py-2 rounded-md border border-slate-700 bg-[#162033] text-slate-300 hover:text-white disabled:opacity-50 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                  >
                    Demo Sheet
                  </button>
                </div>
              </div>

              {sheetDataUrl && (
                <div className="pt-3 border-t border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Volledige Sprite Sheet Strip ({frameCount} cellen)</span>
                    <a
                      href={sheetDataUrl}
                      download={`${customSlug}_${frameCount > 1 ? 'sheet' : 'static'}.png`}
                      className="text-[#06B6D4] hover:underline flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PNG</span>
                    </a>
                  </div>
                  <div className="p-2 rounded-md border border-slate-800 checkerboard-bg overflow-x-auto">
                    <img
                      src={sheetDataUrl}
                      alt={`${customSlug} sprite sheet`}
                      referrerPolicy="no-referrer"
                      className="h-16 w-auto max-w-none mx-auto"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Right Panel: Gemini Generation & Workflow Controls */}
            <section className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">AI Generatie &amp; Pipeline</h3>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={styleLock}
                    onChange={(e) => setStyleLock(e.target.checked)}
                    className="accent-[#F7931A] rounded"
                  />
                  <span>HashDesk Style Bible Lock</span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-md">
                {[
                  { id: 'strip', label: 'Sprite Strip' },
                  { id: 'frame_by_frame', label: 'Frame-by-Frame' },
                  { id: 'static', label: 'Statisch PNG' },
                ].map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      const next = w.id as WorkflowMode;
                      setWorkflow(next);
                      if (next === 'static') {
                        setFrameCount(1);
                        setAspectRatio(selectedPreset.category === 'environments' ? '16:9' : '1:1');
                      } else if (next === 'strip') {
                        setFrameCount(selectedPreset.defaultFrames > 1 ? selectedPreset.defaultFrames : 4);
                        setAspectRatio(selectedPreset.defaultFrames >= 6 ? '8:1' : '4:1');
                      } else {
                        setFrameCount(selectedPreset.defaultFrames > 1 ? selectedPreset.defaultFrames : 4);
                        setAspectRatio('1:1');
                      }
                    }}
                    className={`py-1.5 px-2 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                      workflow === w.id
                        ? 'bg-[#1E293B] text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="img-model" className="block text-xs text-slate-400 mb-1">
                    Gemini Beeldmodel
                  </label>
                  <select
                    id="img-model"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-[#06B6D4]"
                  >
                    <option value="gemini-nano-banana-3">gemini-nano-banana-3 (RGBA + 8:1)</option>
                    <option value="gemini-3.1-flash-image">gemini-3.1-flash-image</option>
                    <option value="gemini-3-pro-image">gemini-3-pro-image</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="img-size" className="block text-xs text-slate-400 mb-1">
                    Resolutie / Celgrootte
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      id="img-size"
                      value={imageSize}
                      onChange={(e) => setImageSize(e.target.value as '1K' | '2K' | '4K')}
                      className="bg-[#0B1120] border border-slate-700 rounded-md px-2 py-2 text-xs text-slate-100"
                    >
                      <option value="1K">1K</option>
                      <option value="2K">2K</option>
                      <option value="4K">4K</option>
                    </select>
                    <select
                      aria-label="Pack celgrootte"
                      value={cellSize}
                      onChange={(e) => setCellSize(Number(e.target.value))}
                      className="bg-[#0B1120] border border-slate-700 rounded-md px-2 py-2 text-xs text-slate-100 font-mono"
                    >
                      <option value={128}>128px</option>
                      <option value={256}>256px</option>
                      <option value={512}>512px</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="frame-count" className="block text-xs text-slate-400 mb-1">
                    Aantal Frames
                  </label>
                  <select
                    id="frame-count"
                    value={frameCount}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setFrameCount(n);
                      if (workflow === 'strip') {
                        setAspectRatio(n >= 6 ? '8:1' : n >= 4 ? '4:1' : '1:1');
                      }
                    }}
                    className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-2 text-xs text-slate-100 font-mono"
                  >
                    <option value={1}>1 (Statisch)</option>
                    <option value={4}>4 Frames (4:1)</option>
                    <option value={6}>6 Frames</option>
                    <option value={8}>8 Frames (8:1)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="aspect-ratio" className="block text-xs text-slate-400 mb-1">
                    Aspect Ratio
                  </label>
                  <select
                    id="aspect-ratio"
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-2 text-xs text-slate-100 font-mono"
                  >
                    <option value="4:1">4:1 (Sprite Strip 4f)</option>
                    <option value="8:1">8:1 (Sprite Strip 8f)</option>
                    <option value="1:1">1:1 (Square / Icon)</option>
                    <option value="16:9">16:9 (Environment)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="asset-slug" className="block text-xs text-slate-400 mb-1">
                    Bestandsnaam (slug)
                  </label>
                  <input
                    id="asset-slug"
                    type="text"
                    value={customSlug}
                    onChange={(e) => setCustomSlug(e.target.value)}
                    className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-1.5 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="asset-cat" className="block text-xs text-slate-400 mb-1">
                    Categorie
                  </label>
                  <input
                    id="asset-cat"
                    type="text"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-1.5 text-xs font-mono text-slate-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={transparent}
                    onChange={(e) => setTransparent(e.target.checked)}
                    disabled={model !== 'gemini-nano-banana-3'}
                    className="accent-[#06B6D4]"
                  />
                  <span>Native RGBA Transparant (Nano Banana 3)</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#06B6D4]" />
                  <span>{referenceDataUrl ? 'Ref geladen' : 'Ref-beeld'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleReferenceUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              <div>
                <label htmlFor="asset-prompt" className="block text-xs text-slate-400 mb-1">
                  Asset Prompt
                </label>
                <textarea
                  id="asset-prompt"
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full bg-[#0B1120] border border-slate-700 rounded-md p-2.5 text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-[#06B6D4]"
                />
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
              {statusMessage && !busyMessage && (
                <div className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/60 rounded-md px-3 py-2 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{statusMessage}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={Boolean(busyMessage) || batchRunning}
                  onClick={handleGeneratePrimary}
                  className="flex-1 px-4 py-2.5 rounded-md bg-[#F7931A] hover:bg-[#EA850C] disabled:opacity-50 text-[#0B1120] font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {workflow === 'frame_by_frame'
                      ? '1. Genereer Base Frame 1'
                      : workflow === 'strip'
                      ? 'Genereer Sprite Strip'
                      : 'Genereer Statisch PNG'}
                  </span>
                </button>

                {workflow === 'frame_by_frame' && (
                  <button
                    type="button"
                    disabled={Boolean(busyMessage) || batchRunning}
                    onClick={handleGenerateSequentialFrames}
                    className="px-3.5 py-2.5 rounded-md border border-[#06B6D4]/60 bg-[#06B6D4]/15 hover:bg-[#06B6D4]/25 text-[#67E8F9] font-medium text-xs transition-colors whitespace-nowrap shrink-0"
                  >
                    2. Genereer Frames 2..N
                  </button>
                )}

                <button
                  type="button"
                  disabled={Boolean(busyMessage) || batchRunning || !sheetDataUrl}
                  onClick={handleUpscale}
                  className="px-3 py-2.5 rounded-md border border-slate-700 bg-[#162033] hover:bg-slate-800 disabled:opacity-50 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  Upscale
                </button>

                <button
                  type="button"
                  disabled={Boolean(busyMessage) || batchRunning || !sheetDataUrl}
                  onClick={handleSaveToWorkspace}
                  className="px-4 py-2.5 rounded-md border border-emerald-600/60 bg-emerald-600/15 hover:bg-emerald-600/25 disabled:opacity-50 text-emerald-300 font-medium text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Opslaan in Workspace</span>
                </button>
              </div>
            </section>
          </div>

          {/* Workspace Saved Assets Library (Manifest) */}
          <section className="bg-[#0F172A] border border-slate-800 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Opgeslagen Workspace Assets (manifest.json)</h3>
                <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                  {manifest?.animations.length ?? 0} geanimeerde sprite sheets · {manifest?.images.length ?? 0} statische PNG&apos;s
                </p>
              </div>
            </div>

            {(!manifest || (manifest.animations.length === 0 && manifest.images.length === 0)) ? (
              <div className="py-8 text-center border border-dashed border-slate-800 rounded-md">
                <Layers className="w-6 h-6 text-slate-500 mx-auto mb-2" />
                <p className="text-xs text-slate-400">
                  Nog geen assets opgeslagen in <span className="font-mono text-slate-300">workspace/game-client/assets/</span>.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Klik op &ldquo;Alle 16 Graphics Genereren&rdquo; of &ldquo;Opslaan in Workspace&rdquo; om je assets direct te koppelen aan de Playable Sandbox.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
                {manifest.animations.map((anim) => {
                  const thumbSrc = anim.inlineDataUrl || `${anim.sheetUrl}?t=${encodeURIComponent(manifest.updatedAt)}`;
                  return (
                    <button
                      key={anim.atlasPath}
                      type="button"
                      onClick={() => {
                        setCustomSlug(anim.name);
                        setCustomCategory(anim.category);
                        setFrameCount(anim.atlas.frameCount);
                        setFps(anim.atlas.fps);
                        setWorkflow('strip');
                        setSheetDataUrl(anim.inlineDataUrl || `${anim.sheetUrl}?t=${Date.now()}`);
                        setStatusMessage(`Geladen vanuit opgeslagen assets: ${anim.name}`);
                      }}
                      className="text-left p-3 rounded-md border border-slate-800 bg-[#0B1120] hover:border-[#06B6D4]/50 transition-colors space-y-2"
                    >
                      <div className="h-16 rounded checkerboard-bg flex items-center justify-center overflow-hidden p-1">
                        <img
                          src={thumbSrc}
                          alt={anim.name}
                          referrerPolicy="no-referrer"
                          className="max-h-full w-auto"
                        />
                      </div>
                      <div>
                        <div className="text-xs font-mono text-slate-200 truncate">{anim.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                          Anim · {anim.atlas.frameCount}f · {anim.atlas.fps} FPS · {anim.atlas.frameWidth}px
                        </div>
                      </div>
                    </button>
                  );
                })}

                {manifest.images.map((img) => {
                  const thumbSrc = img.inlineDataUrl || `${img.url}?t=${encodeURIComponent(manifest.updatedAt)}`;
                  return (
                    <button
                      key={img.relativePath}
                      type="button"
                      onClick={() => {
                        setCustomSlug(img.name);
                        setCustomCategory(img.category);
                        setFrameCount(1);
                        setWorkflow('static');
                        const src = img.inlineDataUrl || `${img.url}?t=${Date.now()}`;
                        setSheetDataUrl(src);
                        setReferenceDataUrl(src);
                        setStatusMessage(`Statisch asset geladen als preview & referentie: ${img.name}`);
                      }}
                      className="text-left p-3 rounded-md border border-slate-800 bg-[#0B1120] hover:border-[#06B6D4]/50 transition-colors space-y-2"
                    >
                      <div className="h-16 rounded checkerboard-bg flex items-center justify-center overflow-hidden p-1">
                        <img
                          src={thumbSrc}
                          alt={img.name}
                          referrerPolicy="no-referrer"
                          className="max-h-full w-auto"
                        />
                      </div>
                      <div>
                        <div className="text-xs font-mono text-slate-200 truncate flex items-center gap-1">
                          <ImageIcon className="w-3 h-3 text-slate-500 shrink-0" />
                          <span className="truncate">{img.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                          Statisch · {img.category} · {(img.sizeBytes / 1024).toFixed(1)} KB
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
