import React, { useState } from 'react';
import {
  GitBranch,
  KeyRound,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import type { AppSettings, ChatSummary, Persona } from '../types';

interface SidebarRailProps {
  chats: ChatSummary[];
  activeChatId: string | null;
  personas: Persona[];
  settings: AppSettings | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectChat: (id: string) => void;
  onDeleteChat: (id: string) => void;
  onOpenNewChat: () => void;
  onOpenCharacters: () => void;
  onOpenPersonas: () => void;
  onOpenSettings: () => void;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({
  chats,
  activeChatId,
  personas,
  settings,
  collapsed,
  onToggleCollapse,
  onSelectChat,
  onDeleteChat,
  onOpenNewChat,
  onOpenCharacters,
  onOpenPersonas,
  onOpenSettings,
}) => {
  const [query, setQuery] = useState('');
  const filtered = chats.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      c.title.toLowerCase().includes(q) ||
      c.participants.some((p) => p.name.toLowerCase().includes(q))
    );
  });

  const defaultPersona = personas.find((p) => p.is_default) ?? personas[0];

  if (collapsed) {
    return null;
  }

  return (
    <aside className="relative z-20 flex h-full w-72 shrink-0 flex-col border-r border-white/10 bg-black/55 backdrop-blur-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border accent-border accent-bg-soft">
            <Sparkles className="h-3.5 w-3.5 accent-text" />
          </div>
          <div>
            <div className="font-display text-lg leading-none tracking-wide text-white">
              Velvet
            </div>
            <div className="text-[10px] uppercase tracking-[0.16em] text-white/45">
              Gemini Studio
            </div>
          </div>
        </div>
        <button
          onClick={onToggleCollapse}
          title="Collapse sidebar"
          className="rounded-lg p-1.5 text-white/45 transition hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Action */}
      <div className="p-3">
        <button
          onClick={onOpenNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl border accent-border accent-bg-soft px-3 py-2.5 text-sm font-medium text-white transition hover:bg-white/15"
        >
          <Plus className="h-4 w-4 accent-text" />
          New Roleplay
        </button>

        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter roleplays..."
            className="w-full rounded-lg border border-white/10 bg-white/[0.04] py-1.5 pl-8 pr-3 text-xs text-white placeholder-white/35 outline-none transition focus:border-white/25 focus:bg-white/[0.07]"
          />
        </div>
      </div>

      {/* Multi-Chat List */}
      <div className="flex-1 space-y-1 overflow-y-auto px-2.5 pb-3">
        {filtered.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-white/40">
            {chats.length === 0
              ? 'No active roleplays yet. Start one above or import your SillyTavern library.'
              : 'No matching chats.'}
          </div>
        ) : (
          filtered.map((chat) => {
            const active = chat.id === activeChatId;
            const avatar = chat.participants[0]?.avatar_url;
            const pending = chat.memoryStatus.messagesPendingUntilForgetting;
            const nearLimit =
              chat.memoryStatus.shouldTriggerBrutalMemory || pending <= 3;

            return (
              <div
                key={chat.id}
                onClick={() => onSelectChat(chat.id)}
                className={`group relative flex cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2 transition ${
                  active
                    ? 'accent-border bg-white/[0.10] text-white'
                    : 'border-transparent text-white/75 hover:border-white/10 hover:bg-white/[0.05]'
                }`}
              >
                <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-white/5">
                  {avatar ? (
                    <img
                      src={avatar}
                      alt={chat.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-white/50">
                      {chat.title.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  {chat.is_group && (
                    <span className="absolute bottom-0 right-0 rounded-tl bg-black/75 p-0.5 text-white/85">
                      <Users className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-medium text-white">
                      {chat.title}
                    </span>
                    {chat.parent_chat_id && (
                      <GitBranch className="h-3 w-3 shrink-0 text-white/45" />
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-white/45">
                    {chat.preview || 'New scene'}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[10px]">
                    <span
                      className={
                        nearLimit
                          ? 'text-amber-300/90'
                          : 'text-white/40'
                      }
                    >
                      {chat.memoryStatus.shouldTriggerBrutalMemory
                        ? 'Memory threshold'
                        : `~${pending} msgs left`}
                    </span>
                    {chat.memoryStatus.partsCount > 0 && (
                      <span className="rounded bg-white/10 px-1 py-px text-white/65">
                        {chat.memoryStatus.partsCount}P
                      </span>
                    )}
                  </div>
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteChat(chat.id);
                  }}
                  title="Delete chat"
                  className="rounded-md p-1 text-white/30 opacity-0 transition hover:bg-red-500/20 hover:text-red-300 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Studio Tools */}
      <div className="space-y-1 border-t border-white/10 p-2.5">
        <button
          onClick={onOpenCharacters}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <span className="flex items-center gap-2">
            <Users className="h-3.5 w-3.5 text-white/55" />
            Characters &amp; SillyTavern Sync
          </span>
        </button>

        <button
          onClick={onOpenPersonas}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <span className="flex items-center gap-2">
            <UserCircle2 className="h-3.5 w-3.5 text-white/55" />
            Personas
          </span>
          <span className="truncate max-w-[90px] text-[10px] text-white/45">
            {defaultPersona?.name}
          </span>
        </button>

        <button
          onClick={onOpenSettings}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <span className="flex items-center gap-2">
            <KeyRound className="h-3.5 w-3.5 text-white/55" />
            Gemini API Key
          </span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] ${
              settings?.hasApiKey
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {settings?.hasApiKey ? 'Connected' : 'Setup'}
          </span>
        </button>
      </div>
    </aside>
  );
};
