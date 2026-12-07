import React, { useEffect, useRef, useState } from 'react';
import {
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  FastForward,
  GitBranch,
  Pencil,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { BrutalMemoryPart, Character, Message } from '../types';
import { FormattedProse } from '../utils/formatProse';

interface ChatStageProps {
  messages: Message[];
  participants: Character[];
  brutalParts: BrutalMemoryPart[];
  glassOpacity: number;
  streamingMessageId: string | null;
  statusBanner: string | null;
  onSwipe: (messageId: string, swipeIndex: number) => void;
  onEditMessage: (messageId: string, newContent: string) => void;
  onRegenerate: (messageId: string) => void;
  onContinue: (messageId: string) => void;
  onBranch: (messageId: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onOpenMemoryDrawer: () => void;
}

export const ChatStage: React.FC<ChatStageProps> = ({
  messages,
  participants,
  brutalParts,
  glassOpacity,
  streamingMessageId,
  statusBanner,
  onSwipe,
  onEditMessage,
  onRegenerate,
  onContinue,
  onBranch,
  onDeleteMessage,
  onOpenMemoryDrawer,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [showCompressed, setShowCompressed] = useState(true);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [messages.length, streamingMessageId]);

  const compressedCount = messages.filter((m) => m.summarized_in_part !== null).length;
  const visibleMessages = showCompressed
    ? messages
    : messages.filter((m) => m.summarized_in_part === null);

  const lastAssistantId = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant' || m.role === 'narrator')?.id;

  const findAvatar = (msg: Message): string => {
    if (msg.character_id) {
      return participants.find((p) => p.id === msg.character_id)?.avatar_url ?? '';
    }
    return '';
  };

  let lastPartSeen: number | null = null;

  return (
    <div ref={scrollContainerRef} className="relative min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-5 pb-12">
        {/* Compressed History Toggle Pill */}
        {compressedCount > 0 && (
          <div className="flex items-center justify-center">
            <button
              onClick={() => setShowCompressed((v) => !v)}
              className="flex items-center gap-2 rounded-full border border-white/10 bg-black/50 px-3.5 py-1.5 text-[11px] text-white/65 backdrop-blur-md transition hover:border-white/25 hover:text-white"
            >
              <Brain className="h-3.5 w-3.5 accent-text" />
              <span>
                {showCompressed
                  ? `Showing ${compressedCount} archived messages (compressed into ${brutalParts.length} Brutal Memory Part${brutalParts.length > 1 ? 's' : ''})`
                  : `Show ${compressedCount} earlier messages (${brutalParts.length} Brutal Memory Part${brutalParts.length > 1 ? 's' : ''} active)`}
              </span>
            </button>
          </div>
        )}

        {visibleMessages.map((msg) => {
          const activeText = msg.swipes[msg.active_swipe] ?? msg.swipes[0] ?? '';
          const avatar = findAvatar(msg);
          const isUser = msg.role === 'user';
          const isNarrator = msg.role === 'narrator';
          const isStreaming = msg.id === streamingMessageId;
          const isCompressed = msg.summarized_in_part !== null;

          // Emit a subtle Part header whenever we enter a new summarized Part
          let partHeader: BrutalMemoryPart | undefined;
          if (msg.summarized_in_part !== null && msg.summarized_in_part !== lastPartSeen) {
            lastPartSeen = msg.summarized_in_part;
            partHeader = brutalParts.find((p) => p.part_number === msg.summarized_in_part);
          }

          return (
            <React.Fragment key={msg.id}>
              {partHeader && (
                <div
                  onClick={onOpenMemoryDrawer}
                  className="flex cursor-pointer items-center gap-3 py-2 text-[11px] text-white/50 transition hover:text-white/85"
                >
                  <div className="h-px flex-1 bg-white/10" />
                  <span className="flex items-center gap-1.5 rounded-full border accent-border accent-bg-soft px-3 py-0.5 text-white/80">
                    <Brain className="h-3 w-3 accent-text" />
                    Brutal Memory Part {partHeader.part_number} (Msgs #{partHeader.start_seq}–#
                    {partHeader.end_seq} + Talking Patterns Saved)
                  </span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>
              )}

              <div
                className={`group relative flex gap-3.5 ${
                  isUser ? 'flex-row-reverse' : 'flex-row'
                } ${isCompressed ? 'opacity-70 transition-opacity hover:opacity-100' : ''}`}
              >
                {/* Avatar */}
                {!isNarrator && (
                  <div className="mt-1 h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-black/50 backdrop-blur-md">
                    {avatar ? (
                      <img
                        src={avatar}
                        alt={msg.speaker_name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-white/70">
                        {(msg.speaker_name || (isUser ? 'You' : 'AI')).slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                )}

                {/* Glass Bubble */}
                <div
                  style={{
                    backgroundColor: isUser
                      ? `rgba(255, 255, 255, 0.08)`
                      : isNarrator
                        ? `rgba(12, 13, 18, ${Math.min(0.85, glassOpacity + 0.1)})`
                        : `rgba(10, 11, 16, ${glassOpacity})`,
                  }}
                  className={`relative min-w-0 flex-1 rounded-2xl border px-5 py-4 backdrop-blur-xl transition ${
                    isNarrator
                      ? 'mx-auto max-w-2xl border-white/15 text-center sm:text-left'
                      : isUser
                        ? 'max-w-[85%] border-white/15'
                        : 'border-white/10'
                  } ${isStreaming ? 'accent-ring' : ''}`}
                >
                  {/* Speaker Header + Badges */}
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {isNarrator && <Sparkles className="h-3.5 w-3.5 accent-text" />}
                      <span
                        className={`text-xs font-semibold tracking-wide ${
                          isUser ? 'text-white/90' : 'accent-text'
                        }`}
                      >
                        {msg.speaker_name || (isUser ? 'You' : 'Character')}
                      </span>
                      {msg.is_ooc && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-amber-200">
                          OOC
                        </span>
                      )}
                      {isCompressed && (
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-white/50">
                          Part {msg.summarized_in_part}
                        </span>
                      )}
                    </div>

                    {/* Hover Toolbar */}
                    {!isStreaming && editingId !== msg.id && (
                      <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                        {!isUser && msg.swipes.length > 1 && (
                          <div className="mr-1 flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/40 px-1 py-0.5 text-[11px] text-white/70">
                            <button
                              onClick={() =>
                                onSwipe(
                                  msg.id,
                                  (msg.active_swipe - 1 + msg.swipes.length) % msg.swipes.length
                                )
                              }
                              className="rounded p-0.5 hover:bg-white/10 hover:text-white"
                            >
                              <ChevronLeft className="h-3 w-3" />
                            </button>
                            <span className="px-1 font-mono-code text-[10px]">
                              {msg.active_swipe + 1}/{msg.swipes.length}
                            </span>
                            <button
                              onClick={() =>
                                onSwipe(msg.id, (msg.active_swipe + 1) % msg.swipes.length)
                              }
                              className="rounded p-0.5 hover:bg-white/10 hover:text-white"
                            >
                              <ChevronRight className="h-3 w-3" />
                            </button>
                          </div>
                        )}

                        {!isUser && (
                          <button
                            onClick={() => onRegenerate(msg.id)}
                            title="Swipe / Regenerate alternative"
                            className="rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {msg.id === lastAssistantId && (
                          <button
                            onClick={() => onContinue(msg.id)}
                            title="Continue this message"
                            className="rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white"
                          >
                            <FastForward className="h-3.5 w-3.5" />
                          </button>
                        )}

                        <button
                          onClick={() => {
                            setEditingId(msg.id);
                            setEditDraft(activeText);
                          }}
                          title="Edit message"
                          className="rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>

                        <button
                          onClick={() => onBranch(msg.id)}
                          title="Branch roleplay from here"
                          className="rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white"
                        >
                          <GitBranch className="h-3.5 w-3.5" />
                        </button>

                        <button
                          onClick={() => onDeleteMessage(msg.id)}
                          title="Delete message"
                          className="rounded-md p-1 text-white/50 hover:bg-red-500/20 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Body or Inline Editor */}
                  {editingId === msg.id ? (
                    <div className="space-y-2">
                      <textarea
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        rows={Math.min(14, Math.max(4, editDraft.split('\n').length + 1))}
                        className="w-full rounded-xl border border-white/20 bg-black/50 p-3 text-sm leading-relaxed text-white outline-none focus:border-white/40"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setEditingId(null)}
                          className="flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1 text-xs text-white/70 hover:bg-white/10"
                        >
                          <X className="h-3.5 w-3.5" /> Cancel
                        </button>
                        <button
                          onClick={() => {
                            onEditMessage(msg.id, editDraft);
                            setEditingId(null);
                          }}
                          className="flex items-center gap-1 rounded-lg border accent-border accent-bg-soft px-3 py-1 text-xs font-medium text-white hover:bg-white/20"
                        >
                          <Check className="h-3.5 w-3.5" /> Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <FormattedProse text={activeText || (isStreaming ? '...' : '')} />
                      {isStreaming && (
                        <span className="mt-1 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-white/80 align-middle" />
                      )}
                    </div>
                  )}
                </div>
              </div>
            </React.Fragment>
          );
        })}

        {statusBanner && (
          <div className="flex justify-center">
            <div className="flex items-center gap-2 rounded-full border accent-border bg-black/70 px-4 py-1.5 text-xs text-white/85 backdrop-blur-xl">
              <Sparkles className="h-3.5 w-3.5 animate-spin accent-text" />
              <span>{statusBanner}</span>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </div>
  );
};
