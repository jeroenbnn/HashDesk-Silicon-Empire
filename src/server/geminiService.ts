import { GoogleGenAI } from '@google/genai';
import {
  listAllWorkspaceFiles,
  readGameBible,
  readGameConfig,
  rebuildAssetManifest,
  writeWorkspaceFile,
} from './workspaceManager.js';

function createClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is niet geconfigureerd op de server. Stel de sleutel in via Settings > Secrets.'
    );
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 300_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
  const imageBetaAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 300_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
  return { ai, imageBetaAi };
}

function normalizeImageModel(model: string): string {
  switch (model) {
    case 'gemini-nano-banana-3':
      return 'gemini-nano-banana-3';
    case 'gemini-3-pro-image':
      return 'gemini-3-pro-image';
    case 'gemini-3.1-flash-image':
    case 'gemini-3.1-flash-lite-image':
      return 'gemini-3.1-flash-lite-image';
    default:
      return 'gemini-nano-banana-3';
  }
}

function normalizeCodeModel(model: string): string {
  switch (model) {
    case 'gemini-4-argon':
      return 'gemini-4-argon';
    case 'gemini-4-hydrogen':
      return 'gemini-4-hydrogen';
    case 'gemini-4-neon':
      return 'gemini-4-neon';
    case 'gemini-3.1-pro-preview':
      return 'gemini-3.1-pro-preview';
    case 'gemini-3.8-flash':
    case 'gemini-helium':
      return 'gemini-helium';
    default:
      return 'gemini-helium';
  }
}

export async function generateImageAsset(params: {
  model: string;
  prompt: string;
  aspectRatio: string;
  imageSize: '1K' | '2K' | '4K';
  transparent: boolean;
  referenceBase64?: string;
  task?: 'UPSCALE';
}): Promise<{ base64: string; mimeType: string; modelUsed: string }> {
  const { ai, imageBetaAi } = createClients();
  const modelId = normalizeImageModel(params.model);
  const isNanoBanana3 = modelId === 'gemini-nano-banana-3';

  const inputBlocks: Array<Record<string, unknown>> = [];
  if (params.referenceBase64) {
    const cleanRef = params.referenceBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    inputBlocks.push({
      type: 'image',
      mime_type: 'image/png',
      data: cleanRef,
    });
  }

  // Upscale task on gemini-nano-banana-3 takes ONLY image block(s) and no text block
  if (isNanoBanana3 && params.task === 'UPSCALE' && params.referenceBase64) {
    const interaction = await (imageBetaAi.interactions.create as (req: unknown) => Promise<any>)({
      model: 'gemini-nano-banana-3',
      input: inputBlocks,
      generation_config: {
        image_config: {
          task: 'upscale',
        },
      },
      response_format: {
        type: 'image',
        image_size: params.imageSize === '1K' ? '2K' : params.imageSize,
      },
      store: false,
    });

    const img = extractImageFromInteraction(interaction);
    return { ...img, modelUsed: modelId };
  }

  inputBlocks.push({
    type: 'text',
    text: params.prompt,
  });

  if (isNanoBanana3) {
    const responseFormat: Record<string, unknown> = {
      type: 'image',
      aspect_ratio: params.aspectRatio || '1:1',
      image_size: params.imageSize || '1K',
      mime_type: 'image/png',
    };
    if (params.transparent) {
      responseFormat.background = 'transparent';
    }

    try {
      const interaction = await (imageBetaAi.interactions.create as (req: unknown) => Promise<any>)({
        model: 'gemini-nano-banana-3',
        input: inputBlocks.length === 1 ? params.prompt : inputBlocks,
        response_format: responseFormat,
        store: false,
      });

      const img = extractImageFromInteraction(interaction);
      return { ...img, modelUsed: modelId };
    } catch (primaryErr: any) {
      const msg = String(primaryErr?.message || '');
      const status = Number(primaryErr?.status || primaryErr?.statusCode || 0);
      const isModelUnavailable =
        status === 404 ||
        status === 400 ||
        /not found|not supported|unknown model|interactions/i.test(msg);
      if (!isModelUnavailable) {
        throw primaryErr;
      }
      // Graceful fallback for external Vercel API keys without gemini-nano-banana-3 interactions access
      return generateImageViaGenerateContentFallback(ai, params);
    }
  }

  // gemini-3.1-flash-lite-image / gemini-3-pro-image (no background or task fields)
  const fallbackRatio =
    params.aspectRatio === '4:1' || params.aspectRatio === '8:1'
      ? '21:9'
      : params.aspectRatio || '1:1';

  const responseFormat: Record<string, unknown> = {
    type: 'image',
    aspect_ratio: fallbackRatio,
  };
  if (modelId === 'gemini-3-pro-image') {
    responseFormat.image_size = params.imageSize || '1K';
  }

  try {
    const interaction = await (ai.interactions.create as (req: unknown) => Promise<any>)({
      model: modelId,
      input: inputBlocks.length === 1 ? params.prompt : inputBlocks,
      response_format: responseFormat,
      store: false,
    });

    const img = extractImageFromInteraction(interaction);
    return { ...img, modelUsed: modelId };
  } catch (err: any) {
    const msg = String(err?.message || '');
    const status = Number(err?.status || err?.statusCode || 0);
    if (status === 404 || status === 400 || /not found|not supported|interactions/i.test(msg)) {
      return generateImageViaGenerateContentFallback(ai, params);
    }
    throw err;
  }
}

