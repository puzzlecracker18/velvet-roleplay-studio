import React, { useRef, useState } from 'react';
import { ArrowUp, FastForward, Sparkles, Square } from 'lucide-react';
import type { Character } from '../types';

interface ComposerBarProps {
  isStreaming: boolean;
  isGroup: boolean;
  narratorEnabled: boolean;
  participants: Character[];
  glassOpacity: number;
  onSend: (text: string, isOoc: boolean, speakerTarget: { type: 'auto' | 'narrator' | 'character'; characterId?: string }) => void;
  onNextTurn: (speakerTarget: { type: 'auto' | 'narrator' | 'character'; characterId?: string }) => void;
  onStop: () => void;
}

export const ComposerBar: React.FC<ComposerBarProps> = ({
  isStreaming,
  isGroup,
  narratorEnabled,
  participants,
  glassOpacity,
  onSend,
  onNextTurn,
  onStop,
}) => {
  const [text, setText] = useState('');
  const [isOoc, setIsOoc] = useState(false);
  const [speakerChoice, setSpeakerChoice] = useState<string>('auto');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const resolveSpeaker = (): {
    type: 'auto' | 'narrator' | 'character';
    characterId?: string;
  } => {
    if (speakerChoice === 'narrator') return { type: 'narrator' };
    if (speakerChoice !== 'auto') return { type: 'character', characterId: speakerChoice };
    return { type: 'auto' };
  };

  const handleSubmit = () => {
    if (isStreaming) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    onSend(trimmed, isOoc, resolveSpeaker());
    setText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(200, el.scrollHeight)}px`;
  };

  return (
    <div className="relative z-20 shrink-0 px-4 pb-4 pt-2 sm:px-8">
      <div
        style={{ backgroundColor: `rgba(10, 11, 16, ${Math.min(0.86, glassOpacity + 0.1)})` }}
        className="mx-auto max-w-3xl rounded-2xl border border-white/15 p-2.5 shadow-2xl backdrop-blur-2xl"
      >
        {/* Top micro controls */}
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsOoc((v) => !v)}
              className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition ${
                isOoc
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                  : 'border-white/10 bg-white/5 text-white/55 hover:text-white'
              }`}
            >
              OOC {isOoc ? 'ON' : 'OFF'}
            </button>

            {(isGroup || narratorEnabled) && (
              <select
                value={speakerChoice}
                onChange={(e) => setSpeakerChoice(e.target.value)}
                className="rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-white/80 outline-none hover:border-white/25"
              >
                <option value="auto" className="bg-neutral-900">
                  Next: Auto
                </option>
                {participants.map((p) => (
                  <option key={p.id} value={p.id} className="bg-neutral-900">
                    Next: {p.name}
                  </option>
                ))}
                {narratorEnabled && (
                  <option value="narrator" className="bg-neutral-900">
                    Next: Narrator
                  </option>
                )}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2">
            {(isGroup || narratorEnabled) && !isStreaming && (
              <button
                type="button"
                onClick={() => onNextTurn(resolveSpeaker())}
                title="Let next character or narrator act without sending a player message"
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-white/75 transition hover:border-white/25 hover:text-white"
              >
                <FastForward className="h-3 w-3 accent-text" />
                Next Speaker
              </button>
            )}
            <span className="hidden text-[10px] text-white/35 sm:inline">
              Enter to send · Shift+Enter newline
            </span>
          </div>
        </div>

        {/* Input + Send */}
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            placeholder={
              isOoc
                ? 'Write an Out-Of-Context instruction to guide the scene or AI...'
                : 'Write dialogue or *action*...'
            }
            className="max-h-48 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] leading-relaxed text-white placeholder-white/35 outline-none"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              title="Stop generation"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-400/40 bg-red-500/20 text-red-200 transition hover:bg-red-500/35"
            >
              <Square className="h-4 w-4 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!text.trim()}
              title="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border accent-border accent-bg-soft text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35"
            >
              {isOoc ? (
                <Sparkles className="h-4 w-4 text-amber-200" />
              ) : (
                <ArrowUp className="h-4 w-4 accent-text" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
