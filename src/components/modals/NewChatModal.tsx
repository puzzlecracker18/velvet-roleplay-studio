import React, { useEffect, useState } from 'react';
import { Check, Sparkles, Users, X } from 'lucide-react';
import type { BackgroundAsset, Character, Persona } from '../../types';
import { api } from '../../api';

interface NewChatModalProps {
  open: boolean;
  characters: Character[];
  personas: Persona[];
  onClose: () => void;
  onCreate: (opts: {
    characterIds: string[];
    title?: string;
    personaId?: string;
    isGroup: boolean;
    narratorEnabled: boolean;
    backgroundUrl: string;
    ambientUrl: string;
  }) => Promise<void>;
}

export const NewChatModal: React.FC<NewChatModalProps> = ({
  open,
  characters,
  personas,
  onClose,
  onCreate,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [personaId, setPersonaId] = useState('');
  const [narratorEnabled, setNarratorEnabled] = useState(false);
  const [backgrounds, setBackgrounds] = useState<BackgroundAsset[]>([]);
  const [selectedBg, setSelectedBg] = useState<BackgroundAsset | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (open) {
      void api.getBackgrounds().then(setBackgrounds);
      const def = personas.find((p) => p.is_default === 1) ?? personas[0];
      if (def) setPersonaId(def.id);
    }
  }, [open, personas]);

  if (!open) return null;

  const toggleChar = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const filteredChars = characters.filter((c) =>
    c.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  const handleStart = async () => {
    if (selectedIds.length === 0) return;
    await onCreate({
      characterIds: selectedIds,
      title: title.trim() || undefined,
      personaId: personaId || undefined,
      isGroup: selectedIds.length > 1,
      narratorEnabled,
      backgroundUrl: selectedBg?.url ?? '',
      ambientUrl: selectedBg?.matchedAmbientUrl ?? '',
    });
    setSelectedIds([]);
    setTitle('');
    setSelectedBg(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-neutral-950/95 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="font-display text-2xl text-white">Start New Roleplay</h2>
            <p className="text-xs text-white/50">
              Select 1 character for solo chat or multiple for a group roleplay.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-[11px] text-white/55">Scene Title (optional)</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Auto-named from selected character(s)..."
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-white outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] text-white/55">Your Persona</label>
              <select
                value={personaId}
                onChange={(e) => setPersonaId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-white outline-none"
              >
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Narrator Toggle */}
          <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 accent-text" />
              <div>
                <div className="font-medium text-white">Include Dedicated Narrator</div>
                <div className="text-[11px] text-white/50">
                  Adds an atmospheric storyteller participant alongside your cast.
                </div>
              </div>
            </div>
            <button
              onClick={() => setNarratorEnabled((v) => !v)}
              className={`rounded-full px-3 py-1 text-[11px] font-medium ${
                narratorEnabled
                  ? 'bg-emerald-500/25 text-emerald-200'
                  : 'bg-white/10 text-white/55'
              }`}
            >
              {narratorEnabled ? 'Enabled' : 'Off'}
            </button>
          </div>

          {/* Character Multi-Select */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-medium text-white/80">
                <Users className="h-3.5 w-3.5 accent-text" />
                Choose Character(s) ({selectedIds.length} selected)
              </span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter..."
                className="w-44 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] text-white outline-none"
              />
            </div>

            {characters.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 p-5 text-center text-white/50">
                No characters yet. Open &ldquo;Characters &amp; SillyTavern Sync&rdquo; to import your
                SillyTavern cast or upload PNG/JSON cards.
              </div>
            ) : (
              <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                {filteredChars.map((c) => {
                  const chosen = selectedIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      onClick={() => toggleChar(c.id)}
                      className={`flex items-center gap-2 rounded-xl border p-2 text-left transition ${
                        chosen
                          ? 'accent-border accent-bg-soft text-white'
                          : 'border-white/10 bg-white/[0.03] text-white/75 hover:border-white/25'
                      }`}
                    >
                      <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-black/50">
                        {c.avatar_url ? (
                          <img
                            src={c.avatar_url}
                            alt={c.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[10px]">
                            {c.name.slice(0, 2)}
                          </div>
                        )}
                      </div>
                      <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                      {chosen && <Check className="h-3.5 w-3.5 shrink-0 accent-text" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Scene Background Picker */}
          {backgrounds.length > 0 && (
            <div>
              <div className="mb-2 font-medium text-white/80">
                Initial Scene Atmosphere (Optional — auto-adapts UI accent &amp; audio)
              </div>
              <div className="flex gap-2 overflow-x-auto pb-2">
                <button
                  onClick={() => setSelectedBg(null)}
                  className={`h-16 w-28 shrink-0 rounded-xl border text-[11px] ${
                    selectedBg === null
                      ? 'accent-border bg-white/15 text-white'
                      : 'border-white/10 bg-black/40 text-white/50'
                  }`}
                >
                  Minimal Obsidian
                </button>
                {backgrounds.slice(0, 24).map((bg) => (
                  <button
                    key={bg.url}
                    onClick={() => setSelectedBg(bg)}
                    className={`relative h-16 w-28 shrink-0 overflow-hidden rounded-xl border ${
                      selectedBg?.url === bg.url ? 'accent-border ring-1 ring-white/40' : 'border-white/10'
                    }`}
                  >
                    <img src={bg.url} alt={bg.label} className="h-full w-full object-cover" />
                    <span className="absolute inset-x-0 bottom-0 truncate bg-black/75 px-1.5 py-0.5 text-[9px] text-white">
                      {bg.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-white/10 px-6 py-4">
          <button
            onClick={onClose}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs text-white/70 hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            onClick={handleStart}
            disabled={selectedIds.length === 0}
            className="rounded-xl border accent-border accent-bg-soft px-5 py-2 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-35"
          >
            Enter Scene
          </button>
        </div>
      </div>
    </div>
  );
};
