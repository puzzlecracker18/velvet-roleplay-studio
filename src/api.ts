import type {
  AmbientAsset,
  AppSettings,
  BackgroundAsset,
  BrutalMemoryPart,
  Character,
  CharacterVoiceProfile,
  ChatDetail,
  ChatSummary,
  GeminiModelInfo,
  Lorebook,
  MemoryStatus,
  Message,
  Persona,
  PromptPreview,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // ignore non-json error
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (body: Record<string, unknown>) =>
    request<{ ok: boolean; hasApiKey: boolean; apiKeyMasked: string; sillytavernExists: boolean }>(
      '/api/settings',
      { method: 'PUT', body: JSON.stringify(body) }
    ),
  testGemini: (apiKey?: string) =>
    request<{ ok: boolean; modelCount: number; models: GeminiModelInfo[] }>(
      '/api/settings/test-gemini',
      { method: 'POST', body: JSON.stringify({ apiKey }) }
    ),
  getModels: () => request<{ live: boolean; models: GeminiModelInfo[] }>('/api/settings/models'),
  importSillyTavern: (path?: string) =>
    request<{
      ok: boolean;
      report: {
        charactersImported: number;
        charactersSkipped: number;
        lorebooksImported: number;
        backgroundsCopied: number;
        ambientCopied: number;
        errors: string[];
      };
    }>('/api/settings/import-sillytavern', {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),

  getCharacters: () => request<Character[]>('/api/characters'),
  createCharacter: (body: Partial<Character>) =>
    request<Character>('/api/characters', { method: 'POST', body: JSON.stringify(body) }),
  updateCharacter: (id: string, body: Partial<Character>) =>
    request<Character>(`/api/characters/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteCharacter: (id: string) =>
    request<{ ok: boolean }>(`/api/characters/${id}`, { method: 'DELETE' }),
  importCharacterFile: (file: File) => {
    const fd = new FormData();
    fd.append('card', file);
    return request<Character>('/api/characters/import', { method: 'POST', body: fd });
  },
  uploadCharacterAvatar: (id: string, file: File) => {
    const fd = new FormData();
    fd.append('avatar', file);
    return request<{ avatar_url: string }>(`/api/characters/${id}/avatar`, {
      method: 'POST',
      body: fd,
    });
  },

  getPersonas: () => request<Persona[]>('/api/personas'),
  createPersona: (body: Partial<Persona>) =>
    request<Persona>('/api/personas', { method: 'POST', body: JSON.stringify(body) }),
  updatePersona: (id: string, body: Partial<Persona>) =>
    request<Persona>(`/api/personas/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deletePersona: (id: string) =>
    request<{ ok: boolean }>(`/api/personas/${id}`, { method: 'DELETE' }),

  getLorebooks: () => request<Lorebook[]>('/api/lorebooks'),
  createLorebook: (body: { name: string; description?: string; is_global?: boolean }) =>
    request<Lorebook>('/api/lorebooks', { method: 'POST', body: JSON.stringify(body) }),
  updateLorebook: (id: string, body: { name?: string; description?: string; is_global?: boolean }) =>
    request<{ ok: boolean }>(`/api/lorebooks/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteLorebook: (id: string) =>
    request<{ ok: boolean }>(`/api/lorebooks/${id}`, { method: 'DELETE' }),
  importLorebookFile: (file: File) => {
    const fd = new FormData();
    fd.append('lorebook', file);
    return request<{ id: string; name: string; entryCount: number }>('/api/lorebooks/import', {
      method: 'POST',
      body: fd,
    });
  },
  createLoreEntry: (bookId: string, body: Record<string, unknown>) =>
    request<Lorebook['entries'][number]>(`/api/lorebooks/${bookId}/entries`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateLoreEntry: (entryId: string, body: Record<string, unknown>) =>
    request<Lorebook['entries'][number]>(`/api/lorebooks/entries/${entryId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteLoreEntry: (entryId: string) =>
    request<{ ok: boolean }>(`/api/lorebooks/entries/${entryId}`, { method: 'DELETE' }),

  getBackgrounds: () => request<BackgroundAsset[]>('/api/assets/backgrounds'),
  getAmbientTracks: () => request<AmbientAsset[]>('/api/assets/ambient'),
  uploadBackground: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<BackgroundAsset>('/api/assets/backgrounds/upload', { method: 'POST', body: fd });
  },
  uploadAmbient: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<AmbientAsset>('/api/assets/ambient/upload', { method: 'POST', body: fd });
  },

  getChats: () => request<ChatSummary[]>('/api/chats'),
  createChat: (body: {
    characterIds: string[];
    title?: string;
    personaId?: string;
    isGroup?: boolean;
    narratorEnabled?: boolean;
    backgroundUrl?: string;
    ambientUrl?: string;
  }) => request<ChatDetail>('/api/chats', { method: 'POST', body: JSON.stringify(body) }),
  getChat: (id: string) => request<ChatDetail>(`/api/chats/${id}`),
  updateChat: (id: string, body: Record<string, unknown>) =>
    request<ChatDetail>(`/api/chats/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteChat: (id: string) => request<{ ok: boolean }>(`/api/chats/${id}`, { method: 'DELETE' }),
  branchChat: (id: string, messageId?: string, title?: string) =>
    request<ChatDetail>(`/api/chats/${id}/branch`, {
      method: 'POST',
      body: JSON.stringify({ messageId, title }),
    }),

  updateMessage: (chatId: string, messageId: string, body: { content?: string; active_swipe?: number }) =>
    request<{ message: Message; memoryStatus: MemoryStatus }>(
      `/api/chats/${chatId}/messages/${messageId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),
  deleteMessage: (chatId: string, messageId: string, truncate = false) =>
    request<{ ok: boolean; memoryStatus: MemoryStatus }>(
      `/api/chats/${chatId}/messages/${messageId}${truncate ? '?truncate=1' : ''}`,
      { method: 'DELETE' }
    ),

  getPromptPreview: (chatId: string, live = false) =>
    request<PromptPreview>(`/api/chats/${chatId}/prompt-preview${live ? '?live=1' : ''}`),

  compressBrutalMemory: (chatId: string) =>
    request<{
      triggered: boolean;
      part?: BrutalMemoryPart;
      voiceProfiles?: CharacterVoiceProfile[];
      memoryStatus: MemoryStatus;
    }>(`/api/chats/${chatId}/brutal-memory/compress`, { method: 'POST' }),
  updateBrutalPart: (
    chatId: string,
    partId: string,
    body: { summary_text?: string; is_locked?: boolean }
  ) =>
    request<{ part: BrutalMemoryPart; memoryStatus: MemoryStatus }>(
      `/api/chats/${chatId}/brutal-memory/parts/${partId}`,
      { method: 'PUT', body: JSON.stringify(body) }
    ),
  deleteBrutalPart: (chatId: string, partId: string) =>
    request<{ ok: boolean; memoryStatus: MemoryStatus }>(
      `/api/chats/${chatId}/brutal-memory/parts/${partId}`,
      { method: 'DELETE' }
    ),

  createVoiceProfile: (chatId: string, body: Partial<CharacterVoiceProfile>) =>
    request<CharacterVoiceProfile>(`/api/chats/${chatId}/voice-profiles`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateVoiceProfile: (chatId: string, profileId: string, body: Partial<CharacterVoiceProfile>) =>
    request<CharacterVoiceProfile>(`/api/chats/${chatId}/voice-profiles/${profileId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteVoiceProfile: (chatId: string, profileId: string) =>
    request<{ ok: boolean }>(`/api/chats/${chatId}/voice-profiles/${profileId}`, {
      method: 'DELETE',
    }),
};

export interface StreamHandlers {
  onStatus?: (data: { phase: string; speakerName?: string }) => void;
  onUserMessage?: (msg: Message) => void;
  onBrutalMemory?: (data: {
    part: BrutalMemoryPart;
    voiceProfiles?: CharacterVoiceProfile[];
    memoryStatus: MemoryStatus;
  }) => void;
  onAssistantStart?: (data: {
    messageId: string;
    role: 'assistant' | 'narrator';
    character_id: string | null;
    speaker_name: string;
    swipeIndex: number;
    prefixText?: string;
  }) => void;
  onDelta?: (text: string) => void;
  onDone?: (data: {
    message: Message;
    memoryStatus: MemoryStatus;
    triggeredLoreEntries: Array<{ id: string; comment: string; lorebookName: string; keys: string[] }>;
  }) => void;
  onError?: (error: string) => void;
}

export async function streamGenerate(
  chatId: string,
  body: {
    mode: 'send' | 'regenerate' | 'continue' | 'group_next';
    userText?: string;
    isOoc?: boolean;
    targetMessageId?: string;
    speakerType?: 'character' | 'narrator';
    targetCharacterId?: string | null;
  },
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`/api/chats/${chatId}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    let msg = `Stream failed (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson.error) msg = errJson.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatch = (eventName: string, rawData: string) => {
    try {
      const parsed = JSON.parse(rawData);
      if (eventName === 'status') handlers.onStatus?.(parsed);
      else if (eventName === 'user_message') handlers.onUserMessage?.(parsed);
      else if (eventName === 'brutal_memory') handlers.onBrutalMemory?.(parsed);
      else if (eventName === 'assistant_start') handlers.onAssistantStart?.(parsed);
      else if (eventName === 'delta') handlers.onDelta?.(parsed.text ?? '');
      else if (eventName === 'done') handlers.onDone?.(parsed);
      else if (eventName === 'error') handlers.onError?.(parsed.error ?? 'Unknown stream error');
    } catch {
      // ignore partial JSON
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      const lines = frame.split('\n');
      let eventName = 'message';
      let dataPayload = '';
      for (const line of lines) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataPayload += line.slice(5).trim();
      }
      if (dataPayload) dispatch(eventName, dataPayload);
    }
  }
}
