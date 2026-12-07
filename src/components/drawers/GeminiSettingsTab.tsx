import React, { useEffect, useState } from 'react';
import { Check, Sliders } from 'lucide-react';
import type { ChatDetail, GeminiModelInfo } from '../../types';
import { api } from '../../api';

interface GeminiSettingsTabProps {
  detail: ChatDetail;
  onRefresh: () => void;
  onOpenApiKeyModal: () => void;
}

export const GeminiSettingsTab: React.FC<GeminiSettingsTabProps> = ({
  detail,
  onRefresh,
  onOpenApiKeyModal,
}) => {
  const { chat } = detail;
  const [models, setModels] = useState<GeminiModelInfo[]>([]);
  const [modelOverride, setModelOverride] = useState(chat.model_override);
  const [temperature, setTemperature] = useState(chat.temperature);
  const [topP, setTopP] = useState(chat.top_p);
  const [maxTokens, setMaxTokens] = useState(chat.max_output_tokens);
  const [thinkingBudget, setThinkingBudget] = useState(chat.thinking_budget);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void api.getModels().then((r) => setModels(r.models));
  }, []);

  const handleSave = async () => {
    await api.updateChat(chat.id, {
      model_override: modelOverride,
      temperature,
      top_p: topP,
      max_output_tokens: maxTokens,
      thinking_budget: thinkingBudget,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    onRefresh();
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-white/65">
            <Sliders className="h-3.5 w-3.5 accent-text" />
            Chat Model &amp; Sampling
          </div>
          <button
            onClick={onOpenApiKeyModal}
            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] text-white/80 hover:bg-white/15"
          >
            API Key &amp; Global
          </button>
        </div>

        <div>
          <label className="text-[11px] text-white/55">Gemini Model (leave blank for global default)</label>
          <select
            value={modelOverride}
            onChange={(e) => setModelOverride(e.target.value)}
            className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none"
          >
            <option value="">Use Global Default Model</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName} ({m.id})
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-white/70">
            <span>Temperature (creativity)</span>
            <span className="font-mono-code">{temperature.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={200}
            value={Math.round(temperature * 100)}
            onChange={(e) => setTemperature(Number(e.target.value) / 100)}
            className="mt-1 w-full accent-white"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-white/70">
            <span>Top-P</span>
            <span className="font-mono-code">{topP.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            value={Math.round(topP * 100)}
            onChange={(e) => setTopP(Number(e.target.value) / 100)}
            className="mt-1 w-full accent-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] text-white/55">Max Output Tokens</label>
            <input
              type="number"
              min={128}
              max={16384}
              step={128}
              value={maxTokens}
              onChange={(e) => setMaxTokens(Number(e.target.value) || 2048)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono-code text-xs text-white outline-none"
            />
          </div>
          <div>
            <label className="text-[11px] text-white/55">Thinking Budget (-1 auto, 0 off)</label>
            <input
              type="number"
              min={-1}
              max={24576}
              value={thinkingBudget}
              onChange={(e) => setThinkingBudget(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono-code text-xs text-white outline-none"
            />
          </div>
        </div>
      </div>

      <button
        onClick={handleSave}
        className="flex w-full items-center justify-center gap-2 rounded-xl border accent-border accent-bg-soft py-2.5 text-xs font-medium text-white hover:bg-white/20"
      >
        <Check className="h-3.5 w-3.5 accent-text" />
        {saved ? 'Saved!' : 'Save Model Settings'}
      </button>
    </div>
  );
};
