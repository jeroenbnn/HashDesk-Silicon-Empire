import { GoogleGenAI } from '@google/genai';
import {
  parseCodeBuilderJson,
  type GeneratedCodeFile,
} from '../lib/buildPhases.js';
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

function buildCompactSystemContext(): string {
  const gameBible = readGameBible();
  const gameConfig = readGameConfig();
  const manifest = rebuildAssetManifest();
  const existingFiles = listAllWorkspaceFiles();

  const compactMiners = (gameConfig.miners || []).map((m) => ({
    id: m.id,
    name: m.name,
    tier: m.tier,
    hashrateHS: m.hashrateHS,
    costHC: m.costHC,
    heatPerSec: m.heatPerSec,
    assetSlug: m.assetSlug,
  }));

  const compactShortlinks = (gameConfig.shortlinks || []).map((s) => ({
    id: s.id,
    name: s.name,
    rewardSats: s.rewardSats,
    rewardHC: s.rewardHC,
    minCompletionSeconds: s.minCompletionSeconds,
    platforms: s.platforms,
  }));

  const compactAssets = {
    images: manifest.images.map((i) => `${i.category}/${i.name}`),
    animations: manifest.animations.map((a) => ({
      name: a.name,
      category: a.category,
      frames: a.atlas.frameCount,
      fps: a.atlas.fps,
    })),
  };

  return `Je bent een Senior Principal Software Architect voor "HashDesk: Silicon Empire".
Volg strikt de GAME BIBLE, game_config.json en het asset manifest.
Schrijf directe, beknopte, productierijpe broncode (geen lange commentaarblokken, geen TODO-placeholders).
Alle bestandspaden zijn relatief binnen workspace/ (bijv. "backend/prisma/schema.prisma").

=== GAME BIBLE ===
${gameBible}

=== CONFIG SUMMARY ===
${JSON.stringify({ global: gameConfig.global, treasury: gameConfig.treasury, miners: compactMiners, shortlinks: compactShortlinks })}

=== ASSETS ===
${JSON.stringify(compactAssets)}

=== EXISTING FILES ===
${existingFiles.slice(0, 60).join(', ') || '(leeg)'}`;
}

const CODE_RESPONSE_SCHEMA = {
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
};

function getFastThinkingLevel(modelId: string): 'minimal' | 'low' {
  // Per Gemini API guide: "minimal" is supported on gemini-helium; "low" on gemini-4-*
  return modelId === 'gemini-helium' ? 'minimal' : 'low';
}

export interface CodeGenerationResult {
  summary: string;
  writtenFiles: string[];
  files: GeneratedCodeFile[];
  modelUsed: string;
}

export async function streamWorkspaceCode(params: {
  model: string;
  phaseTitle: string;
  prompt: string;
  onProgress?: (charsReceived: number) => void;
}): Promise<CodeGenerationResult> {
  const { ai } = createClients();
  const modelId = normalizeCodeModel(params.model);
  const systemInstruction = buildCompactSystemContext();
  const userInput = `Bouwfase: ${params.phaseTitle}\n\nOpdracht:\n${params.prompt}\n\nLever UITSLUITEND geldig JSON terug met { "summary": string, "files": [{ "path": string, "content": string }] }. Schrijf elk bestand volledig en werkend maar beknopt (max ~120 regels per bestand, geen overbodige boilerplate) zodat de stream snel afrondt.`;

  let rawText = '';
  let modelUsed = modelId;

  try {
    const stream = await (ai.interactions.create as (req: unknown) => Promise<AsyncIterable<any>>)({
      model: modelId,
      system_instruction: systemInstruction,
      input: userInput,
      generation_config: {
        thinking_level: getFastThinkingLevel(modelId),
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: CODE_RESPONSE_SCHEMA,
      },
      stream: true,
      store: false,
    });

    for await (const event of stream) {
      if (event?.event_type === 'step.delta' && event?.delta?.type === 'text' && event.delta.text) {
        rawText += event.delta.text;
        params.onProgress?.(rawText.length);
      } else if (event?.event_type === 'interaction.completed' && !rawText && event?.interaction?.output_text) {
        rawText = String(event.interaction.output_text);
        params.onProgress?.(rawText.length);
      }
    }
  } catch (primaryErr: any) {
    const msg = String(primaryErr?.message || '');
    const status = Number(primaryErr?.status || primaryErr?.statusCode || 0);
    const shouldFallback =
      status === 404 ||
      status === 400 ||
      /not found|not supported|unknown model|interactions|thinking_level/i.test(msg);

    if (!shouldFallback) {
      throw primaryErr;
    }

    // Fallback for external Vercel API keys that use standard Gemini 2.5 Flash generateContentStream
    const fallbackModels = ['gemini-2.5-flash', 'gemini-3-flash-preview'];
    let lastFallbackErr: unknown = primaryErr;
    let succeeded = false;

    for (const fbModel of fallbackModels) {
      try {
        rawText = '';
        const streamRes = await ai.models.generateContentStream({
          model: fbModel,
          contents: userInput,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingBudget: 0 },
          },
        });
        for await (const chunk of streamRes) {
          const textPart = chunk?.text ?? '';
          if (textPart) {
            rawText += textPart;
            params.onProgress?.(rawText.length);
          }
        }
        if (rawText.trim()) {
          modelUsed = fbModel;
          succeeded = true;
          break;
        }
      } catch (fbErr) {
        lastFallbackErr = fbErr;
      }
    }

    if (!succeeded) {
      throw lastFallbackErr instanceof Error
        ? lastFallbackErr
        : new Error('Code genereren via Gemini is mislukt.');
    }
  }

  const parsed = parseCodeBuilderJson(rawText);
  const writtenFiles: string[] = [];
  for (const file of parsed.files) {
    writeWorkspaceFile(file.path, file.content);
    writtenFiles.push(file.path);
  }

  return {
    summary:
      parsed.summary || `${writtenFiles.length} bestanden gegenereerd en opgeslagen in workspace/.`,
    writtenFiles,
    files: parsed.files,
    modelUsed,
  };
}

export async function generateWorkspaceCode(params: {
  model: string;
  phaseTitle: string;
  prompt: string;
}): Promise<CodeGenerationResult> {
  return streamWorkspaceCode(params);
}
