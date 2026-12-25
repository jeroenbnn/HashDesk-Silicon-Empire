import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  BUILD_COMMANDS,
  WORKSPACE_ROOT,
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
} from './src/server/workspaceManager';
import { generateImageAsset, generateWorkspaceCode } from './src/server/geminiService';

interface ImageJobRecord {
  jobId: string;
  status: 'pending' | 'done' | 'error';
  createdAt: number;
  previewUrl?: string;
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

async function startServer() {
  ensureWorkspaceInitialized();

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '50mb' }));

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

  // Async Gemini Image Generation Jobs (immune to reverse-proxy timeouts & large JSON payload limits)
  app.post('/api/gemini/image-jobs', (req, res) => {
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

      // Run Gemini generation asynchronously and save PNG straight to disk
      (async () => {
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
        } catch (err: any) {
          job.status = 'error';
          job.error = err?.message || 'Afbeelding genereren via Gemini is mislukt.';
        }
      })();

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

  // Synchronous fallback endpoint (also stores PNG on disk and returns compact previewUrl JSON)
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

  // Gemini Code Generation (automatically injects GAME_BIBLE.md + game_config.json + manifest + file tree)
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
    res.json({ commands: list });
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

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HashDesk Studio server draait op http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server opstartfout:', err);
  process.exit(1);
});
