import React, { useState } from 'react';
import { Check, Feather } from 'lucide-react';
import type { ChatDetail } from '../../types';
import { api } from '../../api';

interface AuthorNoteTabProps {
  detail: ChatDetail;
  onRefresh: () => void;
}

export const AuthorNoteTab: React.FC<AuthorNoteTabProps> = ({ detail, onRefresh }) => {
  const { chat } = detail;
  const [authorNote, setAuthorNote] = useState(chat.author_note);
  const [depth, setDepth] = useState(chat.author_note_depth);
  const [sysOverride, setSysOverride] = useState(chat.system_prompt_override);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    await api.updateChat(chat.id, {
      author_note: authorNote,
      author_note_depth: depth,
      system_prompt_override: sysOverride,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    onRefresh();
  };

  const quickPresets = [
    'Write in vivid, atmospheric prose. Keep character voice sharp and reactive.',
    'Keep replies concise (2–3 tight paragraphs), punchy, and dialogue-driven.',
    'Slow down pacing and linger on subtle body language and tension.',
  ];

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
        <div className="flex items-center gap-2 font-semibold uppercase tracking-wider text-white/65">
          <Feather className="h-3.5 w-3.5 accent-text" />
          Author&apos;s Note
        </div>
        <p className="text-[11px] leading-relaxed text-white/50">
          Injected near the very end of the prompt with highest priority—ideal for style steering,
          current mood, or reminders you never want the AI to forget.
        </p>

        <textarea
          rows={5}
          value={authorNote}
          onChange={(e) => setAuthorNote(e.target.value)}
          placeholder="e.g. Maintain a taut noir tone. {{char}} is hiding a secret about the lantern."
          className="w-full rounded-xl border border-white/10 bg-black/50 p-3 text-xs leading-relaxed text-white outline-none focus:border-white/30"
        />

        <div className="flex flex-wrap gap-1.5">
          {quickPresets.map((p, i) => (
            <button
              key={i}
              onClick={() => setAuthorNote(p)}
              className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-white/65 hover:text-white"
            >
              Preset {i + 1}
            </button>
          ))}
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-white/65">
            <span>Injection Depth (messages from bottom)</span>
            <span className="font-mono-code">{depth}</span>
          </div>
          <input
            type="range"
            min={0}
            max={8}
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            className="mt-1 w-full accent-white"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-white/65">
          Chat System Prompt Override (Optional)
        </div>
        <textarea
          rows={5}
          value={sysOverride}
          onChange={(e) => setSysOverride(e.target.value)}
          placeholder="Leave blank to use global default roleplay rules..."
          className="w-full rounded-xl border border-white/10 bg-black/50 p-3 text-xs leading-relaxed text-white outline-none focus:border-white/30"
        />
      </div>

      <button
        onClick={handleSave}
        className="flex w-full items-center justify-center gap-2 rounded-xl border accent-border accent-bg-soft py-2.5 text-xs font-medium text-white transition hover:bg-white/20"
      >
        <Check className="h-3.5 w-3.5 accent-text" />
        {saved ? 'Saved!' : "Save Author's Note & Rules"}
      </button>
    </div>
  );
};
