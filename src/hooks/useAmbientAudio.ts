import { useEffect, useRef, useState } from 'react';

export function useAmbientAudio(
  ambientUrl: string,
  volume: number,
  enabled: boolean
) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [blockedByAutoplay, setBlockedByAutoplay] = useState(false);

  useEffect(() => {
    const audio = new Audio();
    audio.loop = true;
    audioRef.current = audio;
    return () => {
      audio.pause();
      audio.src = '';
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = Math.min(1, Math.max(0, volume));
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!ambientUrl || !enabled) {
      audio.pause();
      setIsPlaying(false);
      setBlockedByAutoplay(false);
      return;
    }

    const absTarget = new URL(ambientUrl, window.location.origin).href;
    if (audio.src !== absTarget) {
      audio.src = ambientUrl;
    }

    audio
      .play()
      .then(() => {
        setIsPlaying(true);
        setBlockedByAutoplay(false);
      })
      .catch(() => {
        setIsPlaying(false);
        setBlockedByAutoplay(true);
      });
  }, [ambientUrl, enabled]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !ambientUrl) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setBlockedByAutoplay(false);
        })
        .catch(() => setBlockedByAutoplay(true));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  return { isPlaying, blockedByAutoplay, togglePlay };
}
