import React, { useEffect, useState } from 'react';
import { CheckCircle2, FolderSync, KeyRound, Sparkles, X } from 'lucide-react';
import type { AppSettings, GeminiModelInfo } from '../../types';
import { api } from '../../api';

interface WelcomeSetupModalProps {
  open: boolean;
  settings: AppSettings | null;
  onClose: () => void;
  onRefreshAll: () => Promise<void>;
}

export const WelcomeSetupModal: React.FC<WelcomeSetupModalProps> = ({
  open,
  settings,
  onClose,
  onRefreshAll,
}) => {
  const [apiKey, setApiKey] = useState('');
  const [defaultModel, setDefaultModel] = useState('gemini-2.5-flash');
  const [safetyMode, setSafetyMode] = useState<'off' | 'low' | 'medium'>('off');
  const [threshold, setThreshold] = useState(20000);
  const [keepRecent, setKeepRecent] = useState(10);
  const [stPath, setStPath] = useState('C:\\Users\\rsfor\\SillyTavern\\data\\default-user');
  const [models, setModels] = useState<GeminiModelInfo[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (open && settings) {
      setDefaultModel(settings.defaultModel);
      setSafetyMode(settings.defaultSafetyMode);
      setThreshold(settings.defaultMemoryThresholdTokens);
      setKeepRecent(settings.defaultKeepRecentMessages);
      setStPath(settings.sillytavernPath || 'C:\\Users\\rsfor\\SillyTavern\\data\\default-user');
      void api.getModels().then((r) => setModels(r.models));
    }
  }, [open, settings]);

  if (!open) return null;

  const handleTestKey = async () => {
    setTesting(true);
    setStatusMsg(null);
    try {
      const res = await api.testGemini(apiKey || undefined);
      setModels(res.models);
      setStatusMsg(`Connected! Discovered ${res.modelCount} Gemini models on your account.`);
      await onRefreshAll();
    } catch (err) {
      setStatusMsg(`Connection failed: ${(err as Error).message}`);
    } finally {
      setTesting(false);
    }
  };

  const handleSyncSt = async () => {
    setSyncing(true);
    setStatusMsg(null);
    try {
      const res = await api.importSillyTavern(stPath);
      const r = res.report;
      setStatusMsg(
        `Synced SillyTavern: +${r.charactersImported} characters, +${r.lorebooksImported} lorebooks, +${r.backgroundsCopied} backgrounds, +${r.ambientCopied} ambient tracks.`
      );
      await onRefreshAll();
    } catch (err) {
      setStatusMsg(`Sync error: ${(err as Error).message}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleSave = async () => {
    await api.updateSettings({
      ...(apiKey.trim() ? { geminiApiKey: apiKey.trim() } : {}),
      defaultModel,
      defaultSafetyMode: safetyMode,
      defaultMemoryThresholdTokens: threshold,
      defaultKeepRecentMessages: keepRecent,
      sillytavernPath: stPath,
    });
    setApiKey('');
    await onRefreshAll();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div className="w-full max-w-2xl rounded-3xl border border-white/15 bg-neutral-950/95 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border accent-border accent-bg-soft">
              <Sparkles className="h-5 w-5 accent-text" />
            </div>
            <div>
              <h2 className="font-display text-2xl text-white">Gemini Account &amp; Studio Setup</h2>
              <p className="text-xs text-white/50">
                Connect your Google AI Studio API key directly &amp; configure global defaults.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-xs">
          {/* API Key */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 font-medium text-white">
                <KeyRound className="h-3.5 w-3.5 accent-text" />
                Google AI Studio API Key
              </label>
              {settings?.hasApiKey && (
                <span className="flex items-center gap-1 text-[11px] text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Stored ({settings.apiKeyMasked})
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  settings?.hasApiKey
                    ? 'Enter new key to replace stored key...'
                    : 'Paste AIza... key from aistudio.google.com'
                }
                className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3 py-2 font-mono-code text-xs text-white outline-none focus:border-white/35"
              />
              <button
                onClick={handleTestKey}
                disabled={testing}
                className="rounded-xl border accent-border accent-bg-soft px-4 py-2 font-medium text-white hover:bg-white/20"
              >
                {testing ? 'Testing...' : 'Test & Connect'}
              </button>
            </div>
            <p className="text-[11px] text-white/45">
              Stored locally in your SQLite database on this machine. Create or manage keys at{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-white"
              >
                aistudio.google.com/apikey
              </a>
              .
            </p>
          </div>

          {/* Model + Safety + Memory */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-[11px] text-white/55">Default Gemini Model</label>
              <select
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-white outline-none"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-white/55">Creative Safety Threshold</label>
              <select
                value={safetyMode}
                onChange={(e) => setSafetyMode(e.target.value as 'off' | 'low' | 'medium')}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-white outline-none"
              >
                <option value="off">Off / Block None (Recommended for Roleplay)</option>
                <option value="low">Low (Block Only High)</option>
                <option value="medium">Standard (Block Medium &amp; Above)</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-white/55">Default Brutal Memory Threshold (tokens)</label>
              <input
                type="number"
                min={2000}
                step={1000}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value) || 20000)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 font-mono-code text-white outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] text-white/55">Keep Recent Verbatim Messages</label>
              <input
                type="number"
                min={2}
                max={40}
                value={keepRecent}
                onChange={(e) => setKeepRecent(Number(e.target.value) || 10)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 font-mono-code text-white outline-none"
              />
            </div>
          </div>

          {/* SillyTavern Bridge */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-white">SillyTavern Data Import</span>
              {settings?.sillytavernExists && (
                <span className="text-[11px] text-emerald-300">Folder detected</span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                value={stPath}
                onChange={(e) => setStPath(e.target.value)}
                className="flex-1 rounded-xl border border-white/10 bg-black/50 px-3 py-2 font-mono-code text-[11px] text-white outline-none"
              />
              <button
                onClick={handleSyncSt}
                disabled={syncing}
                className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 font-medium text-white hover:bg-white/20"
              >
                <FolderSync className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Importing...' : '1-Click Import'}
              </button>
            </div>
          </div>

          {statusMsg && (
            <div className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-white">
              {statusMsg}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2 border-t border-white/10 pt-4">
          <button
            onClick={onClose}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs text-white/70 hover:bg-white/10"
          >
            Close
          </button>
          <button
            onClick={handleSave}
            className="rounded-xl border accent-border accent-bg-soft px-5 py-2 text-xs font-medium text-white hover:bg-white/20"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
