import { GoogleGenAI, HarmBlockThreshold, HarmCategory, type Content, type SafetySetting } from '@google/genai';

export type SafetyMode = 'off' | 'low' | 'medium';

export interface GeminiModelInfo {
  id: string;
  displayName: string;
  description: string;
  inputTokenLimit: number;
  outputTokenLimit: number;
}

export const FALLBACK_GEMINI_MODELS: GeminiModelInfo[] = [
  {
    id: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash',
    description: 'Fast, balanced model ideal for responsive multi-turn roleplay.',
    inputTokenLimit: 1048576,
    outputTokenLimit: 65536,
  },
  {
    id: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    description: 'Deep reasoning & rich prose for intricate long-form roleplay.',
    inputTokenLimit: 1048576,
    outputTokenLimit: 65536,
  },
  {
    id: 'gemini-2.5-flash-lite',
    displayName: 'Gemini 2.5 Flash-Lite',
    description: 'Ultra-fast, lightweight Gemini model with generous free-tier limits.',
    inputTokenLimit: 1048576,
    outputTokenLimit: 65536,
  },
];

export function buildSafetySettings(mode: SafetyMode): SafetySetting[] {
  const threshold =
    mode === 'off'
      ? HarmBlockThreshold.BLOCK_NONE
      : mode === 'low'
        ? HarmBlockThreshold.BLOCK_ONLY_HIGH
        : HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE;

  return [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold },
    { category: HarmCategory.HARM_CATEGORY_CIVIC_INTEGRITY, threshold },
  ];
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  const cleaned = apiKey.trim();
  if (!cleaned) {
    throw new Error('Gemini API key is not configured. Add your Google AI Studio key in Settings.');
  }
  return new GoogleGenAI({ apiKey: cleaned });
}

export async function listGeminiModels(apiKey: string): Promise<GeminiModelInfo[]> {
  const ai = createGeminiClient(apiKey);
  const pager = await ai.models.list({ config: { pageSize: 100 } });
  const collected: GeminiModelInfo[] = [];

  for await (const m of pager) {
    const rawName = m.name ?? '';
    const id = rawName.replace(/^models\//, '');
    if (!id.toLowerCase().includes('gemini')) continue;
    if (
      Array.isArray(m.supportedActions) &&
      !m.supportedActions.includes('generateContent')
    ) {
      continue;
    }
    if (/embedding|imagen|veo|aqa|tts|native-audio/i.test(id)) continue;

    collected.push({
      id,
      displayName: m.displayName || id,
      description: m.description || '',
      inputTokenLimit: m.inputTokenLimit ?? 1048576,
      outputTokenLimit: m.outputTokenLimit ?? 8192,
    });
  }

  return collected.length > 0 ? collected : FALLBACK_GEMINI_MODELS;
}

export interface StreamGenerateOptions {
  apiKey: string;
  model: string;
  systemInstruction: string;
  contents: Content[];
  temperature: number;
  topP: number;
  topK: number;
  maxOutputTokens: number;
  thinkingBudget: number;
  safetyMode: SafetyMode;
  signal?: AbortSignal;
  onChunk: (textDelta: string) => void;
}

export async function streamGeminiResponse(opts: StreamGenerateOptions): Promise<{
  fullText: string;
  promptTokens?: number;
  candidateTokens?: number;
}> {
  const ai = createGeminiClient(opts.apiKey);

  const config: Record<string, unknown> = {
    systemInstruction: opts.systemInstruction || undefined,
    temperature: opts.temperature,
    topP: opts.topP,
    topK: opts.topK,
    maxOutputTokens: opts.maxOutputTokens,
    safetySettings: buildSafetySettings(opts.safetyMode),
  };

  if (opts.thinkingBudget >= 0) {
    config.thinkingConfig = { thinkingBudget: opts.thinkingBudget };
  }

  const stream = await ai.models.generateContentStream({
    model: opts.model,
    contents: opts.contents,
    config,
  });

  let fullText = '';
  let promptTokens: number | undefined;
  let candidateTokens: number | undefined;

  for await (const chunk of stream) {
    if (opts.signal?.aborted) {
      break;
    }
    const delta = chunk.text ?? '';
    if (delta) {
      fullText += delta;
      opts.onChunk(delta);
    }
    if (chunk.usageMetadata) {
      promptTokens = chunk.usageMetadata.promptTokenCount ?? promptTokens;
      candidateTokens = chunk.usageMetadata.candidatesTokenCount ?? candidateTokens;
    }
  }

  return { fullText, promptTokens, candidateTokens };
}

export async function countGeminiTokens(
  apiKey: string,
  model: string,
  systemInstruction: string,
  contents: Content[]
): Promise<number | null> {
  if (!apiKey.trim()) return null;
  try {
    const ai = createGeminiClient(apiKey);
    const res = await ai.models.countTokens({
      model,
      contents,
      config: systemInstruction ? { systemInstruction } : undefined,
    });
    return res.totalTokens ?? null;
  } catch {
    return null;
  }
}

export async function generateStructuredJson<T>(opts: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  responseSchema: unknown;
  safetyMode: SafetyMode;
}): Promise<T> {
  const ai = createGeminiClient(opts.apiKey);
  const res = await ai.models.generateContent({
    model: opts.model,
    contents: [{ role: 'user', parts: [{ text: opts.userPrompt }] }],
    config: {
      systemInstruction: opts.systemInstruction,
      temperature: 0.25,
      responseMimeType: 'application/json',
      responseSchema: opts.responseSchema as never,
      safetySettings: buildSafetySettings(opts.safetyMode),
    },
  });

  const text = res.text ?? '';
  if (!text.trim()) {
    throw new Error('Gemini returned an empty structured response.');
  }
  return JSON.parse(text) as T;
}

