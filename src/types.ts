export interface MemoryStatus {
  thresholdTokens: number;
  keepRecentMessages: number;
  autoBrutalMemory: boolean;
  fixedPromptTokens: number;
  recentMessagesTokens: number;
  totalActiveTokens: number;
  remainingTokens: number;
  avgTokensPerMessage: number;
  messagesPendingUntilForgetting: number;
  unsummarizedMessageCount: number;
  totalMessageCount: number;
  partsCount: number;
  overflowMessageCount: number;
  shouldTriggerBrutalMemory: boolean;
  percentUsed: number;
}

export interface Character {
  id: string;
  name: string;
  avatar_url: string;
  description: string;
  personality: string;
  scenario: string;
  first_mes: string;
  alternate_greetings: string[];
  mes_example: string;
  system_prompt: string;
  post_history_instructions: string;
  creator_notes: string;
  tags: string[];
  talkativeness: number;
  embedded_lorebook_id: string | null;
  source_file?: string;
}

export interface Persona {
  id: string;
  name: string;
  avatar_url: string;
  description: string;
  is_default: number;
}

export interface LoreEntry {
  id: string;
  lorebook_id: string;
  keys: string[];
  secondary_keys: string[];
  comment: string;
  content: string;
  constant: boolean;
  selective: boolean;
  enabled: boolean;
  sort_order: number;
  case_sensitive: boolean;
  match_whole_words: boolean;
}

export interface Lorebook {
  id: string;
  name: string;
  description: string;
  is_global: boolean;
  entries: LoreEntry[];
}

export interface Message {
  id: string;
  chat_id: string;
  seq: number;
  role: 'user' | 'assistant' | 'narrator' | 'system';
  character_id: string | null;
  speaker_name: string;
  swipes: string[];
  active_swipe: number;
  is_ooc: boolean;
  summarized_in_part: number | null;
  token_count: number;
  created_at: number;
}

export interface TalkingPattern {
  characterName: string;
  speechStyle: string;
  verbalTics: string;
  formattingHabits: string;
  relationshipTone: string;
  signatureQuotes: string[];
}

export interface BrutalMemoryPart {
  id: string;
  chat_id: string;
  part_number: number;
  start_seq: number;
  end_seq: number;
  message_count: number;
  summary_text: string;
  talking_patterns: TalkingPattern[];
  is_locked: boolean;
  token_count: number;
  created_at: number;
}

export interface CharacterVoiceProfile {
  id: string;
  chat_id: string;
  character_id: string | null;
  character_name: string;
  speech_style: string;
  verbal_tics: string;
  formatting_habits: string;
  relationship_tone: string;
  signature_quotes: string[];
  is_locked: boolean;
  updated_at: number;
}

export interface Chat {
  id: string;
  title: string;
  is_group: boolean;
  narrator_enabled: boolean;
  group_turn_mode: 'auto' | 'round_robin' | 'manual';
  persona_id: string | null;
  background_url: string;
  background_blur: number;
  background_dim: number;
  glass_opacity: number;
  accent_color: string;
  ambient_url: string;
  ambient_locked: boolean;
  ambient_volume: number;
  author_note: string;
  author_note_depth: number;
  system_prompt_override: string;
  model_override: string;
  temperature: number;
  top_p: number;
  top_k: number;
  max_output_tokens: number;
  thinking_budget: number;
  memory_threshold_tokens: number;
  keep_recent_messages: number;
  auto_brutal_memory: boolean;
  parent_chat_id: string | null;
  branched_from_message_id: string | null;
  created_at: number;
  updated_at: number;
}

export interface ChatSummary {
  id: string;
  title: string;
  is_group: boolean;
  narrator_enabled: boolean;
  background_url: string;
  accent_color: string;
  parent_chat_id: string | null;
  updated_at: number;
  participants: Array<{ id: string; name: string; avatar_url: string }>;
  preview: string;
  memoryStatus: MemoryStatus;
}

export interface ChatDetail {
  chat: Chat;
  participants: Array<Character & { sort_order: number; is_muted: boolean }>;
  messages: Message[];
  brutalParts: BrutalMemoryPart[];
  voiceProfiles: CharacterVoiceProfile[];
  attachedLorebookIds: string[];
  memoryStatus: MemoryStatus;
  triggeredLoreEntries: Array<{ id: string; comment: string; lorebookName: string; keys: string[] }>;
}

export interface AppSettings {
  hasApiKey: boolean;
  apiKeyMasked: string;
  defaultModel: string;
  defaultMemoryThresholdTokens: number;
  defaultKeepRecentMessages: number;
  defaultSafetyMode: 'off' | 'low' | 'medium';
  sillytavernPath: string;
  sillytavernExists: boolean;
  defaultSystemPrompt: string;
}

export interface GeminiModelInfo {
  id: string;
  displayName: string;
  description: string;
  inputTokenLimit: number;
  outputTokenLimit: number;
}

export interface BackgroundAsset {
  name: string;
  label: string;
  url: string;
  matchedAmbientUrl: string;
}

export interface AmbientAsset {
  name: string;
  label: string;
  url: string;
}

export interface PromptPreview {
  model: string;
  exactGeminiTokens: number | null;
  sections: Array<{ key: string; label: string; tokens: number; content: string }>;
  triggeredLoreEntries: Array<{ id: string; comment: string; lorebookName: string; keys: string[] }>;
  memoryStatus: MemoryStatus;
}

export type DrawerTab =
  | 'memory'
  | 'scene'
  | 'lore'
  | 'author'
  | 'group'
  | 'inspector'
  | 'gemini';
