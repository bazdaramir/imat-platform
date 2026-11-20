import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Maximize, Minimize } from 'lucide-react';
import type { VideoSessionDto } from '@imat/shared';
import { api } from '../api';
import { cn } from '../cn';
import { t } from '../i18n';

const rand = (min: number, max: number) => min + Math.random() * (max - min);

/**
 * Exam-analysis player (CR-01 §8). HLS (AES-128) through hls.js; the playlist link is renewed every few
 * minutes; there is no media URL to copy. A personal watermark (name, national ID, username) is drawn on a
 * canvas inside the same container as the video, so it stays visible in full screen, and moves to a random
 * spot every 5–10 seconds. This deters sharing and shows who leaked a recording; it cannot stop one.
 */
export function VideoPlayer({ videoId, className }: { videoId: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const session = useRef<VideoSessionDto | null>(null);
  const pos = useRef({ x: 0.1, y: 0.15 });
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState(false);

  const draw = useCallback(() => {
    const c = canvas.current;
    const s = session.current;
    if (!c || !s) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    // Big and faint: large letters are hard to crop or paint over without leaving a trace, and a faint
    // fill stays out of the way of the lesson. A second copy sits in the opposite corner, so removing
    // one of them is not enough.
    const size = Math.max(20, Math.min(40, w / 22));
    g.font = `700 ${size}px system-ui, sans-serif`;
    g.textBaseline = 'top';
    const text = s.watermark.text;
    const tw = Math.min(g.measureText(text).width, w - 8);
    const place = (px: number, py: number) => ({
      x: Math.max(4, Math.min(w - tw - 4, px * (w - tw))),
      y: Math.max(4, Math.min(h - size - 40, py * (h - size - 48))),
    });
    g.lineWidth = Math.max(2, size / 12);
    g.lineJoin = 'round';
    for (const at of [
      place(pos.current.x, pos.current.y),
      place(1 - pos.current.x, 1 - pos.current.y),
    ]) {
      g.strokeStyle = 'rgba(0,0,0,0.14)';
      g.strokeText(text, at.x, at.y, w - 8);
      g.fillStyle = 'rgba(255,255,255,0.24)';
      g.fillText(text, at.x, at.y, w - 8);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    let hls: Hls | null = null;
    let renewTimer: number | undefined;
    let moveTimer: number | undefined;
    let guardTimer: number | undefined;
    const el = video.current!;

    const move = () => {
      const s = session.current;
      pos.current = { x: Math.random(), y: Math.random() };
      draw();
      moveTimer = window.setTimeout(
        move,
        rand(s?.watermark.moveMinMs ?? 5000, s?.watermark.moveMaxMs ?? 10000),
      );
    };

    const start = async () => {
      try {
        const s = await api<VideoSessionDto>(`/videos/${videoId}/session`, {
          method: 'POST',
          body: {},
        });
        if (!alive) return;
        session.current = s;
        move();
        const renewIn = Math.max(30_000, new Date(s.expiresAt).getTime() - Date.now() - 60_000);
        const renew = async () => {
          try {
            const r = await api<VideoSessionDto>(`/videos/${videoId}/session`, {
              method: 'POST',
              body: { renew: true },
            });
            session.current = { ...r, watermark: r.watermark };
            renewTimer = window.setTimeout(renew, 4 * 60_000);
          } catch {
            renewTimer = window.setTimeout(renew, 15_000);
          }
        };
        renewTimer = window.setTimeout(renew, renewIn);

        if (Hls.isSupported()) {
          hls = new Hls({
            enableWorker: false,
            // Always ask with the newest token (the path segment after the video id).
            xhrSetup: (xhr, url) => {
              const tok = session.current?.token;
              if (!tok) return;
              const fixed = url.replace(
                new RegExp(`(/video/${videoId}/)[^/]+(/)`),
                (_m, a: string, b: string) => `${a}${tok}${b}`,
              );
              if (fixed !== url) xhr.open('GET', fixed, true);
            },
          });
          hls.on(Hls.Events.ERROR, (_e, d) => {
            if (d.fatal) setError(t('video.playError'));
          });
          hls.loadSource(s.playlistUrl);
          hls.attachMedia(el);
        } else if (el.canPlayType('application/vnd.apple.mpegurl')) {
          el.src = s.playlistUrl; // Safari: native HLS; a lapsed link is renewed below on error.
          el.addEventListener('error', async () => {
            const at = el.currentTime;
            try {
              const r = await api<VideoSessionDto>(`/videos/${videoId}/session`, {
                method: 'POST',
                body: { renew: true },
              });
              session.current = r;
              el.src = r.playlistUrl;
              el.currentTime = at;
              void el.play();
            } catch {
              setError(t('video.playError'));
            }
          });
        } else {
          setError(t('video.unsupported'));
        }

        // The watermark is part of the deal: if it is hidden or removed, playback stops.
        guardTimer = window.setInterval(() => {
          const c = canvas.current;
          const cs = c ? getComputedStyle(c) : null;
          if (
            !c ||
            !c.isConnected ||
            !box.current?.contains(c) ||
            cs?.display === 'none' ||
            cs?.visibility === 'hidden' ||
            Number(cs?.opacity) < 0.5
          ) {
            el.pause();
            setError(t('video.watermarkRemoved'));
          }
        }, 1500);
      } catch {
        if (alive) setError(t('video.notAvailable'));
      }
    };
    void start();
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    const onFs = () => {
      setFull(document.fullscreenElement === box.current);
      draw();
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      alive = false;
      window.clearTimeout(renewTimer);
      window.clearTimeout(moveTimer);
      window.clearInterval(guardTimer);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onFs);
      hls?.destroy();
      el.removeAttribute('src');
    };
  }, [videoId, draw]);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.current?.requestFullscreen();
  };

  return (
    <div
      ref={box}
      data-testid="video-box"
      className={cn('relative aspect-video w-full overflow-hidden rounded-xl bg-black', className)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <video
        ref={video}
        controls
        playsInline
        // The native full-screen button would show the bare video without the watermark.
        controlsList="nodownload nofullscreen noremoteplayback"
        disablePictureInPicture
        disableRemotePlayback
        className="h-full w-full"
        data-testid="video-el"
      />
      <canvas
        ref={canvas}
        aria-hidden
        data-testid="video-watermark"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      <button
        type="button"
        onClick={toggleFull}
        aria-label={full ? t('video.exitFull') : t('video.full')}
        className="absolute right-2 top-2 rounded-lg bg-black/50 p-2 text-white hover:bg-black/70"
      >
        {full ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
      </button>
      {error ? (
        <div
          role="alert"
          data-testid="video-error"
          className="absolute inset-0 flex items-center justify-center bg-black/85 p-6 text-center text-sm text-white"
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}
