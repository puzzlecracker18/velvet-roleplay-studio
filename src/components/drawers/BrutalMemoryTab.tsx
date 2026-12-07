import React, { useState } from 'react';
import {
  Brain,
  Check,
  Lock,
  MessageSquareQuote,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { BrutalMemoryPart, CharacterVoiceProfile, ChatDetail } from '../../types';
import { api } from '../../api';

interface BrutalMemoryTabProps {
  detail: ChatDetail;
  onRefresh: () => void;
}

export const BrutalMemoryTab: React.FC<BrutalMemoryTabProps> = ({ detail, onRefresh }) => {
  const { chat, memoryStatus, brutalParts, voiceProfiles } = detail;
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [partDraft, setPartDraft] = useState('');
  const [editingVoiceId, setEditingVoiceId] = useState<string | null>(null);
  const [voiceDraft, setVoiceDraft] = useState<Partial<CharacterVoiceProfile>>({});
  const [addingVoice, setAddingVoice] = useState(false);
  const [newVoiceName, setNewVoiceName] = useState('');

  const handleCompressNow = async () => {
    setCompressing(true);
    setError(null);
    try {
      const res = await api.compressBrutalMemory(chat.id);
      if (!res.triggered) {
        setError(
          `Need at least ${memoryStatus.keepRecentMessages + 1} unsummarized messages before compressing (currently ${memoryStatus.unsummarizedMessageCount}).`
        );
      }
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCompressing(false);
    }
  };

  const handleUpdateThreshold = async (patch: Record<string, unknown>) => {
    await api.updateChat(chat.id, patch);
    onRefresh();
  };

  const handleSavePart = async (part: BrutalMemoryPart) => {
    await api.updateBrutalPart(chat.id, part.id, { summary_text: partDraft });
    setEditingPartId(null);
    onRefresh();
  };

  const handleTogglePartLock = async (part: BrutalMemoryPart) => {
    await api.updateBrutalPart(chat.id, part.id, { is_locked: !part.is_locked });
    onRefresh();
  };

  const handleDeletePart = async (part: BrutalMemoryPart) => {
    await api.deleteBrutalPart(chat.id, part.id);
    onRefresh();
  };

  const handleSaveVoice = async (vp: CharacterVoiceProfile) => {
    await api.updateVoiceProfile(chat.id, vp.id, voiceDraft);
    setEditingVoiceId(null);
    onRefresh();
  };

  const handleAddVoice = async () => {
    if (!newVoiceName.trim()) return;
    await api.createVoiceProfile(chat.id, {
      character_name: newVoiceName.trim(),
      speech_style: 'Describe cadence, sentence length, and tone...',
      verbal_tics: '',
      formatting_habits: '*actions in italics*, "speech in quotes"',
      relationship_tone: '',
      signature_quotes: [],
    });
    setNewVoiceName('');
    setAddingVoice(false);
    onRefresh();
  };

  return (
    <div className="space-y-5">
      {/* Live Countdown Card */}
      <div className="rounded-2xl border accent-border bg-white/[0.04] p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/60">
              <Brain className="h-3.5 w-3.5 accent-text" />
              Forgetting Countdown
            </div>
            <div className="mt-1.5 text-lg font-semibold text-white">
              {memoryStatus.shouldTriggerBrutalMemory
                ? `Threshold Reached (${memoryStatus.overflowMessageCount} msgs ready)`
                : `~${memoryStatus.messagesPendingUntilForgetting} messages pending`}
            </div>
            <div className="mt-0.5 text-[11px] text-white/55">
              {memoryStatus.totalActiveTokens.toLocaleString()} /{' '}
              {memoryStatus.thresholdTokens.toLocaleString()} active tokens (avg ~
              {memoryStatus.avgTokensPerMessage} tok/msg)
            </div>
          </div>
          <span className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 font-mono-code text-xs text-white/85">
            {memoryStatus.percentUsed}%
          </span>
        </div>

        {/* Bar */}
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full transition-all ${
              memoryStatus.shouldTriggerBrutalMemory || memoryStatus.messagesPendingUntilForgetting <= 3
                ? 'bg-amber-400'
                : 'bg-white/80'
            }`}
            style={{ width: `${memoryStatus.percentUsed}%` }}
          />
        </div>

        <div className="mt-2 flex justify-between text-[11px] text-white/45">
          <span>Verbatim window: {memoryStatus.unsummarizedMessageCount} msgs</span>
          <span>Keep latest: {memoryStatus.keepRecentMessages}</span>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-400/30 bg-red-500/15 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        <button
          onClick={handleCompressNow}
          disabled={compressing || memoryStatus.overflowMessageCount === 0}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border accent-border accent-bg-soft px-3 py-2 text-xs font-medium text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Sparkles className={`h-3.5 w-3.5 accent-text ${compressing ? 'animate-spin' : ''}`} />
          {compressing
            ? 'Extracting Part Summary & Talking Patterns...'
            : memoryStatus.overflowMessageCount > 0
              ? `Compress ${memoryStatus.overflowMessageCount} Oldest Msgs → Part ${memoryStatus.partsCount + 1}`
              : `Need > ${memoryStatus.keepRecentMessages} unsummarized msgs to compress`}
        </button>
      </div>

      {/* Threshold Controls */}
      <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-white/85">Auto-trigger at threshold</span>
          <button
            onClick={() =>
              handleUpdateThreshold({ auto_brutal_memory: !chat.auto_brutal_memory })
            }
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
              chat.auto_brutal_memory
                ? 'bg-emerald-500/25 text-emerald-200'
                : 'bg-white/10 text-white/50'
            }`}
          >
            {chat.auto_brutal_memory ? 'Enabled' : 'Manual Only'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] text-white/55">Threshold (tokens)</label>
            <input
              type="number"
              min={2000}
              step={1000}
              defaultValue={chat.memory_threshold_tokens}
              onBlur={(e) =>
                handleUpdateThreshold({
                  memory_threshold_tokens: Math.max(2000, Number(e.target.value) || 20000),
                })
              }
              className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono-code text-xs text-white outline-none focus:border-white/30"
            />
          </div>
          <div>
            <label className="text-[11px] text-white/55">Keep recent msgs</label>
            <input
              type="number"
              min={2}
              max={40}
              defaultValue={chat.keep_recent_messages}
              onBlur={(e) =>
                handleUpdateThreshold({
                  keep_recent_messages: Math.max(2, Number(e.target.value) || 10),
                })
              }
              className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono-code text-xs text-white outline-none focus:border-white/30"
            />
          </div>
        </div>
      </div>

      {/* Character Talking Pattern DNA */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/60">
            <MessageSquareQuote className="h-3.5 w-3.5 accent-text" />
            Character Talking Patterns ({voiceProfiles.length})
          </div>
          <button
            onClick={() => setAddingVoice((v) => !v)}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/75 hover:bg-white/15"
          >
            <Plus className="h-3 w-3" /> Add
          </button>
        </div>

        {addingVoice && (
          <div className="flex gap-2 rounded-xl border border-white/10 bg-black/40 p-2.5">
            <input
              value={newVoiceName}
              onChange={(e) => setNewVoiceName(e.target.value)}
              placeholder="Character name..."
              className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white outline-none"
            />
            <button
              onClick={handleAddVoice}
              className="rounded-lg border accent-border accent-bg-soft px-3 py-1 text-xs text-white"
            >
              Create
            </button>
          </div>
        )}

        {voiceProfiles.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-3 text-xs text-white/45">
            When Brutal Memory triggers (or if you add one manually), each character&apos;s exact speech
            cadence, verbal tics, and signature quotes appear here and get injected first in memory.
          </div>
        ) : (
          voiceProfiles.map((vp) => {
            const isEditing = editingVoiceId === vp.id;
            return (
              <div
                key={vp.id}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold accent-text">{vp.character_name}</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={async () => {
                        await api.updateVoiceProfile(chat.id, vp.id, { is_locked: !vp.is_locked });
                        onRefresh();
                      }}
                      title={vp.is_locked ? 'Unlock profile' : 'Lock profile against auto-overwrite'}
                      className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
                    >
                      {vp.is_locked ? (
                        <Lock className="h-3 w-3 text-amber-300" />
                      ) : (
                        <Unlock className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      onClick={() => {
                        setEditingVoiceId(isEditing ? null : vp.id);
                        setVoiceDraft(vp);
                      }}
                      className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      onClick={async () => {
                        await api.deleteVoiceProfile(chat.id, vp.id);
                        onRefresh();
                      }}
                      className="rounded p-1 text-white/40 hover:bg-red-500/20 hover:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="mt-2.5 space-y-2">
                    <input
                      value={voiceDraft.speech_style ?? ''}
                      onChange={(e) => setVoiceDraft({ ...voiceDraft, speech_style: e.target.value })}
                      placeholder="Speech style & rhythm"
                      className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                    <input
                      value={voiceDraft.verbal_tics ?? ''}
                      onChange={(e) => setVoiceDraft({ ...voiceDraft, verbal_tics: e.target.value })}
                      placeholder="Verbal tics / vocabulary"
                      className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                    <input
                      value={voiceDraft.formatting_habits ?? ''}
                      onChange={(e) =>
                        setVoiceDraft({ ...voiceDraft, formatting_habits: e.target.value })
                      }
                      placeholder="Formatting habits"
                      className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                    <input
                      value={voiceDraft.relationship_tone ?? ''}
                      onChange={(e) =>
                        setVoiceDraft({ ...voiceDraft, relationship_tone: e.target.value })
                      }
                      placeholder="Relationship tone"
                      className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                    <textarea
                      rows={3}
                      value={(voiceDraft.signature_quotes ?? []).join('\n')}
                      onChange={(e) =>
                        setVoiceDraft({
                          ...voiceDraft,
                          signature_quotes: e.target.value.split('\n').filter(Boolean),
                        })
                      }
                      placeholder="Signature quotes (one per line)"
                      className="w-full rounded-lg border border-white/15 bg-black/40 p-2 text-xs text-white outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setEditingVoiceId(null)}
                        className="rounded-lg border border-white/10 px-2.5 py-1 text-white/60"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => handleSaveVoice(vp)}
                        className="rounded-lg border accent-border accent-bg-soft px-2.5 py-1 text-white"
                      >
                        Save DNA
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1.5 space-y-1 text-[11px] text-white/75">
                    {vp.speech_style && (
                      <div>
                        <span className="text-white/45">Style:</span> {vp.speech_style}
                      </div>
                    )}
                    {vp.verbal_tics && (
                      <div>
                        <span className="text-white/45">Tics:</span> {vp.verbal_tics}
                      </div>
                    )}
                    {vp.formatting_habits && (
                      <div>
                        <span className="text-white/45">Format:</span> {vp.formatting_habits}
                      </div>
                    )}
                    {vp.relationship_tone && (
                      <div>
                        <span className="text-white/45">Tone:</span> {vp.relationship_tone}
                      </div>
                    )}
                    {vp.signature_quotes.length > 0 && (
                      <div className="mt-1.5 space-y-1 border-l-2 border-white/15 pl-2 italic text-white/65">
                        {vp.signature_quotes.map((q, idx) => (
                          <div key={idx}>&ldquo;{q}&rdquo;</div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Part-wise Plot Ledger */}
      <div className="space-y-2.5">
        <div className="text-xs font-semibold uppercase tracking-wider text-white/60">
          Part-Wise Brutal Summary ({brutalParts.length})
        </div>

        {brutalParts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-3 text-xs text-white/45">
            No Brutal Memory parts yet. Once this roleplay nears {chat.memory_threshold_tokens.toLocaleString()}{' '}
            tokens, Part 1 is created automatically and pinned at the front of every Gemini prompt.
          </div>
        ) : (
          brutalParts.map((part) => {
            const isEditing = editingPartId === part.id;
            return (
              <div
                key={part.id}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-white">Part {part.part_number}</span>
                    <span className="ml-2 text-[10px] text-white/45">
                      Msgs #{part.start_seq}–#{part.end_seq} · {part.token_count} tok
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleTogglePartLock(part)}
                      className="rounded p-1 text-white/50 hover:bg-white/10"
                      title={part.is_locked ? 'Locked' : 'Lock part'}
                    >
                      {part.is_locked ? (
                        <Lock className="h-3 w-3 text-amber-300" />
                      ) : (
                        <Unlock className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      onClick={() => {
                        setEditingPartId(isEditing ? null : part.id);
                        setPartDraft(part.summary_text);
                      }}
                      className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
                      title="Edit summary"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => handleDeletePart(part)}
                      className="rounded p-1 text-white/40 hover:bg-red-500/20 hover:text-red-300"
                      title="Uncompress this part back into chat history"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="mt-2 space-y-2">
                    <textarea
                      rows={6}
                      value={partDraft}
                      onChange={(e) => setPartDraft(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-black/50 p-2 text-xs leading-relaxed text-white outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setEditingPartId(null)}
                        className="rounded-lg border border-white/10 px-2.5 py-1 text-white/60"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => handleSavePart(part)}
                        className="flex items-center gap-1 rounded-lg border accent-border accent-bg-soft px-2.5 py-1 text-white"
                      >
                        <Check className="h-3 w-3" /> Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 whitespace-pre-wrap text-[12px] leading-relaxed text-white/75">
                    {part.summary_text}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
