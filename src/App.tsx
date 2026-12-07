import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FolderSync, KeyRound, Plus, Sparkles, Users } from 'lucide-react';
import type {
  AppSettings,
  Character,
  ChatDetail,
  ChatSummary,
  DrawerTab,
  Persona,
} from './types';
import { api, streamGenerate } from './api';
import { extractAccentFromImage, hexToRgbString } from './utils/colorExtract';
import { useAmbientAudio } from './hooks/useAmbientAudio';
import { SidebarRail } from './components/SidebarRail';
import { TopHudBar } from './components/TopHudBar';
import { ChatStage } from './components/ChatStage';
import { ComposerBar } from './components/ComposerBar';
import { RightDrawer } from './components/RightDrawer';
import { CharacterStudioModal } from './components/modals/CharacterStudioModal';
import { PersonaModal } from './components/modals/PersonaModal';
import { NewChatModal } from './components/modals/NewChatModal';
import { WelcomeSetupModal } from './components/modals/WelcomeSetupModal';

export default function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ChatDetail | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [personas, setPersonas] = useState<Persona[]>([]);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<DrawerTab | null>(null);

  const [showCharactersModal, setShowCharactersModal] = useState(false);
  const [showPersonasModal, setShowPersonasModal] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [ambientEnabled, setAmbientEnabled] = useState(true);

  const abortRef = useRef<AbortController | null>(null);

  const refreshAll = useCallback(async () => {
    const [s, cList, chars, pers] = await Promise.all([
      api.getSettings(),
      api.getChats(),
      api.getCharacters(),
      api.getPersonas(),
    ]);
    setSettings(s);
    setChats(cList);
    setCharacters(chars);
    setPersonas(pers);
    if (!activeChatId && cList.length > 0) {
      setActiveChatId(cList[0].id);
    }
  }, [activeChatId]);

  const refreshActiveChat = useCallback(async (id?: string) => {
    const targetId = id ?? activeChatId;
    if (!targetId) {
      setDetail(null);
      return;
    }
    const [d, list] = await Promise.all([api.getChat(targetId), api.getChats()]);
    setDetail(d);
    setChats(list);
  }, [activeChatId]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!activeChatId) {
      setDetail(null);
      return;
    }
    void api.getChat(activeChatId).then(setDetail).catch(() => setDetail(null));
  }, [activeChatId]);

  // Chameleon adaptive accent color from background image or manual chat override
  useEffect(() => {
    let cancelled = false;
    const applyAccent = async () => {
      if (detail?.chat.accent_color) {
        document.documentElement.style.setProperty(
          '--accent-rgb',
          hexToRgbString(detail.chat.accent_color)
        );
        return;
      }
      const rgb = await extractAccentFromImage(detail?.chat.background_url ?? '');
      if (!cancelled) {
        document.documentElement.style.setProperty('--accent-rgb', rgb);
      }
    };
    void applyAccent();
    return () => {
      cancelled = true;
    };
  }, [detail?.chat.background_url, detail?.chat.accent_color]);

  const ambient = useAmbientAudio(
    detail?.chat.ambient_url ?? '',
    detail?.chat.ambient_volume ?? 0.35,
    ambientEnabled && Boolean(detail?.chat.ambient_url)
  );

  const runStream = async (payload: {
    mode: 'send' | 'regenerate' | 'continue' | 'group_next';
    userText?: string;
    isOoc?: boolean;
    targetMessageId?: string;
    speakerType?: 'character' | 'narrator';
    targetCharacterId?: string | null;
  }) => {
    if (!activeChatId) return;
    setErrorBanner(null);
    const controller = new AbortController();
    abortRef.current = controller;

    let streamMsgId: string | null = null;
    let currentSwipeIdx = 0;

    try {
      await streamGenerate(
        activeChatId,
        payload,
        {
          onStatus: (st) => {
            if (st.phase === 'compressing_memory') {
              setStatusBanner('Brutal Memory threshold reached — extracting part summary & talking patterns...');
            } else if (st.phase === 'picking_speaker') {
              setStatusBanner('Selecting next speaker in group scene...');
            } else if (st.phase === 'generating') {
              setStatusBanner(null);
            }
          },
          onUserMessage: (msg) => {
            setDetail((prev) =>
              prev ? { ...prev, messages: [...prev.messages, msg] } : prev
            );
          },
          onBrutalMemory: (mem) => {
            setStatusBanner(
              `Brutal Memory Part ${mem.part.part_number} created — talking patterns & plot locked!`
            );
            setTimeout(() => setStatusBanner(null), 3500);
            void refreshActiveChat(activeChatId);
          },
          onAssistantStart: (info) => {
            streamMsgId = info.messageId;
            currentSwipeIdx = info.swipeIndex;
            setStreamingMessageId(info.messageId);
            setDetail((prev) => {
              if (!prev) return prev;
              const exists = prev.messages.some((m) => m.id === info.messageId);
              if (exists) {
                return {
                  ...prev,
                  messages: prev.messages.map((m) => {
                    if (m.id !== info.messageId) return m;
                    const nextSwipes = [...m.swipes];
                    if (payload.mode === 'regenerate') {
                      nextSwipes[info.swipeIndex] = '';
                    }
                    return { ...m, swipes: nextSwipes, active_swipe: info.swipeIndex };
                  }),
                };
              }
              return {
                ...prev,
                messages: [
                  ...prev.messages,
                  {
                    id: info.messageId,
                    chat_id: activeChatId,
                    seq: prev.messages.length + 1,
                    role: info.role,
                    character_id: info.character_id,
                    speaker_name: info.speaker_name,
                    swipes: [''],
                    active_swipe: 0,
                    is_ooc: false,
                    summarized_in_part: null,
                    token_count: 0,
                    created_at: Date.now(),
                  },
                ],
              };
            });
          },
          onDelta: (delta) => {
            if (!streamMsgId) return;
            setDetail((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                messages: prev.messages.map((m) => {
                  if (m.id !== streamMsgId) return m;
                  const swipes = [...m.swipes];
                  const cur = swipes[currentSwipeIdx] ?? '';
                  swipes[currentSwipeIdx] = cur + delta;
                  return { ...m, swipes };
                }),
              };
            });
          },
          onDone: (done) => {
            setStreamingMessageId(null);
            setStatusBanner(null);
            setDetail((prev) =>
              prev
                ? {
                    ...prev,
                    messages: prev.messages.map((m) =>
                      m.id === done.message.id ? done.message : m
                    ),
                    memoryStatus: done.memoryStatus,
                    triggeredLoreEntries: done.triggeredLoreEntries,
                  }
                : prev
            );
            void api.getChats().then(setChats);
          },
          onError: (errMsg) => {
            setErrorBanner(errMsg);
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorBanner((err as Error).message);
      }
    } finally {
      setStreamingMessageId(null);
      setStatusBanner(null);
      abortRef.current = null;
    }
  };

  const handleStartChatWithChar = async (characterId: string) => {
    const created = await api.createChat({ characterIds: [characterId] });
    setActiveChatId(created.chat.id);
    setDetail(created);
    setChats(await api.getChats());
  };

  const glassOpacity = detail?.chat.glass_opacity ?? 0.68;

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-neutral-950 text-white">
      {/* Full-bleed Chameleon Scene Background */}
      {detail?.chat.background_url ? (
        <>
          <div
            className="pointer-events-none absolute inset-0 bg-cover bg-center transition-all duration-700"
            style={{
              backgroundImage: `url("${detail.chat.background_url}")`,
              filter: `blur(${detail.chat.background_blur}px)`,
              transform: 'scale(1.04)',
            }}
          />
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-500"
            style={{ backgroundColor: `rgba(6, 7, 11, ${detail.chat.background_dim})` }}
          />
        </>
      ) : (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 20% 20%, rgba(var(--accent-rgb), 0.08), transparent 45%), radial-gradient(circle at 80% 80%, rgba(var(--accent-rgb), 0.06), transparent 50%), #090a0e',
          }}
        />
      )}

      {/* Left Multi-Chat Sidebar */}
      <SidebarRail
        chats={chats}
        activeChatId={activeChatId}
        personas={personas}
        settings={settings}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onSelectChat={(id) => setActiveChatId(id)}
        onDeleteChat={async (id) => {
          await api.deleteChat(id);
          const remaining = await api.getChats();
          setChats(remaining);
          if (activeChatId === id) {
            setActiveChatId(remaining[0]?.id ?? null);
          }
        }}
        onOpenNewChat={() => setShowNewChatModal(true)}
        onOpenCharacters={() => setShowCharactersModal(true)}
        onOpenPersonas={() => setShowPersonasModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
      />

      {/* Main Workspace */}
      <div className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <TopHudBar
          detail={detail}
          personas={personas}
          sidebarCollapsed={sidebarCollapsed}
          activeDrawer={activeDrawer}
          ambientPlaying={ambient.isPlaying}
          onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
          onToggleDrawer={(tab) => setActiveDrawer((cur) => (cur === tab ? null : tab))}
          onChangePersona={async (pid) => {
            if (!activeChatId) return;
            await api.updateChat(activeChatId, { persona_id: pid });
            await refreshActiveChat(activeChatId);
          }}
          onToggleAmbient={() => {
            setAmbientEnabled((v) => !v);
            ambient.togglePlay();
          }}
        />

        {errorBanner && (
          <div className="mx-auto mt-3 flex max-w-2xl items-center justify-between gap-4 rounded-xl border border-red-400/40 bg-red-950/75 px-4 py-2 text-xs text-red-100 backdrop-blur-md">
            <span>{errorBanner}</span>
            <button onClick={() => setErrorBanner(null)} className="text-red-200 hover:text-white">
              Dismiss
            </button>
          </div>
        )}

        {detail ? (
          <>
            <ChatStage
              messages={detail.messages}
              participants={detail.participants}
              brutalParts={detail.brutalParts}
              glassOpacity={glassOpacity}
              streamingMessageId={streamingMessageId}
              statusBanner={statusBanner}
              onSwipe={async (messageId, swipeIdx) => {
                const res = await api.updateMessage(detail.chat.id, messageId, {
                  active_swipe: swipeIdx,
                });
                setDetail((prev) =>
                  prev
                    ? {
                        ...prev,
                        messages: prev.messages.map((m) =>
                          m.id === messageId ? res.message : m
                        ),
                        memoryStatus: res.memoryStatus,
                      }
                    : prev
                );
              }}
              onEditMessage={async (messageId, newContent) => {
                const res = await api.updateMessage(detail.chat.id, messageId, {
                  content: newContent,
                });
                setDetail((prev) =>
                  prev
                    ? {
                        ...prev,
                        messages: prev.messages.map((m) =>
                          m.id === messageId ? res.message : m
                        ),
                        memoryStatus: res.memoryStatus,
                      }
                    : prev
                );
              }}
              onRegenerate={(messageId) =>
                void runStream({ mode: 'regenerate', targetMessageId: messageId })
              }
              onContinue={(messageId) =>
                void runStream({ mode: 'continue', targetMessageId: messageId })
              }
              onBranch={async (messageId) => {
                const branched = await api.branchChat(detail.chat.id, messageId);
                setActiveChatId(branched.chat.id);
                setDetail(branched);
                setChats(await api.getChats());
              }}
              onDeleteMessage={async (messageId) => {
                await api.deleteMessage(detail.chat.id, messageId);
                await refreshActiveChat(detail.chat.id);
              }}
              onOpenMemoryDrawer={() => setActiveDrawer('memory')}
            />

            <ComposerBar
              isStreaming={streamingMessageId !== null}
              isGroup={detail.chat.is_group}
              narratorEnabled={detail.chat.narrator_enabled}
              participants={detail.participants}
              glassOpacity={glassOpacity}
              onSend={(text, isOoc, speakerTarget) =>
                void runStream({
                  mode: 'send',
                  userText: text,
                  isOoc,
                  speakerType: speakerTarget.type === 'narrator' ? 'narrator' : 'character',
                  targetCharacterId: speakerTarget.characterId ?? null,
                })
              }
              onNextTurn={(speakerTarget) =>
                void runStream({
                  mode: 'group_next',
                  speakerType: speakerTarget.type === 'narrator' ? 'narrator' : 'character',
                  targetCharacterId: speakerTarget.characterId ?? null,
                })
              }
              onStop={() => abortRef.current?.abort()}
            />
          </>
        ) : (
          /* Clean Empty Onboarding Stage */
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="w-full max-w-xl rounded-3xl border border-white/10 bg-black/50 p-8 text-center backdrop-blur-2xl">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border accent-border accent-bg-soft">
                <Sparkles className="h-6 w-6 accent-text" />
              </div>
              <h2 className="mt-4 font-display text-3xl text-white">
                Velvet Adaptive Roleplay Studio
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-white/60">
                A calm, scenario-adaptive canvas connected directly to your Gemini account—with
                multi-chat switching, SillyTavern card &amp; ambient import, and{' '}
                <span className="text-white/90">Brutal Memory</span> to lock plot continuity and
                every character&apos;s talking pattern.
              </p>

              <div className="mt-6 grid gap-3 text-left sm:grid-cols-2">
                <button
                  onClick={() => setShowSettingsModal(true)}
                  className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition hover:border-white/25 hover:bg-white/[0.08]"
                >
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 accent-text" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {settings?.hasApiKey ? '1. Gemini Connected' : '1. Connect Gemini Key'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-white/50">
                      {settings?.hasApiKey
                        ? settings.apiKeyMasked
                        : 'Paste your Google AI Studio API key'}
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => setShowCharactersModal(true)}
                  className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition hover:border-white/25 hover:bg-white/[0.08]"
                >
                  <FolderSync className="mt-0.5 h-4 w-4 shrink-0 accent-text" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      2. Import Characters &amp; Worlds
                    </div>
                    <div className="mt-0.5 text-[11px] text-white/50">
                      {characters.length > 0
                        ? `${characters.length} characters ready`
                        : '1-click sync from SillyTavern or upload PNG'}
                    </div>
                  </div>
                </button>
              </div>

              <div className="mt-6 flex justify-center gap-3">
                <button
                  onClick={() => setShowNewChatModal(true)}
                  className="flex items-center gap-2 rounded-xl border accent-border accent-bg-soft px-5 py-2.5 text-xs font-medium text-white hover:bg-white/20"
                >
                  <Plus className="h-4 w-4 accent-text" /> Start Roleplay
                </button>
                <button
                  onClick={() => setShowCharactersModal(true)}
                  className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs text-white/80 hover:bg-white/10"
                >
                  <Users className="h-4 w-4" /> Browse Cast
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Right Slide-Over Drawer */}
      <RightDrawer
        tab={activeDrawer}
        detail={detail}
        onClose={() => setActiveDrawer(null)}
        onSelectTab={setActiveDrawer}
        onRefresh={() => void refreshActiveChat()}
        onOpenApiKeyModal={() => setShowSettingsModal(true)}
      />

      {/* Modals */}
      <CharacterStudioModal
        open={showCharactersModal}
        characters={characters}
        sillytavernPath={
          settings?.sillytavernPath || 'C:\\Users\\rsfor\\SillyTavern\\data\\default-user'
        }
        onClose={() => setShowCharactersModal(false)}
        onRefresh={refreshAll}
        onStartChatWith={(cid) => void handleStartChatWithChar(cid)}
      />

      <PersonaModal
        open={showPersonasModal}
        personas={personas}
        onClose={() => setShowPersonasModal(false)}
        onRefresh={refreshAll}
      />

      <NewChatModal
        open={showNewChatModal}
        characters={characters}
        personas={personas}
        onClose={() => setShowNewChatModal(false)}
        onCreate={async (opts) => {
          const created = await api.createChat(opts);
          setActiveChatId(created.chat.id);
          setDetail(created);
          setChats(await api.getChats());
        }}
      />

      <WelcomeSetupModal
        open={showSettingsModal}
        settings={settings}
        onClose={() => setShowSettingsModal(false)}
        onRefreshAll={refreshAll}
      />
    </div>
  );
}
