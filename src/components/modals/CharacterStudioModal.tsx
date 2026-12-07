import React, { useState } from 'react';
import { FolderSync, MessageSquarePlus, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import type { Character } from '../../types';
import { api } from '../../api';

interface CharacterStudioModalProps {
  open: boolean;
  characters: Character[];
  sillytavernPath: string;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onStartChatWith: (characterId: string) => void;
}

export const CharacterStudioModal: React.FC<CharacterStudioModalProps> = ({
  open,
  characters,
  sillytavernPath,
  onClose,
  onRefresh,
  onStartChatWith,
}) => {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Character | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<Partial<Character>>({
    name: '',
    description: '',
    personality: '',
    scenario: '',
    first_mes: '',
    mes_example: '',
  });

  if (!open) return null;

  const filtered = characters.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.tags.some((t) => t.toLowerCase().includes(q)) ||
      c.creator_notes.toLowerCase().includes(q)
    );
  });

  const handleSyncSillyTavern = async () => {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await api.importSillyTavern(sillytavernPath);
      const r = res.report;
      setSyncMsg(
        `Imported ${r.charactersImported} characters (${r.charactersSkipped} already synced), ${r.lorebooksImported} lorebooks, ${r.backgroundsCopied} backgrounds, ${r.ambientCopied} ambient sounds.`
      );
      await onRefresh();
    } catch (err) {
      setSyncMsg(`Sync error: ${(err as Error).message}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    for (const f of Array.from(files)) {
      try {
        await api.importCharacterFile(f);
      } catch (err) {
        setSyncMsg(`Failed ${f.name}: ${(err as Error).message}`);
      }
    }
    await onRefresh();
  };

  const handleSaveCharacter = async () => {
    if (!draft.name?.trim()) return;
    if (selected && !creating) {
      const updated = await api.updateCharacter(selected.id, draft);
      setSelected(updated);
    } else {
      const created = await api.createCharacter(draft);
      setSelected(created);
      setCreating(false);
    }
    await onRefresh();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="flex h-[84vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-neutral-950/95 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="font-display text-2xl text-white">Character Library</h2>
            <p className="text-xs text-white/50">
              {characters.length} characters · Supports SillyTavern PNG (`chara`/`ccv3`) &amp; JSON cards
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleSyncSillyTavern}
              disabled={syncing}
              className="flex items-center gap-1.5 rounded-xl border accent-border accent-bg-soft px-3 py-2 text-xs font-medium text-white hover:bg-white/20"
            >
              <FolderSync className={`h-3.5 w-3.5 accent-text ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync from SillyTavern'}
            </button>

            <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white/85 hover:bg-white/15">
              <Upload className="h-3.5 w-3.5" />
              Import PNG/JSON
              <input
                type="file"
                multiple
                accept=".png,.json"
                onChange={handleImportFiles}
                className="hidden"
              />
            </label>

            <button
              onClick={() => {
                setCreating(true);
                setSelected(null);
                setDraft({
                  name: '',
                  description: '',
                  personality: '',
                  scenario: '',
                  first_mes: '',
                  mes_example: '',
                });
              }}
              className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white/85 hover:bg-white/15"
            >
              <Plus className="h-3.5 w-3.5" /> New Character
            </button>

            <button
              onClick={onClose}
              className="rounded-xl p-2 text-white/50 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {syncMsg && (
          <div className="border-b border-white/10 bg-white/[0.04] px-6 py-2 text-xs text-white/85">
            {syncMsg}
          </div>
        )}

        {/* Body */}
        <div className="flex min-h-0 flex-1">
          {/* Grid */}
          <div className="flex min-h-0 flex-1 flex-col border-r border-white/10">
            <div className="border-b border-white/10 p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search characters or tags..."
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2 pl-9 pr-3 text-xs text-white placeholder-white/40 outline-none"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {filtered.map((c) => {
                const isSelected = selected?.id === c.id && !creating;
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setCreating(false);
                      setSelected(c);
                      setDraft(c);
                    }}
                    className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white/[0.03] transition ${
                      isSelected
                        ? 'accent-border ring-1 ring-white/35'
                        : 'border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/50">
                      {c.avatar_url ? (
                        <img
                          src={c.avatar_url}
                          alt={c.name}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center font-display text-3xl text-white/30">
                          {c.name.slice(0, 2)}
                        </div>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartChatWith(c.id);
                          onClose();
                        }}
                        className="absolute bottom-2 right-2 flex items-center gap-1 rounded-lg border accent-border bg-black/80 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition group-hover:opacity-100"
                      >
                        <MessageSquarePlus className="h-3 w-3 accent-text" /> Chat
                      </button>
                    </div>
                    <div className="p-2.5">
                      <div className="truncate text-xs font-semibold text-white">{c.name}</div>
                      <div className="mt-0.5 line-clamp-2 text-[10px] text-white/45">
                        {c.creator_notes || c.scenario || c.description || 'Roleplay character'}
                      </div>
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          </div>

          {/* Detail / Editor */}
          {(selected || creating) && (
            <div className="w-80 shrink-0 overflow-y-auto p-5 sm:w-96">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl text-white">
                  {creating ? 'Create Character' : selected?.name}
                </h3>
                {selected && !creating && (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        onStartChatWith(selected.id);
                        onClose();
                      }}
                      className="flex items-center gap-1 rounded-lg border accent-border accent-bg-soft px-2.5 py-1 text-xs text-white"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5 accent-text" /> Play
                    </button>
                    <button
                      onClick={async () => {
                        await api.deleteCharacter(selected.id);
                        setSelected(null);
                        await onRefresh();
                      }}
                      className="rounded-lg p-1.5 text-white/45 hover:bg-red-500/20 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="text-[11px] text-white/55">Name</label>
                  <input
                    value={draft.name ?? ''}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/55">Description</label>
                  <textarea
                    rows={4}
                    value={draft.description ?? ''}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/55">Personality</label>
                  <textarea
                    rows={2}
                    value={draft.personality ?? ''}
                    onChange={(e) => setDraft({ ...draft, personality: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/55">Scenario</label>
                  <textarea
                    rows={2}
                    value={draft.scenario ?? ''}
                    onChange={(e) => setDraft({ ...draft, scenario: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/55">Opening Greeting (First Message)</label>
                  <textarea
                    rows={4}
                    value={draft.first_mes ?? ''}
                    onChange={(e) => setDraft({ ...draft, first_mes: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/55">Example Dialogue (Talking Pattern Seed)</label>
                  <textarea
                    rows={3}
                    value={draft.mes_example ?? ''}
                    onChange={(e) => setDraft({ ...draft, mes_example: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white outline-none"
                  />
                </div>

                <button
                  onClick={handleSaveCharacter}
                  className="w-full rounded-xl border accent-border accent-bg-soft py-2.5 font-medium text-white hover:bg-white/20"
                >
                  {creating ? 'Create Character' : 'Save Changes'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
