import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  BUILD_COMMANDS,
  IS_VERCEL,
  WORKSPACE_ROOT,
  collectWorkspaceAssetBuffers,
  collectWorkspaceSourceFiles,
  ensureWorkspaceInitialized,
  getWorkspaceTree,
  listAllWorkspaceFiles,
  readAssetUrlAsBase64,
  readGameBible,
  readGameConfig,
  readWorkspaceFile,
  rebuildAssetManifest,
  runWhitelistedBuildCommand,
  saveAnimatedAsset,
  savePreviewPng,
  saveStaticAsset,
  scaffoldBaseProject,
  writeGameConfig,
  writeWorkspaceFile,
  type BuildCommandKey,
} from './workspaceManager.js';
import {
  generateImageAsset,
  generateWorkspaceCode,
  streamWorkspaceCode,
} from './geminiService.js';
import {
  buildMacOsAppZip,
  generateGitHubMacOsWorkflow,
  type BundledAssetFile,
  type MacOsBundleManifest,
} from '../lib/macosAppBundler.js';
import { sanitizeSegment } from '../lib/workspacePaths.js';

interface ImageJobRecord {
  jobId: string;
  status: 'pending' | 'done' | 'error';
  createdAt: number;
  previewUrl?: string;
  inlineDataUrl?: string;
  mimeType?: string;
  modelUsed?: string;
  sizeBytes?: number;
  error?: string;
}

const imageJobs = new Map<string, ImageJobRecord>();

function pruneOldJobs() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, job] of imageJobs.entries()) {
    if (job.createdAt < cutoff) imageJobs.delete(id);
  }
}

interface ClientAssetOverride {
  name: string;
  category: string;
  isAnimated: boolean;
  dataUrl: string;
  frameCount?: number;
  fps?: number;
  cellSize?: number;
}

function mergeClientAssetsForMacOsBundle(
  manifest: MacOsBundleManifest,
  diskFiles: BundledAssetFile[],
  clientAssets: unknown
): { manifest: MacOsBundleManifest; assetFiles: BundledAssetFile[] } {
  if (!Array.isArray(clientAssets) || clientAssets.length === 0) {
    return { manifest, assetFiles: diskFiles };
  }

  const fileMap = new Map<string, Buffer>();
  for (const f of diskFiles) {
    fileMap.set(f.relativeAssetPath, f.data);
  }

  const images = [...manifest.images];
  const animations = [...manifest.animations];

  for (const rawItem of clientAssets.slice(0, 64)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Partial<ClientAssetOverride>;
    if (typeof item.name !== 'string' || typeof item.dataUrl !== 'string') continue;
    if (!item.dataUrl.startsWith('data:image/png;base64,')) continue;

    const safeCat = sanitizeSegment(item.category || (item.isAnimated ? 'rigs' : 'misc'), 'misc');
    const safeName = sanitizeSegment(item.name, 'asset');
    const b64 = item.dataUrl.replace(/^data:image\/png;base64,/, '');
    if (b64.length > 6 * 1024 * 1024) continue;
    const buf = Buffer.from(b64, 'base64');

    if (item.isAnimated) {
      const sheetRel = `animations/${safeCat}/${safeName}_sheet.png`;
      const atlasRel = `animations/${safeCat}/${safeName}_atlas.json`;
      const frameCount = Math.max(1, Math.min(32, Number(item.frameCount) || 4));
      const fps = Math.max(1, Math.min(30, Number(item.fps) || 10));
      const cellSize = Math.max(64, Math.min(512, Number(item.cellSize) || 256));
      const atlas = {
        name: safeName,
        category: safeCat,
        sheetFile: `${safeName}_sheet.png`,
        frameWidth: cellSize,
        frameHeight: cellSize,
        frameCount,
        fps,
        loop: true,
      };
      fileMap.set(sheetRel, buf);
      fileMap.set(atlasRel, Buffer.from(JSON.stringify(atlas, null, 2), 'utf-8'));

      const existingIdx = animations.findIndex((a) => a.name === safeName);
      const entry = {
        name: safeName,
        category: safeCat,
        sheetPath: `game-client/assets/${sheetRel}`,
        sheetUrl: `/workspace-assets/${sheetRel}`,
        atlasPath: `game-client/assets/${atlasRel}`,
        atlas,
      };
      if (existingIdx >= 0) animations[existingIdx] = entry;
      else animations.push(entry);
    } else {
      const imgRel = `images/${safeCat}/${safeName}.png`;
      fileMap.set(imgRel, buf);

      const existingIdx = images.findIndex((i) => i.name === safeName);
      const entry = {
        name: safeName,
        category: safeCat,
        relativePath: `game-client/assets/${imgRel}`,
        url: `/workspace-assets/${imgRel}`,
        sizeBytes: buf.length,
      };
      if (existingIdx >= 0) images[existingIdx] = entry;
      else images.push(entry);
    }
  }

  return {
    manifest: {
      updatedAt: new Date().toISOString(),
      images,
      animations,
    },
    assetFiles: Array.from(fileMap.entries()).map(([relativeAssetPath, data]) => ({
      relativeAssetPath,
      data,
    })),
  };
}

