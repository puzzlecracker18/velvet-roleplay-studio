import React from 'react';
import { X } from 'lucide-react';
import type { ChatDetail, DrawerTab } from '../types';
import { BrutalMemoryTab } from './drawers/BrutalMemoryTab';
import { SceneAudioTab } from './drawers/SceneAudioTab';
import { LorebooksTab } from './drawers/LorebooksTab';
import { AuthorNoteTab } from './drawers/AuthorNoteTab';
import { GroupNarratorTab } from './drawers/GroupNarratorTab';
import { PromptInspectorTab } from './drawers/PromptInspectorTab';
import { GeminiSettingsTab } from './drawers/GeminiSettingsTab';

interface RightDrawerProps {
  tab: DrawerTab | null;
  detail: ChatDetail | null;
  onClose: () => void;
  onSelectTab: (tab: DrawerTab) => void;
  onRefresh: () => void;
  onOpenApiKeyModal: () => void;
}

const TITLES: Record<DrawerTab, string> = {
  memory: 'Brutal Memory & Voice DNA',
  scene: 'Scene & Ambient Audio',
  lore: 'World Info / Lorebooks',
  author: "Author's Note & Rules",
  group: 'Group Cast & Narrator',
  inspector: 'Prompt Inspector',
  gemini: 'Gemini Model Tuning',
};

export const RightDrawer: React.FC<RightDrawerProps> = ({
  tab,
  detail,
  onClose,
  onSelectTab,
  onRefresh,
  onOpenApiKeyModal,
}) => {
  if (!tab || !detail) return null;

  return (
    <aside className="fixed inset-y-0 right-0 z-30 flex h-full w-88 shrink-0 flex-col border-l border-white/10 bg-black/75 shadow-2xl backdrop-blur-2xl sm:w-96 xl:relative xl:bg-black/60 xl:shadow-none">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h2 className="font-display text-lg text-white">{TITLES[tab]}</h2>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-white/50 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Sub-navigation pills */}
      <div className="flex flex-wrap gap-1 border-b border-white/10 px-3 py-2">
        {(Object.keys(TITLES) as DrawerTab[]).map((t) => (
          <button
            key={t}
            onClick={() => onSelectTab(t)}
            className={`shrink-0 rounded-lg px-2 py-1 text-[10.5px] capitalize transition ${
              tab === t
                ? 'accent-bg-soft text-white'
                : 'text-white/50 hover:bg-white/10 hover:text-white'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'memory' && <BrutalMemoryTab detail={detail} onRefresh={onRefresh} />}
        {tab === 'scene' && <SceneAudioTab detail={detail} onRefresh={onRefresh} />}
        {tab === 'lore' && <LorebooksTab detail={detail} onRefresh={onRefresh} />}
        {tab === 'author' && <AuthorNoteTab detail={detail} onRefresh={onRefresh} />}
        {tab === 'group' && <GroupNarratorTab detail={detail} onRefresh={onRefresh} />}
        {tab === 'inspector' && <PromptInspectorTab chatId={detail.chat.id} />}
        {tab === 'gemini' && (
          <GeminiSettingsTab
            detail={detail}
            onRefresh={onRefresh}
            onOpenApiKeyModal={onOpenApiKeyModal}
          />
        )}
      </div>
    </aside>
  );
};
