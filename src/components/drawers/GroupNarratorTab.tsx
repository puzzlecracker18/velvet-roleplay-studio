import React, { useEffect, useState } from 'react';
import { Plus, Sparkles, Trash2, Users } from 'lucide-react';
import type { Character, ChatDetail } from '../../types';
import { api } from '../../api';

interface GroupNarratorTabProps {
  detail: ChatDetail;
  onRefresh: () => void;
}

export const GroupNarratorTab: React.FC<GroupNarratorTabProps> = ({ detail, onRefresh }) => {
  const { chat, participants } = detail;
  const [allChars, setAllChars] = useState<Character[]>([]);

  useEffect(() => {
    void api.getCharacters().then(setAllChars);
  }, []);

  const participantIds = participants.map((p) => p.id);
  const available = allChars.filter((c) => !participantIds.includes(c.id));

  const updateParticipants = async (nextIds: string[]) => {
    if (nextIds.length === 0) return;
    await api.updateChat(chat.id, {
      participantIds: nextIds,
      is_group: nextIds.length > 1,
    });
    onRefresh();
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Narrator + Turn Order */}
      <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 accent-text" />
            <span className="font-medium text-white">Dedicated Narrator Role</span>
          </div>
          <button
            onClick={async () => {
              await api.updateChat(chat.id, { narrator_enabled: !chat.narrator_enabled });
              onRefresh();
            }}
            className={`rounded-full px-2.5 py-0.5 text-[11px] ${
              chat.narrator_enabled
                ? 'bg-emerald-500/25 text-emerald-200'
                : 'bg-white/10 text-white/55'
            }`}
          >
            {chat.narrator_enabled ? 'Enabled' : 'Off'}
          </button>
        </div>

        <div>
          <label className="text-[11px] text-white/55">Group Turn Mode</label>
          <select
            value={chat.group_turn_mode}
            onChange={async (e) => {
              await api.updateChat(chat.id, { group_turn_mode: e.target.value });
              onRefresh();
            }}
            className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none"
          >
            <option value="auto">AI Picks Best Next Speaker</option>
            <option value="round_robin">Round-Robin Rotation</option>
            <option value="manual">Manual (Choose in Composer)</option>
          </select>
        </div>
      </div>

      {/* Active Cast */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/60">
          <Users className="h-3.5 w-3.5 accent-text" />
          Active Cast ({participants.length})
        </div>

        {participants.map((p) => (
          <div
            key={p.id}
            className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-2.5"
          >
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 overflow-hidden rounded-lg border border-white/15 bg-black/40">
                {p.avatar_url ? (
                  <img src={p.avatar_url} alt={p.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[10px] font-semibold text-white/60">
                    {p.name.slice(0, 2)}
                  </div>
                )}
              </div>
              <span className="font-medium text-white">{p.name}</span>
            </div>
            {participants.length > 1 && (
              <button
                onClick={() => updateParticipants(participantIds.filter((id) => id !== p.id))}
                className="rounded p-1 text-white/45 hover:bg-red-500/20 hover:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Add Character to Scene */}
      {available.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
            Add Character to This Chat
          </div>
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {available.map((c) => (
              <button
                key={c.id}
                onClick={() => updateParticipants([...participantIds, c.id])}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-left transition hover:border-white/25 hover:bg-white/10"
              >
                <span className="truncate text-white/85">{c.name}</span>
                <Plus className="h-3.5 w-3.5 accent-text" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
