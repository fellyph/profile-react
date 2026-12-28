import { type ComponentProps, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useReducedMotion } from '../useReducedMotion';
import { HeroRenderer } from './heroRenderer';
import { HERO_SCENES, type HeroScene, POSTER_SCENE, shuffleScenes } from './heroScenes';
import { useCameraPointer } from './useCameraPointer';

const PAUSE_ICON = 'M2 1.5h3v9H2zM7 1.5h3v9H7z';
const PLAY_ICON = 'M2.5 1.5 10.5 6l-8 4.5z';
const NEXT_ICON = 'M1.5 1.5 8 6l-6.5 4.5zM8.5 1.5h2v9h-2z';

function Control({ icon, children, ...button }: ComponentProps<'button'> & { icon: string }) {
  return (
    <button type="button" {...button}>
      <svg
        className="ascii-hero__toggle-icon"
        viewBox="0 0 12 12"
        width="10"
        height="10"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d={icon} />
      </svg>
      <span>{children}</span>
    </button>
  );
}

export default function AsciiHero() {
  const [renderer] = useState(() => new HeroRenderer());
  const [playlist, setPlaylist] = useState(() => ({
    available: HERO_SCENES,
    queue: shuffleScenes(HERO_SCENES),
  }));
  const scene = playlist.queue[0];
  const loop = playlist.available.length === 1;

  // 'auto' plays unless the visitor prefers reduced motion.
  const [playback, setPlayback] = useState<'auto' | 'playing' | 'paused' | 'failed'>('auto');
  const reduceMotion = useReducedMotion(() => {
    renderer.resetCamera();
    renderer.clear();
    setPlayback((mode) => (mode === 'playing' ? 'auto' : mode));
  });
  const isPlaying = playback === 'playing' || (playback === 'auto' && !reduceMotion);
  const hasVideo = isPlaying || playback === 'paused';

  const [visible, setVisible] = useState(false);
  const [displayedScene, setDisplayedScene] = useState<HeroScene | null>(null);
  const isReady = displayedScene !== null;

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const samplerRef = useRef<HTMLCanvasElement>(null);

  const { hasDragged, release, handlers } = useCameraPointer(
    renderer.camera,
    isPlaying && visible && isReady && !reduceMotion
  );

  const advanceScene = (failed = false) => {
    const available = failed
      ? playlist.available.filter((clip) => clip !== scene)
      : playlist.available;
    if (!available.length) {
      setPlayback('failed');
      return;
    }

    if (!reduceMotion) renderer.sweepFromCurrent();
    const remaining = playlist.queue.slice(1);
    setPlaylist({
      available,
      queue: remaining.length ? remaining : shuffleScenes(available, scene),
    });
  };

  const nextScene = () => {
    // The clip chosen by the last tap is still loading.
    if (displayedScene !== scene) return;
    advanceScene();
    setPlayback('playing');
  };

  const drawFrame = useEffectEvent((options?: { force?: boolean; mediaTime?: number }) => {
    const video = videoRef.current;
    const sampler = samplerRef.current;
    if (!video || !sampler) return;
    if (renderer.draw({ video, sampler, scene, still: reduceMotion, ...options })) {
      setDisplayedScene(scene);
    }
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let inView = false;
    const syncVisibility = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver((entries) => {
      inView = entries[entries.length - 1].isIntersecting;
      syncVisibility();
    });
    observer.observe(container);
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  useEffect(() => {
    renderer.restart();
    if (!hasVideo) {
      renderer.clear();
      setDisplayedScene(null);
      return;
    }
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!visible || !container || !canvas || !video) return;

    const redraw = () => drawFrame({ force: true });
    const resize = () => {
      if (renderer.resize(canvas, container.getBoundingClientRect())) redraw();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    video.addEventListener('seeked', redraw);
    return () => {
      video.removeEventListener('seeked', redraw);
      observer.disconnect();
    };
  }, [renderer, scene, visible, hasVideo]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !visible || !isPlaying) {
      release();
      return;
    }

    let cancelled = false;
    let frameId: number | undefined;
    const hasVideoFrames = typeof video.requestVideoFrameCallback === 'function';
    const schedule = () => {
      frameId = hasVideoFrames
        ? video.requestVideoFrameCallback(tick)
        : requestAnimationFrame(tick);
    };
    const tick = (_now: number, frame?: VideoFrameCallbackMetadata) => {
      if (cancelled) return;
      drawFrame({ mediaTime: frame?.mediaTime });
      schedule();
    };

    video.muted = true;
    video.play()?.catch(() => {
      if (!cancelled) setPlayback((mode) => (mode === 'failed' ? mode : 'paused'));
    });
    if (hasVideoFrames || video.readyState >= 2) schedule();
    else video.addEventListener('loadeddata', schedule, { once: true });

    return () => {
      cancelled = true;
      video.removeEventListener('loadeddata', schedule);
      if (frameId !== undefined) {
        if (hasVideoFrames) video.cancelVideoFrameCallback(frameId);
        else cancelAnimationFrame(frameId);
      }
      video.pause();
    };
  }, [scene, visible, isPlaying, release]);

  return (
    <div
      ref={containerRef}
      className={`ascii-hero__stage${isReady ? ' ascii-hero__stage--ready' : ''}`}
    >
      {hasVideo && (
        <video
          key={scene.id}
          ref={videoRef}
          className="ascii-hero__video"
          muted
          loop={loop}
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
          onEnded={loop ? undefined : () => advanceScene()}
          onError={(event) => {
            if (event.target === event.currentTarget) advanceScene(true);
          }}
        >
          <source src={scene.av1} type={'video/mp4; codecs="av01.0.01M.08"'} />
          <source src={scene.webm} type="video/webm" />
          <source src={scene.mp4} type="video/mp4" onError={() => advanceScene(true)} />
        </video>
      )}

      <canvas ref={canvasRef} className="ascii-hero__canvas" aria-hidden="true" {...handlers} />
      <canvas ref={samplerRef} className="ascii-hero__glow" aria-hidden="true" />

      <span className="place">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="2.6" />
        </svg>
        {(displayedScene ?? POSTER_SCENE).caption}
      </span>

      {isPlaying && isReady && !hasDragged && !reduceMotion && (
        <span className="ascii-hero__hint" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M7 8l-4 4 4 4M17 8l4 4-4 4M3 12h18" />
          </svg>
          Drag to look around
        </span>
      )}

      {playback !== 'failed' && (
        <div className="ascii-hero__controls">
          {isReady && !loop && (
            <Control
              icon={NEXT_ICON}
              className="ascii-hero__toggle ascii-hero__next"
              onClick={nextScene}
              aria-label="Next beach"
              aria-busy={displayedScene !== scene}
            >
              Next
            </Control>
          )}
          <Control
            icon={isPlaying ? PAUSE_ICON : PLAY_ICON}
            className="ascii-hero__toggle"
            onClick={() => setPlayback(isPlaying ? 'paused' : 'playing')}
            aria-label={isPlaying ? 'Pause ASCII animation' : 'Play ASCII animation'}
          >
            {isPlaying ? 'Pause' : 'Play'}
          </Control>
        </div>
      )}
    </div>
  );
}