export async function pickNextGroupSpeaker(opts: {
  apiKey: string;
  model: string;
  participants: Array<{ id: string; name: string; description: string; talkativeness: number }>;
  narratorEnabled: boolean;
  recentTranscript: string;
  lastSpeakerName: string;
  safetyMode: SafetyMode;
}): Promise<{ speakerType: 'character' | 'narrator'; characterId?: string; reason: string }> {
  const ai = createGeminiClient(opts.apiKey);
  const choices = opts.participants.map((p) => `- ${p.name} (id: ${p.id}): ${p.description.slice(0, 180)}`).join('\n');
  const prompt = `Decide who should speak NEXT in this group roleplay scene.
Available characters:
${choices}
${opts.narratorEnabled ? '- Narrator (id: NARRATOR): Scene narration, atmosphere, world events, pacing.' : ''}

Last speaker: ${opts.lastSpeakerName || 'None'}
Recent exchange:
${opts.recentTranscript}

Respond ONLY with JSON: {"speakerId": "<exact id or NARRATOR>", "reason": "<short reason>"}`;

  try {
    const res = await ai.models.generateContent({
      model: opts.model,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        temperature: 0.3,
        responseMimeType: 'application/json',
        safetySettings: buildSafetySettings(opts.safetyMode),
      },
    });
    const parsed = JSON.parse(res.text ?? '{}') as { speakerId?: string; reason?: string };
    if (opts.narratorEnabled && parsed.speakerId === 'NARRATOR') {
      return { speakerType: 'narrator', reason: parsed.reason ?? 'Scene pacing' };
    }
    const found = opts.participants.find((p) => p.id === parsed.speakerId);
    if (found) {
      return { speakerType: 'character', characterId: found.id, reason: parsed.reason ?? 'Contextual fit' };
    }
  } catch {
    // Fall back deterministically below
  }

  const fallback =
    opts.participants.find((p) => p.name !== opts.lastSpeakerName) ?? opts.participants[0];
  return {
    speakerType: 'character',
    characterId: fallback?.id,
    reason: 'Fallback rotation',
  };
}
