import React from 'react';
import {
  BookOpen,
  Brain,
  Code2,
  Feather,
  Image as ImageIcon,
  PanelLeft,
  Sliders,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ChatDetail, DrawerTab, Persona } from '../types';

interface TopHudBarProps {
  detail: ChatDetail | null;
  personas: Persona[];
  sidebarCollapsed: boolean;
  activeDrawer: DrawerTab | null;
  ambientPlaying: boolean;
  onToggleSidebar: () => void;
  onToggleDrawer: (tab: DrawerTab) => void;
  onChangePersona: (personaId: string) => void;
  onToggleAmbient: () => void;
}

export const TopHudBar: React.FC<TopHudBarProps> = ({
  detail,
  personas,
  sidebarCollapsed,
  activeDrawer,
  ambientPlaying,
  onToggleSidebar,
  onToggleDrawer,
  onChangePersona,
  onToggleAmbient,
}) => {
  const mem = detail?.memoryStatus;
  const nearForgetting =
    Boolean(mem) && (mem!.shouldTriggerBrutalMemory || mem!.messagesPendingUntilForgetting <= 3);

  const drawerButtons: Array<{ tab: DrawerTab; label: string; icon: React.ReactNode }> = [
    { tab: 'memory', label: 'Memory', icon: <Brain className="h-3.5 w-3.5" /> },
    { tab: 'scene', label: 'Scene', icon: <ImageIcon className="h-3.5 w-3.5" /> },
    { tab: 'lore', label: 'Lore', icon: <BookOpen className="h-3.5 w-3.5" /> },
    { tab: 'author', label: 'Note', icon: <Feather className="h-3.5 w-3.5" /> },
    { tab: 'group', label: 'Cast', icon: <Users className="h-3.5 w-3.5" /> },
    { tab: 'inspector', label: 'Prompt', icon: <Code2 className="h-3.5 w-3.5" /> },
    { tab: 'gemini', label: 'Gemini', icon: <Sliders className="h-3.5 w-3.5" /> },
  ];

  return (
    <header className="relative z-20 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-white/10 bg-black/45 px-4 py-2 backdrop-blur-xl">
      {/* Left: Sidebar toggle + Active Chat Identity */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {sidebarCollapsed && (
          <button
            onClick={onToggleSidebar}
            title="Show roleplay list"
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-white/75 transition hover:bg-white/15 hover:text-white"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}

        {detail ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex -space-x-2">
              {detail.participants.slice(0, 3).map((p) => (
                <div
                  key={p.id}
                  className="h-8 w-8 overflow-hidden rounded-full border border-white/25 bg-neutral-900"
                >
                  {p.avatar_url ? (
                    <img src={p.avatar_url} alt={p.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[11px] font-semibold text-white/70">
                      {p.name.slice(0, 2)}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-display text-xl leading-none text-white">
                  {detail.chat.title}
                </h1>
                {detail.chat.is_group && (
                  <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] text-white/80">
                    Group{detail.chat.narrator_enabled ? ' + Narrator' : ''}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-[11px] text-white/50">
                <span>Playing as</span>
                <select
                  value={detail.chat.persona_id ?? ''}
                  onChange={(e) => onChangePersona(e.target.value)}
                  className="max-w-[140px] cursor-pointer truncate rounded bg-transparent font-medium text-white/85 outline-none hover:text-white"
                >
                  {personas.map((p) => (
                    <option key={p.id} value={p.id} className="bg-neutral-900 text-white">
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ) : (
          <span className="text-sm text-white/50">Select or start a roleplay</span>
        )}
      </div>

      {/* Right: Brutal Memory Countdown Pill + Ambient Toggle + Drawer Tabs */}
      {detail && mem && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {/* Brutal Memory Live Countdown Pill */}
          <button
            onClick={() => onToggleDrawer('memory')}
            title={`Brutal Memory: ${mem.totalActiveTokens.toLocaleString()} / ${mem.thresholdTokens.toLocaleString()} tokens. ${mem.partsCount} part(s) stored. Click to inspect.`}
            className={`group flex items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left transition ${
              nearForgetting
                ? 'border-amber-400/45 bg-amber-500/15 text-amber-100'
                : 'border-white/10 bg-white/[0.05] text-white/85 hover:border-white/25 hover:bg-white/[0.09]'
            }`}
          >
            <Brain
              className={`h-3.5 w-3.5 shrink-0 ${
                nearForgetting ? 'animate-pulse text-amber-300' : 'accent-text'
              }`}
            />
            <div className="hidden sm:block">
              <div className="flex items-center gap-1.5 text-[11px] font-medium leading-tight">
                <span>
                  {mem.shouldTriggerBrutalMemory
                    ? `Forgetting threshold (${mem.overflowMessageCount} ready)`
                    : `~${mem.messagesPendingUntilForgetting} msgs pending`}
                </span>
                {mem.partsCount > 0 && (
                  <span className="rounded bg-white/15 px-1 text-[9px] text-white">
                    {mem.partsCount} Part{mem.partsCount > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-1 w-24 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all ${
                      nearForgetting ? 'bg-amber-400' : 'bg-white/75'
                    }`}
                    style={{ width: `${mem.percentUsed}%` }}
                  />
                </div>
                <span className="font-mono-code text-[9px] text-white/45">
                  {Math.round(mem.totalActiveTokens / 1000)}k/{Math.round(mem.thresholdTokens / 1000)}k
                </span>
              </div>
            </div>
          </button>

          {/* Ambient Sound Quick Toggle */}
          {detail.chat.ambient_url && (
            <button
              onClick={onToggleAmbient}
              title={ambientPlaying ? 'Pause ambient audio' : 'Play ambient audio'}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs transition ${
                ambientPlaying
                  ? 'accent-border accent-bg-soft text-white'
                  : 'border-white/10 bg-white/5 text-white/55 hover:text-white'
              }`}
            >
              {ambientPlaying ? (
                <Volume2 className="h-3.5 w-3.5 accent-text" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {/* Drawer Tabs */}
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
            {drawerButtons.map((btn) => {
              const active = activeDrawer === btn.tab;
              return (
                <button
                  key={btn.tab}
                  onClick={() => onToggleDrawer(btn.tab)}
                  title={btn.label}
                  className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition ${
                    active
                      ? 'accent-bg-soft text-white'
                      : 'text-white/60 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {btn.icon}
                  <span className={activeDrawer ? 'hidden 2xl:inline' : 'hidden xl:inline'}>
                    {btn.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
};