async function generateImageViaGenerateContentFallback(
  ai: GoogleGenAI,
  params: {
    prompt: string;
    aspectRatio: string;
    referenceBase64?: string;
  }
): Promise<{ base64: string; mimeType: string; modelUsed: string }> {
  const parts: Array<Record<string, unknown>> = [];
  if (params.referenceBase64) {
    const cleanRef = params.referenceBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    parts.push({
      inlineData: {
        mimeType: 'image/png',
        data: cleanRef,
      },
    });
  }
  parts.push({ text: params.prompt });

  const fallbackModels = ['gemini-2.5-flash-image', 'gemini-3.1-flash-image-preview'];
  let lastError: unknown = null;

  for (const fbModel of fallbackModels) {
    try {
      const response = await ai.models.generateContent({
        model: fbModel,
        contents: [{ role: 'user', parts: parts as any }],
        config: {
          responseModalities: ['IMAGE'],
        },
      });
      const candidates = response.candidates ?? [];
      for (const cand of candidates) {
        for (const part of cand.content?.parts ?? []) {
          const inline = (part as any).inlineData;
          if (inline?.data) {
            return {
              base64: inline.data,
              mimeType: inline.mimeType || 'image/png',
              modelUsed: fbModel,
            };
          }
        }
      }
    } catch (fbErr) {
      lastError = fbErr;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Geen afbeelding ontvangen via Gemini image modellen.');
}

function extractImageFromInteraction(interaction: any): { base64: string; mimeType: string } {
  const direct = interaction?.output_image;
  if (direct?.data) {
    return { base64: direct.data, mimeType: direct.mime_type || 'image/png' };
  }
  for (const step of interaction?.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'image' && block.data) {
          return { base64: block.data, mimeType: block.mime_type || 'image/png' };
        }
      }
    }
  }
  throw new Error('Geen afbeelding ontvangen van Gemini API.');
}

export async function generateWorkspaceCode(params: {
  model: string;
  phaseTitle: string;
  prompt: string;
}): Promise<{
  summary: string;
  writtenFiles: string[];
  modelUsed: string;
}> {
  const { ai } = createClients();
  const modelId = normalizeCodeModel(params.model);

  const gameBible = readGameBible();
  const gameConfig = readGameConfig();
  const manifest = rebuildAssetManifest();
  const existingFiles = listAllWorkspaceFiles();

  const systemInstruction = `Je bent een Senior Principal Software Architect en Game Tools Engineer voor het cross-platform project "HashDesk: Silicon Empire".
Volg ALTIJD strikt de onderstaande GAME BIBLE, de centrale game_config.json, en het asset manifest.
Geef volledige, productierijpe broncode zonder TODO-placeholders of afkortingen.
Alle bestandspaden moeten relatief zijn binnen workspace/ (bijv. "backend/prisma/schema.prisma", "game-client/lib/game/hashdesk_game.dart").

=== WORKSPACE GAME BIBLE (shared/GAME_BIBLE.md) ===
${gameBible}

=== WORKSPACE ECONOMY CONFIG (shared/game_config.json) ===
${JSON.stringify(gameConfig, null, 2)}

=== ASSET MANIFEST (images & animations/*_atlas.json) ===
${JSON.stringify(manifest, null, 2)}

=== BESTAANDE WORKSPACE BESTANDEN ===
${existingFiles.join('\n') || '(leeg)'}`;

  const interaction = await (ai.interactions.create as (req: unknown) => Promise<any>)({
    model: modelId,
    system_instruction: systemInstruction,
    input: `Bouwfase: ${params.phaseTitle}\n\nOpdracht:\n${params.prompt}\n\nLever de bestanden terug als JSON met { "summary": string, "files": [{ "path": string, "content": string }] }.`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: 'Korte samenvatting van de gegenereerde code.' },
          files: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                path: { type: 'string', description: 'Relatief pad in workspace/' },
                content: { type: 'string', description: 'Volledige broncode van het bestand' },
              },
              required: ['path', 'content'],
            },
          },
        },
        required: ['summary', 'files'],
      },
    },
    store: false,
  });

  const rawText = interaction?.output_text?.trim();
  if (!rawText) {
    throw new Error('Lege respons ontvangen van Gemini Code Builder.');
  }

  let parsed: { summary?: string; files?: Array<{ path: string; content: string }> };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Ongeldige JSON ontvangen van Gemini Code Builder.');
  }

  const writtenFiles: string[] = [];
  for (const file of parsed.files ?? []) {
    if (file?.path && typeof file.content === 'string') {
      writeWorkspaceFile(file.path, file.content);
      writtenFiles.push(file.path);
    }
  }

  return {
    summary: parsed.summary || `${writtenFiles.length} bestanden gegenereerd en opgeslagen in workspace/.`,
    writtenFiles,
    modelUsed: modelId,
  };
}
