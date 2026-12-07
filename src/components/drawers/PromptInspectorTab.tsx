import React, { useEffect, useState } from 'react';
import { Code2, RefreshCw } from 'lucide-react';
import type { PromptPreview } from '../../types';
import { api } from '../../api';

interface PromptInspectorTabProps {
  chatId: string;
}

export const PromptInspectorTab: React.FC<PromptInspectorTabProps> = ({ chatId }) => {
  const [preview, setPreview] = useState<PromptPreview | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async (live = false) => {
    setLoading(true);
    try {
      setPreview(await api.getPromptPreview(chatId, live));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, [chatId]);

  if (!preview) {
    return <div className="text-xs text-white/50">Loading prompt breakdown...</div>;
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-white/65">
            <Code2 className="h-3.5 w-3.5 accent-text" />
            Prompt Assembly
          </div>
          <button
            onClick={() => load(true)}
            disabled={loading}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/80 hover:bg-white/15"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            Gemini Count
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-lg bg-black/40 p-2">
            <div className="text-white/45">Active Model</div>
            <div className="mt-0.5 truncate font-mono-code text-white">{preview.model}</div>
          </div>
          <div className="rounded-lg bg-black/40 p-2">
            <div className="text-white/45">
              {preview.exactGeminiTokens !== null ? 'Exact Gemini Tokens' : 'Estimated Tokens'}
            </div>
            <div className="mt-0.5 font-mono-code text-white">
              {(preview.exactGeminiTokens ?? preview.memoryStatus.totalActiveTokens).toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        {preview.sections.map((sec) => (
          <details
            key={sec.key}
            open={sec.key === 'brutal_memory'}
            className="rounded-xl border border-white/10 bg-white/[0.03] p-3"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-white">
              <span>{sec.label}</span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono-code text-[10px] text-white/75">
                {sec.tokens.toLocaleString()} tok
              </span>
            </summary>
            <pre className="mt-2.5 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/10 bg-black/50 p-2.5 font-mono-code text-[11px] leading-relaxed text-white/75">
              {sec.content}
            </pre>
          </details>
        ))}
      </div>
    </div>
  );
};