/**
 * Shared Express API app — runs identically on local/Cloud Run Express (`server.ts`)
 * and on Vercel Serverless Functions (`/api/index.ts`).
 */
export function createApiApp(): express.Express {
  ensureWorkspaceInitialized();

  const app = express();
  const jsonParser = express.json({ limit: '50mb' });
  app.use((req, res, next) => {
    // Vercel serverless runtimes may pre-parse req.body before invoking the handler;
    // skip express.json() in that case so it never hangs waiting on an already-consumed stream.
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      runtime: IS_VERCEL ? 'vercel' : 'node',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Serve saved workspace images, sprite sheets & previews safely
  const workspaceAssetsDir = path.resolve(WORKSPACE_ROOT, 'game-client/assets');
  app.use('/workspace-assets', express.static(workspaceAssetsDir, { dotfiles: 'allow' }));

  // Health & context summary
  app.get('/api/studio/context', (_req, res) => {
    try {
      const bible = readGameBible();
      const config = readGameConfig();
      const manifest = rebuildAssetManifest();
      const files = listAllWorkspaceFiles();
      res.json({
        runtime: IS_VERCEL ? 'vercel' : 'node',
        workspaceMode: IS_VERCEL ? 'ephemeral_tmp_plus_browser_sync' : 'persistent_disk',
        bibleLength: bible.length,
        configMiners: config.miners.length,
        configShortlinks: config.shortlinks.length,
        staticAssetsCount: manifest.images.length,
        animatedAssetsCount: manifest.animations.length,
        workspaceFilesCount: files.length,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Context kon niet worden geladen.' });
    }
  });

  // Config endpoints
  app.get('/api/config', (_req, res) => {
    try {
      res.json(readGameConfig());
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Config kon niet worden gelezen.' });
    }
  });

  app.put('/api/config', (req, res) => {
    try {
      if (!req.body || typeof req.body !== 'object' || !req.body.global || !Array.isArray(req.body.miners)) {
        res.status(400).json({ error: 'Ongeldige game_config structuur.' });
        return;
      }
      const saved = writeGameConfig(req.body);
      res.json(saved);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Config kon niet worden opgeslagen.' });
    }
  });

  // Asset Manifest & Save endpoints
  app.get('/api/assets/manifest', (_req, res) => {
    try {
      res.json(rebuildAssetManifest());
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Manifest fout.' });
    }
  });

  app.post('/api/assets/save-static', (req, res) => {
    try {
      const { category, slug, base64Png, sourceAssetUrl } = req.body ?? {};
      if (!slug || (!base64Png && !sourceAssetUrl)) {
        res.status(400).json({ error: 'Slug en PNG-data of previewUrl zijn verplicht.' });
        return;
      }
      const saved = saveStaticAsset({
        category: category || 'misc',
        slug,
        base64Png,
        sourceAssetUrl,
      });
      res.json(saved);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Opslaan mislukt.' });
    }
  });

  app.post('/api/assets/save-animation', (req, res) => {
    try {
      const { category, slug, base64SheetPng, sourceAssetUrl, atlas } = req.body ?? {};
      if (!slug || (!base64SheetPng && !sourceAssetUrl) || !atlas) {
        res.status(400).json({ error: 'Slug, sprite sheet en atlas metadata zijn verplicht.' });
        return;
      }
      const saved = saveAnimatedAsset({
        category: category || 'rigs',
        slug,
        base64SheetPng,
        sourceAssetUrl,
        atlas,
      });
      res.json(saved);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Animatie opslaan mislukt.' });
    }
  });

  // Gemini Image Generation Jobs:
  // - On long-running Node servers: returns 202 immediately + polls compact status JSON.
  // - On Vercel Serverless: awaits directly within the 60s function limit so Lambda doesn't freeze mid-job!
  app.post('/api/gemini/image-jobs', async (req, res) => {
    try {
      const { model, prompt, aspectRatio, imageSize, transparent, referenceBase64, referenceUrl, task } =
        req.body ?? {};
      if (!prompt && task !== 'UPSCALE') {
        res.status(400).json({ error: 'Prompt is verplicht.' });
        return;
      }

      pruneOldJobs();
      const jobId = `img_${crypto.randomBytes(8).toString('hex')}`;
      const job: ImageJobRecord = {
        jobId,
        status: 'pending',
        createdAt: Date.now(),
      };
      imageJobs.set(jobId, job);

      const executeJob = async () => {
        try {
          let resolvedRefBase64 = referenceBase64 as string | undefined;
          if (!resolvedRefBase64 && typeof referenceUrl === 'string' && referenceUrl.startsWith('/workspace-assets/')) {
            resolvedRefBase64 = readAssetUrlAsBase64(referenceUrl);
          }

          const result = await generateImageAsset({
            model: model || 'gemini-nano-banana-3',
            prompt: prompt || '',
            aspectRatio: aspectRatio || '1:1',
            imageSize: imageSize || '1K',
            transparent: Boolean(transparent),
            referenceBase64: resolvedRefBase64,
            task,
          });

          const savedPreview = savePreviewPng(jobId, result.base64);
          job.status = 'done';
          job.previewUrl = savedPreview.previewUrl;
          job.sizeBytes = savedPreview.sizeBytes;
          job.mimeType = result.mimeType || 'image/png';
          job.modelUsed = result.modelUsed;
          // On Vercel serverless, include inline dataUrl when under 3.1MB so cross-container fetches never 404
          if (IS_VERCEL && result.base64.length <= 3_200_000) {
            job.inlineDataUrl = `data:${job.mimeType};base64,${result.base64}`;
          }
        } catch (err: any) {
          job.status = 'error';
          job.error = err?.message || 'Afbeelding genereren via Gemini is mislukt.';
        }
      };

      if (IS_VERCEL) {
        await executeJob();
        if (job.status === 'error') {
          res.status(500).json({ error: job.error, jobId, status: 'error' });
          return;
        }
        res.status(200).json(job);
        return;
      }

      void executeJob();
      res.status(202).json({ jobId, status: 'pending' });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Kon generatietaak niet starten.' });
    }
  });

  app.get('/api/gemini/image-jobs/:jobId', (req, res) => {
    const job = imageJobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Generatietaak niet gevonden of verlopen.' });
      return;
    }
    res.json(job);
  });

  // Synchronous image endpoint (stores PNG on disk and returns previewUrl + Vercel inline fallback)
  app.post('/api/gemini/image', async (req, res) => {
    try {
      const { model, prompt, aspectRatio, imageSize, transparent, referenceBase64, referenceUrl, task } =
        req.body ?? {};
      if (!prompt && task !== 'UPSCALE') {
        res.status(400).json({ error: 'Prompt is verplicht.' });
        return;
      }
      let resolvedRefBase64 = referenceBase64 as string | undefined;
      if (!resolvedRefBase64 && typeof referenceUrl === 'string' && referenceUrl.startsWith('/workspace-assets/')) {
        resolvedRefBase64 = readAssetUrlAsBase64(referenceUrl);
      }
      const result = await generateImageAsset({
        model: model || 'gemini-nano-banana-3',
        prompt: prompt || '',
        aspectRatio: aspectRatio || '1:1',
        imageSize: imageSize || '1K',
        transparent: Boolean(transparent),
        referenceBase64: resolvedRefBase64,
        task,
      });
      const jobId = `img_${crypto.randomBytes(8).toString('hex')}`;
      const savedPreview = savePreviewPng(jobId, result.base64);
      res.json({
        previewUrl: savedPreview.previewUrl,
        inlineDataUrl:
          IS_VERCEL && result.base64.length <= 3_200_000
            ? `data:${result.mimeType || 'image/png'};base64,${result.base64}`
            : undefined,
        sizeBytes: savedPreview.sizeBytes,
        mimeType: result.mimeType,
        modelUsed: result.modelUsed,
      });
    } catch (err: any) {
      const status = err?.status || 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: err?.message || 'Afbeelding genereren via Gemini is mislukt.',
      });
    }
  });

  // Gemini Code Generation (SSE Streaming — prevents Vercel 504 FUNCTION_INVOCATION_TIMEOUT)
  app.post('/api/gemini/code-stream', async (req, res) => {
    const { model, phaseTitle, prompt } = req.body ?? {};
    if (!prompt) {
      res.status(400).json({ error: 'Opdracht prompt is verplicht.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        closed = true;
      }
    });

    const sendEvent = (event: string, data: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent('status', {
      message: `Verbinden met Gemini (${model || 'gemini-helium'})...`,
    });

    const heartbeat = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 3000);

    try {
      let lastSentChars = 0;
      const result = await streamWorkspaceCode({
        model: model || 'gemini-helium',
        phaseTitle: phaseTitle || 'Vrije Opdracht',
        prompt,
        onProgress: (charsReceived) => {
          if (charsReceived - lastSentChars >= 320 || lastSentChars === 0) {
            lastSentChars = charsReceived;
            sendEvent('progress', { chars: charsReceived });
          }
        },
      });
      clearInterval(heartbeat);
      sendEvent('result', result);
      res.end();
    } catch (err: any) {
      clearInterval(heartbeat);
      sendEvent('error', {
        error: err?.message || 'Code genereren via Gemini is mislukt.',
      });
      res.end();
    }
  });

  // Gemini Code Generation (JSON endpoint)
  app.post('/api/gemini/code', async (req, res) => {
    try {
      const { model, phaseTitle, prompt } = req.body ?? {};
      if (!prompt) {
        res.status(400).json({ error: 'Opdracht prompt is verplicht.' });
        return;
      }
      const result = await generateWorkspaceCode({
        model: model || 'gemini-helium',
        phaseTitle: phaseTitle || 'Vrije Opdracht',
        prompt,
      });
      res.json(result);
    } catch (err: any) {
      const status = err?.status || 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: err?.message || 'Code genereren via Gemini is mislukt.',
      });
    }
  });

  // Workspace Scaffold & File Explorer/Editor
  app.post('/api/workspace/scaffold', (_req, res) => {
    try {
      const written = scaffoldBaseProject();
      res.json({ written, tree: getWorkspaceTree() });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Scaffold mislukt.' });
    }
  });

  app.get('/api/workspace/tree', (_req, res) => {
    try {
      res.json({ tree: getWorkspaceTree() });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Kon workspace niet lezen.' });
    }
  });

  app.get('/api/workspace/file', (req, res) => {
    try {
      const relPath = String(req.query.path || '');
      const content = readWorkspaceFile(relPath);
      res.json({ path: relPath, content });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Bestand kon niet worden geopend.' });
    }
  });

  app.put('/api/workspace/file', (req, res) => {
    try {
      const { path: relPath, content } = req.body ?? {};
      if (!relPath || typeof content !== 'string') {
        res.status(400).json({ error: 'Bestandspad en inhoud zijn verplicht.' });
        return;
      }
      writeWorkspaceFile(relPath, content);
      res.json({ ok: true, path: relPath });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Bestand kon niet worden opgeslagen.' });
    }
  });

  // Whitelisted Build Runner (SSE Streaming Console)
  app.get('/api/build/commands', (_req, res) => {
    const list = Object.entries(BUILD_COMMANDS).map(([key, spec]) => ({
      key,
      label: spec.label,
    }));
    res.json({ commands: list, runtime: IS_VERCEL ? 'vercel' : 'node' });
  });

  app.get('/api/build/run/:command', async (req, res) => {
    const commandKey = req.params.command as BuildCommandKey;
    if (!(commandKey in BUILD_COMMANDS)) {
      res.status(400).json({ error: `Commando '${commandKey}' staat niet op de whitelist.` });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (type: string, data: unknown) => {
      res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const { exitCode } = await runWhitelistedBuildCommand(commandKey, (chunk) => {
        sendEvent('log', { text: chunk });
      });
      sendEvent('done', { exitCode });
    } catch (err: any) {
      sendEvent('log', { text: `[FOUT] ${err?.message || 'Onbekende fout'}\n` });
      sendEvent('done', { exitCode: 1 });
    } finally {
      res.end();
    }
  });

  // Direct macOS .app Bundle Download (works identically on Vercel Serverless & local Express!)
  const handleMacOsAppExport = (req: express.Request, res: express.Response) => {
    try {
      const bodyConfig =
        req.body && typeof req.body === 'object' && req.body.config?.global && Array.isArray(req.body.config?.miners)
          ? req.body.config
          : null;
      const config = bodyConfig || readGameConfig();
      const diskManifest = rebuildAssetManifest();
      const diskAssetFiles = collectWorkspaceAssetBuffers();
      const { manifest, assetFiles } = mergeClientAssetsForMacOsBundle(
        diskManifest,
        diskAssetFiles,
        req.body?.clientAssets
      );
      const workspaceTextFiles = collectWorkspaceSourceFiles();

      const bundle = buildMacOsAppZip({
        config,
        manifest,
        assetFiles,
        workspaceTextFiles,
        appVersion: '1.0.0',
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${bundle.filename}"`);
      res.setHeader('X-HashDesk-Assets-Count', String(bundle.includedAssetsCount));
      res.setHeader('X-HashDesk-Entries-Count', String(bundle.entriesCount));
      res.setHeader('Content-Length', String(bundle.zipBuffer.length));
      res.send(bundle.zipBuffer);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Kon macOS .app pakket niet genereren.' });
    }
  };

  app.get('/api/export/macos-app', handleMacOsAppExport);
  app.post('/api/export/macos-app', handleMacOsAppExport);

  // GitHub Actions macOS Flutter Universal Binary workflow download
  app.get('/api/export/github-workflow', (_req, res) => {
    const yaml = generateGitHubMacOsWorkflow();
    res.setHeader('Content-Type', 'text/yaml; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="build-macos-app.yml"');
    res.send(yaml);
  });

  // Export standalone zero-dependency macOS suite files (server.mjs & public/index.html)
  app.get('/api/export/standalone/:file', (req, res) => {
    const file = req.params.file;
    const map: Record<string, { abs: string; downloadName: string; mime: string }> = {
      'server.mjs': {
        abs: path.resolve(process.cwd(), 'server.mjs'),
        downloadName: 'server.mjs',
        mime: 'application/javascript; charset=utf-8',
      },
      'index.html': {
        abs: path.resolve(process.cwd(), 'public/index.html'),
        downloadName: 'index.html',
        mime: 'text/html; charset=utf-8',
      },
    };
    const target = map[file];
    if (!target || !fs.existsSync(target.abs)) {
      res.status(404).json({ error: 'Standalone bestand nog niet aanwezig.' });
      return;
    }
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${target.downloadName}"`);
    }
    res.setHeader('Content-Type', target.mime);
    res.send(fs.readFileSync(target.abs, 'utf-8'));
  });

  // Ensure any unknown /api/* route or body-parser error always responds with JSON (never HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route niet gevonden.' });
  });

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api/')) {
      const status = err?.status || err?.statusCode || 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: err?.message || 'Interne API-fout.',
      });
      return;
    }
    next(err);
  });

  return app;
}
