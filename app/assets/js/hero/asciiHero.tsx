import { useCallback, useEffect, useRef, useState } from 'react';
import { HERO_SCENES, HeroScene, POSTER_SCENE, shuffleScenes } from './heroScenes';
import {
  ASCII_RAMP,
  AsciiGrid,
  CropRect,
  applyHorizontalParallax,
  clamp,
  computeCameraCrop,
  computeCoverCrop,
  computeGridDimensions,
  renderPixelsToAsciiCanvas,
} from './asciiConverter';

interface CachedCrop {
  videoWidth: number;
  videoHeight: number;
  width: number;
  height: number;
  focalY: number;
  crop: CropRect;
}

export interface AsciiHeroProps {
  mp4Src?: string;
  webmSrc?: string;
  targetFps?: number;
  focalY?: number;
  ramp?: string;
}

const DEFAULT_TARGET_FPS = 20;
const CAMERA_RESPONSE_SECONDS = 0.12;
const DISSOLVE_SECONDS = 0.45;

type Playback = 'playing' | 'paused' | 'reduced' | 'failed';
const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function easeAxis(position: number, target: number, ease: number) {
  const next = position + (target - position) * ease;
  return Math.abs(target - next) < 0.001 ? target : next;
}

export function AsciiHero({
  mp4Src,
  webmSrc,
  targetFps = DEFAULT_TARGET_FPS,
  focalY: customFocalY,
  ramp = ASCII_RAMP,
}: AsciiHeroProps) {
  const singleSource = Boolean(mp4Src || webmSrc);
  const [playlist, setPlaylist] = useState(() => ({
    available: HERO_SCENES,
    queue: shuffleScenes(HERO_SCENES),
  }));
  const scene = singleSource ? POSTER_SCENE : playlist.queue[0];
  const loop = singleSource || playlist.available.length === 1;
  const focalY = customFocalY ?? scene.focalY;
  const [motionQuery] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia?.(MOTION_QUERY) : undefined
  );
  const [playback, setPlayback] = useState<Playback>(
    motionQuery?.matches ? 'reduced' : 'playing'
  );
  const isPlaying = playback === 'playing';
  const hasVideo = isPlaying || playback === 'paused';
  const [visible, setVisible] = useState(
    () =>
      typeof IntersectionObserver === 'undefined' &&
      typeof document !== 'undefined' &&
      !document.hidden
  );
  const [displayedScene, setDisplayedScene] = useState<HeroScene | null>(null);
  const isReady = displayedScene !== null;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const samplerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const samplerCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const displayCtxRef = useRef<CanvasRenderingContext2D | null>(null);

  const gridRef = useRef<AsciiGrid | null>(null);
  const cropCacheRef = useRef<CachedCrop | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const lastVideoTimeRef = useRef<number | null>(null);
  const outgoingFrame = useRef<ImageData | null>(null);
  const camera = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });

  const advanceScene = (failed = false) => {
    const available = failed
      ? playlist.available.filter((clip) => clip !== scene)
      : playlist.available;
    if (singleSource || !available.length) {
      setPlayback('failed');
      return;
    }

    // Keep only the tiny sampled frame for the dissolve, never a second video.
    const grid = gridRef.current;
    const sampler = samplerCtxRef.current;
    if (grid && sampler && isReady && !motionQuery?.matches) {
      outgoingFrame.current = sampler.getImageData(0, 0, grid.cols, grid.rows);
    }
    const remaining = playlist.queue.slice(1);
    setPlaylist({
      available,
      queue: remaining.length ? remaining : shuffleScenes(available, scene),
    });
  };

  const moveCamera = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType !== 'mouse' || motionQuery?.matches) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    if (!width || !height) return;
    camera.current.targetX = clamp(((event.clientX - left) / width) * 2 - 1, -1, 1);
    camera.current.targetY = clamp(((event.clientY - top) / height) * 2 - 1, -1, 1);
  };

  const resetCamera = useCallback(() => {
    camera.current.targetX = 0;
    camera.current.targetY = 0;
  }, []);

  useEffect(() => {
    const onMotionChange = ({ matches }: MediaQueryListEvent) => {
      if (matches) camera.current = { x: 0, y: 0, targetX: 0, targetY: 0 };
      setPlayback((mode) => {
        if (mode === 'paused' || mode === 'failed') return mode;
        return matches ? 'reduced' : 'playing';
      });
    };
    motionQuery?.addEventListener?.('change', onMotionChange);
    return () => motionQuery?.removeEventListener?.('change', onMotionChange);
  }, [motionQuery]);

  useEffect(() => {
    let inView = typeof IntersectionObserver === 'undefined';
    const syncVisibility = () => setVisible(inView && !document.hidden);
    let observer: IntersectionObserver | undefined;
    if (!inView && containerRef.current) {
      observer = new IntersectionObserver((entries) => {
        inView = entries[entries.length - 1].isIntersecting;
        syncVisibility();
      });
      observer.observe(containerRef.current);
    }
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  const getDisplayCtx = useCallback(
    (canvas: HTMLCanvasElement): CanvasRenderingContext2D | null => {
      if (!displayCtxRef.current) {
        displayCtxRef.current =
          canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
      }
      return displayCtxRef.current;
    },
    []
  );

  const drawFrame = useCallback(
    (force = false, mediaTime?: number) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const grid = gridRef.current;
      const { width, height } = sizeRef.current;

      if (
        !video ||
        !canvas ||
        !grid ||
        width <= 0 ||
        height <= 0 ||
        video.readyState < 2 ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        return;
      }

      const timestamp = mediaTime ?? video.currentTime;
      const previous = lastVideoTimeRef.current;
      const fps = Math.max(1, targetFps);
      if (
        !force &&
        previous !== null &&
        Math.round(previous * fps) === Math.round(timestamp * fps)
      ) {
        return;
      }

      let sampler = samplerCanvasRef.current;
      if (!sampler) {
        sampler = document.createElement('canvas');
        samplerCanvasRef.current = sampler;
      }

      if (sampler.width !== grid.cols || sampler.height !== grid.rows) {
        sampler.width = grid.cols;
        sampler.height = grid.rows;
      }

      let samplerCtx = samplerCtxRef.current;
      if (!samplerCtx) {
        samplerCtx =
          sampler.getContext('2d', { willReadFrequently: true }) ??
          sampler.getContext('2d');
        samplerCtxRef.current = samplerCtx;
      }

      const displayCtx = getDisplayCtx(canvas);
      if (!samplerCtx || !displayCtx) {
        return;
      }

      let cachedCrop = cropCacheRef.current;
      if (
        !cachedCrop ||
        cachedCrop.videoWidth !== video.videoWidth ||
        cachedCrop.videoHeight !== video.videoHeight ||
        cachedCrop.width !== width ||
        cachedCrop.height !== height ||
        cachedCrop.focalY !== focalY
      ) {
        cachedCrop = {
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          width,
          height,
          focalY,
          crop: computeCoverCrop(
            video.videoWidth,
            video.videoHeight,
            width,
            height,
            focalY
          ),
        };
        cropCacheRef.current = cachedCrop;
      }
      const view = camera.current;
      if (view.x !== view.targetX || view.y !== view.targetY) {
        const dt = previous !== null && timestamp > previous
          ? timestamp - previous
          : 1 / fps;
        const ease = 1 - Math.exp(-dt / CAMERA_RESPONSE_SECONDS);
        view.x = easeAxis(view.x, view.targetX, ease);
        view.y = easeAxis(view.y, view.targetY, ease);
      }
      const crop = computeCameraCrop(cachedCrop.crop, video.videoHeight, view.y);

      samplerCtx.drawImage(
        video,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        grid.cols,
        grid.rows
      );

      const imageData = samplerCtx.getImageData(0, 0, grid.cols, grid.rows);
      const outgoing = outgoingFrame.current;
      if (outgoing) {
        if (
          timestamp >= DISSOLVE_SECONDS ||
          outgoing.width !== grid.cols ||
          outgoing.height !== grid.rows
        ) {
          outgoingFrame.current = null;
        } else {
          const mix = timestamp / DISSOLVE_SECONDS;
          const pixels = imageData.data;
          for (let i = 0; i < pixels.length; i++) {
            pixels[i] = outgoing.data[i] * (1 - mix) + pixels[i] * mix;
          }
        }
      }
      if (view.x !== 0) {
        applyHorizontalParallax(imageData.data, grid, crop, video.videoHeight, scene, view.x);
      }
      renderPixelsToAsciiCanvas(
        displayCtx,
        imageData.data,
        grid,
        width,
        height,
        ramp
      );
      if (previous === null) setDisplayedScene(scene);
      lastVideoTimeRef.current = timestamp;
    },
    [focalY, getDisplayCtx, ramp, targetFps, scene]
  );

  useEffect(() => {
    lastVideoTimeRef.current = null;
    if (!hasVideo) {
      outgoingFrame.current = null;
      setDisplayedScene(null);
      return;
    }
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!visible || !container || !canvas || !video) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (
        gridRef.current &&
        canvas.width === pixelWidth &&
        canvas.height === pixelHeight &&
        sizeRef.current.width === width &&
        sizeRef.current.height === height
      ) {
        return;
      }

      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      getDisplayCtx(canvas)?.setTransform(dpr, 0, 0, dpr, 0, 0);
      sizeRef.current = { width, height };
      gridRef.current = computeGridDimensions(width, height);
      drawFrame(true);
    };

    gridRef.current = null;
    resize();
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(resize)
      : null;
    if (observer) observer.observe(container);
    else window.addEventListener('resize', resize);

    const onSeeked = () => drawFrame(true);
    video.addEventListener('seeked', onSeeked);
    return () => {
      video.removeEventListener('seeked', onSeeked);
      if (observer) observer.disconnect();
      else window.removeEventListener('resize', resize);
    };
  }, [drawFrame, getDisplayCtx, visible, hasVideo]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !visible || !isPlaying) {
      resetCamera();
      if (!video || !visible) {
        camera.current.x = 0;
        camera.current.y = 0;
      }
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
      drawFrame(false, frame?.mediaTime);
      schedule();
    };

    video.muted = true;
    video.play()?.catch(() => {
      if (!cancelled) {
        setPlayback((mode) => mode === 'playing' ? 'paused' : mode);
      }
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
  }, [visible, isPlaying, drawFrame, resetCamera]);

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
          <source src={webmSrc ?? scene.webm} type="video/webm" />
          <source
            src={mp4Src ?? scene.mp4}
            type="video/mp4"
            onError={() => advanceScene(true)}
          />
        </video>
      )}

      <canvas
        ref={canvasRef}
        className="ascii-hero__canvas"
        aria-hidden="true"
        onPointerMove={isPlaying && visible && isReady ? moveCamera : undefined}
        onPointerLeave={resetCamera}
        onPointerCancel={resetCamera}
      />

      <span className="place">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="2.6" />
        </svg>
        {(displayedScene ?? POSTER_SCENE).caption}
      </span>

      {playback !== 'failed' && (
        <button
          type="button"
          className="ascii-hero__toggle"
          onClick={() => setPlayback(isPlaying ? 'paused' : 'playing')}
          aria-label={isPlaying ? 'Pause ASCII animation' : 'Play ASCII animation'}
          aria-pressed={!isPlaying}
        >
          <svg
            className="ascii-hero__toggle-icon"
            viewBox="0 0 12 12"
            width="10"
            height="10"
            fill="currentColor"
            aria-hidden="true"
          >
            {isPlaying ? (
              <path d="M2 1.5h3v9H2zM7 1.5h3v9H7z" />
            ) : (
              <polygon points="2.5,1.5 10.5,6 2.5,10.5" />
            )}
          </svg>
          <span>{isPlaying ? 'Pause' : 'Play'}</span>
        </button>
      )}
    </div>
  );
}

export default AsciiHero;
