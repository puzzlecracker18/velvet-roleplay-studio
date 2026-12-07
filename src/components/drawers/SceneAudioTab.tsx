import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, Lock, Music, Unlock, Upload } from 'lucide-react';
import type { AmbientAsset, BackgroundAsset, ChatDetail } from '../../types';
import { api } from '../../api';

interface SceneAudioTabProps {
  detail: ChatDetail;
  onRefresh: () => void;
}

export const SceneAudioTab: React.FC<SceneAudioTabProps> = ({ detail, onRefresh }) => {
  const { chat } = detail;
  const [backgrounds, setBackgrounds] = useState<BackgroundAsset[]>([]);
  const [ambientTracks, setAmbientTracks] = useState<AmbientAsset[]>([]);

  const loadAssets = async () => {
    const [bgs, ambs] = await Promise.all([api.getBackgrounds(), api.getAmbientTracks()]);
    setBackgrounds(bgs);
    setAmbientTracks(ambs);
  };

  useEffect(() => {
    void loadAssets();
  }, []);

  const update = async (patch: Record<string, unknown>) => {
    await api.updateChat(chat.id, patch);
    onRefresh();
  };

  const handleSelectBackground = async (bg: BackgroundAsset | null) => {
    if (!bg) {
      await update({
        background_url: '',
        ...(chat.ambient_locked ? {} : { ambient_url: '' }),
      });
      return;
    }
    const patch: Record<string, unknown> = { background_url: bg.url };
    if (!chat.ambient_locked) {
      patch.ambient_url = bg.matchedAmbientUrl || '';
    }
    await update(patch);
  };

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const uploaded = await api.uploadBackground(file);
    await loadAssets();
    await update({ background_url: uploaded.url });
  };

  const handleUploadAmbient = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const uploaded = await api.uploadAmbient(file);
    await loadAssets();
    await update({ ambient_url: uploaded.url });
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Atmosphere Sliders */}
      <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-white/60">
          Chameleon Glass &amp; Atmosphere
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-white/70">
            <span>Background Blur</span>
            <span className="font-mono-code">{chat.background_blur}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={28}
            value={chat.background_blur}
            onChange={(e) => update({ background_blur: Number(e.target.value) })}
            className="mt-1 w-full accent-white"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-white/70">
            <span>Scene Dimming</span>
            <span className="font-mono-code">{Math.round(chat.background_dim * 100)}%</span>
          </div>
          <input
            type="range"
            min={15}
            max={90}
            value={Math.round(chat.background_dim * 100)}
            onChange={(e) => update({ background_dim: Number(e.target.value) / 100 })}
            className="mt-1 w-full accent-white"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-white/70">
            <span>Bubble Glass Opacity</span>
            <span className="font-mono-code">{Math.round(chat.glass_opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={25}
            max={92}
            value={Math.round(chat.glass_opacity * 100)}
            onChange={(e) => update({ glass_opacity: Number(e.target.value) / 100 })}
            className="mt-1 w-full accent-white"
          />
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] text-white/70">Accent Color (Auto from scene if blank)</span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={chat.accent_color || '#d6b88a'}
              onChange={(e) => update({ accent_color: e.target.value })}
              className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent"
            />
            {chat.accent_color && (
              <button
                onClick={() => update({ accent_color: '' })}
                className="rounded border border-white/10 px-2 py-0.5 text-[10px] text-white/65 hover:text-white"
              >
                Auto
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Ambient Audio Controls */}
      <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/60">
            <Music className="h-3.5 w-3.5 accent-text" />
            Dynamic Ambient Audio
          </div>
          <button
            onClick={() => update({ ambient_locked: !chat.ambient_locked })}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-white/80 hover:bg-white/10"
            title="Lock keeps current track even when scene background changes"
          >
            {chat.ambient_locked ? (
              <>
                <Lock className="h-3 w-3 text-amber-300" /> Locked
              </>
            ) : (
              <>
                <Unlock className="h-3 w-3" /> Auto-Sync
              </>
            )}
          </button>
        </div>

        <select
          value={chat.ambient_url}
          onChange={(e) => update({ ambient_url: e.target.value })}
          className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none"
        >
          <option value="">Silent (None)</option>
          {ambientTracks.map((t) => (
            <option key={t.url} value={t.url}>
              {t.label}
            </option>
          ))}
        </select>

        <div>
          <div className="flex justify-between text-[11px] text-white/70">
            <span>Ambient Volume</span>
            <span className="font-mono-code">{Math.round(chat.ambient_volume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(chat.ambient_volume * 100)}
            onChange={(e) => update({ ambient_volume: Number(e.target.value) / 100 })}
            className="mt-1 w-full accent-white"
          />
        </div>

        <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 py-2 text-[11px] text-white/65 hover:border-white/30 hover:text-white">
          <Upload className="h-3.5 w-3.5" />
          Upload Ambient Audio (.mp3/.ogg/.wav)
          <input type="file" accept="audio/*" onChange={handleUploadAmbient} className="hidden" />
        </label>
      </div>

      {/* Scene Background Gallery */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/60">
            <ImageIcon className="h-3.5 w-3.5 accent-text" />
            Scene Backgrounds ({backgrounds.length})
          </div>
          <label className="flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/80 hover:bg-white/15">
            <Upload className="h-3 w-3" /> Upload
            <input type="file" accept="image/*" onChange={handleUploadBg} className="hidden" />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => handleSelectBackground(null)}
            className={`flex h-20 items-center justify-center rounded-xl border text-[11px] transition ${
              !chat.background_url
                ? 'accent-border bg-white/15 text-white'
                : 'border-white/10 bg-black/40 text-white/55 hover:border-white/25'
            }`}
          >
            Minimal Obsidian
          </button>
          {backgrounds.map((bg) => {
            const active = chat.background_url === bg.url;
            return (
              <button
                key={bg.url}
                onClick={() => handleSelectBackground(bg)}
                className={`group relative h-20 overflow-hidden rounded-xl border text-left transition ${
                  active ? 'accent-border ring-1 ring-white/40' : 'border-white/10 hover:border-white/30'
                }`}
              >
                <img src={bg.url} alt={bg.label} className="h-full w-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-2 py-1 text-[10px] text-white">
                  <div className="truncate">{bg.label}</div>
                </div>
                {bg.matchedAmbientUrl && (
                  <span
                    title="Has matching ambient sound"
                    className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 text-white/85"
                  >
                    <Music className="h-2.5 w-2.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
