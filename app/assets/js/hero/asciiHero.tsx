import { useCallback, useEffect, useRef, useState } from 'react';
import { FrameBudget } from './frameBudget';
import {
  advanceCamera,
  cameraView,
  createCamera,
  dragCamera,
  projectScene,
  steerCamera,
} from './heroCamera';
import { GlyphPicker, SAMPLES_X, SAMPLES_Y } from './glyphPicker';
import { HERO_SCENES, HeroScene, POSTER_SCENE, shuffleScenes } from './heroScenes';
import { sweepScene } from './sceneSweep';
import {
  ASCII_RAMP,
  AsciiGrid,
  CropRect,
  clamp,
  computeCameraCrop,
  computeCoverCrop,
  computeGridDimensions,
  renderAsciiCanvas,
} from './asciiConverter';

interface CachedCrop {
  videoWidth: number;
  videoHeight: number;
  width: number;
  height: number;
  focalY: number;
  crop: CropRect;
}

interface Drag {
  pointerId: number;
  lastX: number;
  lastY: number;
  view: { x: number; y: number; pan: number } | null;
}

export interface AsciiHeroProps {
  mp4Src?: string;
  webmSrc?: string;
  targetFps?: number;
  focalY?: number;
  ramp?: string;
}

const DEFAULT_TARGET_FPS = 20;
const SWEEP_SECONDS = 0.9;
// Sideways travel that tells a drag from a tap or the start of a page scroll.
const DRAG_SLOP = 8;
// Share of the hero's width that turns the camera from the center to its limit.
const DRAG_REACH = 0.35;

type Playback = 'playing' | 'paused' | 'reduced' | 'failed';
const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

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
  const [hasDragged, setHasDragged] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Holds the projected frame. CSS stretches it over the text as a glow.
  const samplerRef = useRef<HTMLCanvasElement | null>(null);
  const samplerCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const displayCtxRef = useRef<CanvasRenderingContext2D | null>(null);

  const budget = useRef(new FrameBudget()).current;
  const pickerRef = useRef<{ ramp: string; picker: GlyphPicker } | null>(null);
  const gridRef = useRef<AsciiGrid | null>(null);
  const cropCacheRef = useRef<CachedCrop | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const lastVideoTimeRef = useRef<number | null>(null);
  const projectedFrame = useRef<ImageData | null>(null);
  const outgoingFrame = useRef<ImageData | null>(null);
  const camera = useRef(createCamera());
  const drag = useRef<Drag | null>(null);

  const advanceScene = (failed = false) => {
    const available = failed
      ? playlist.available.filter((clip) => clip !== scene)
      : playlist.available;
    if (singleSource || !available.length) {
      setPlayback('failed');
      return;
    }

    // Sweep over the last projected view, with the outgoing scene's own horizon.
    if (projectedFrame.current && !motionQuery?.matches) {
      outgoingFrame.current = projectedFrame.current;
      projectedFrame.current = null;
    }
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

  const startDrag = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return;
    const { pointerId, clientX, clientY } = event;
    drag.current = { pointerId, lastX: clientX, lastY: clientY, view: null };
  };

  const moveCamera = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (motionQuery?.matches) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    if (!width || !height) return;
    if (event.pointerType !== 'mouse') {
      const gesture = drag.current;
      if (gesture?.pointerId !== event.pointerId) return;
      const dx = event.clientX - gesture.lastX;
      const dy = event.clientY - gesture.lastY;
      if (!gesture.view) {
        if (Math.abs(dx) < DRAG_SLOP) return;
        // Pick the scene up where the camera is, without a jump.
        gesture.view = cameraView(camera.current);
        setHasDragged(true);
      } else {
        // The scene follows the finger, so the camera turns the other way.
        const reach = width * DRAG_REACH;
        gesture.view = {
          x: clamp(gesture.view.x - dx / reach, -1, 1),
          y: clamp(gesture.view.y - dy / reach, -1, 1),
          pan: clamp(gesture.view.pan - dx / reach, -1, 1),
        };
      }
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
      dragCamera(camera.current, gesture.view, true);
      return;
    }
    steerCamera(
      camera.current,
      ((event.clientX - left) / width) * 2 - 1,
      ((event.clientY - top) / height) * 2 - 1
    );
  };

  const resetCamera = useCallback(() => {
    const view = drag.current?.view;
    drag.current = null;
    // Hold the view after a drag, so the next one can continue from it.
    if (view) dragCamera(camera.current, view, false);
    else camera.current.pointer = null;
  }, []);

  useEffect(() => {
    const onMotionChange = ({ matches }: MediaQueryListEvent) => {
      if (matches) {
        camera.current = createCamera();
        projectedFrame.current = null;
        outgoingFrame.current = null;
      }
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
      const sampler = samplerRef.current;
      const grid = gridRef.current;
      const { width, height } = sizeRef.current;

      if (
        !video ||
        !canvas ||
        !sampler ||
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
      const fps = Math.max(1, budget.frameRate(targetFps));
      if (
        !force &&
        previous !== null &&
        Math.round(previous * fps) === Math.round(timestamp * fps)
      ) {
        return;
      }

      const start = performance.now();
      const sampled = { cols: grid.cols * SAMPLES_X, rows: grid.rows * SAMPLES_Y };
      if (sampler.width !== sampled.cols || sampler.height !== sampled.rows) {
        sampler.width = sampled.cols;
        sampler.height = sampled.rows;
        // The last row of text can extend past the hero.
        sampler.style.height = `${grid.rows * grid.cellHeight}px`;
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
      // Only decoded playback time moves the camera. Keep its phase across clips.
      const dt = previous === null || force ? 0 : timestamp - previous;
      const view = motionQuery?.matches
        ? null
        : advanceCamera(camera.current, dt < 0 ? 1 / fps : dt);
      const crop = computeCameraCrop(cachedCrop.crop, video.videoHeight, view?.y, view?.pan);

      samplerCtx.drawImage(
        video,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        sampled.cols,
        sampled.rows
      );

      const source = samplerCtx.getImageData(0, 0, sampled.cols, sampled.rows);
      let image = source;
      if (view) {
        let frame = projectedFrame.current;
        if (!frame || frame.width !== sampled.cols || frame.height !== sampled.rows) {
          frame = samplerCtx.createImageData(sampled.cols, sampled.rows);
          projectedFrame.current = frame;
        }
        projectScene(source.data, frame.data, sampled, crop, video.videoHeight, scene, view);
        image = frame;
      }
      const outgoing = outgoingFrame.current;
      if (outgoing) {
        if (
          timestamp >= SWEEP_SECONDS ||
          outgoing.width !== sampled.cols ||
          outgoing.height !== sampled.rows
        ) {
          outgoingFrame.current = null;
        } else {
          sweepScene(image.data, outgoing.data, grid, timestamp / SWEEP_SECONDS);
        }
      }
      if (image !== source) samplerCtx.putImageData(image, 0, 0);
      if (pickerRef.current?.ramp !== ramp) {
        pickerRef.current = { ramp, picker: new GlyphPicker(ramp) };
      }
      const cells = pickerRef.current.picker.pick(image.data, grid);
      renderAsciiCanvas(displayCtx, cells, grid, width, height);
      if (previous === null) setDisplayedScene(scene);
      lastVideoTimeRef.current = timestamp;

      if (!force) {
        const previousWidth = budget.targetCharWidth;
        budget.record(performance.now() - start);
        if (budget.targetCharWidth !== previousWidth) {
          gridRef.current = computeGridDimensions(width, height, budget);
        }
      }
    },
    [budget, focalY, getDisplayCtx, motionQuery, ramp, targetFps, scene]
  );

  useEffect(() => {
    lastVideoTimeRef.current = null;
    if (!hasVideo) {
      projectedFrame.current = null;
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
      gridRef.current = computeGridDimensions(width, height, budget);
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
  }, [budget, drawFrame, getDisplayCtx, visible, hasVideo]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !visible || !isPlaying) {
      resetCamera();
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
        onPointerDown={startDrag}
        onPointerMove={isPlaying && visible && isReady ? moveCamera : undefined}
        onPointerLeave={resetCamera}
        onPointerCancel={resetCamera}
      />
      <canvas ref={samplerRef} className="ascii-hero__glow" aria-hidden="true" />

      <span className="place">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="2.6" />
        </svg>
        {(displayedScene ?? POSTER_SCENE).caption}
      </span>

      {isPlaying && isReady && !hasDragged && !motionQuery?.matches && (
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
            <button
              type="button"
              className="ascii-hero__toggle ascii-hero__next"
              onClick={nextScene}
              aria-label="Next beach"
              aria-busy={displayedScene !== scene}
            >
              <svg
                className="ascii-hero__toggle-icon"
                viewBox="0 0 12 12"
                width="10"
                height="10"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M1.5 1.5 8 6l-6.5 4.5zM8.5 1.5h2v9h-2z" />
              </svg>
              <span>Next</span>
            </button>
          )}
          <button
            type="button"
            className="ascii-hero__toggle"
            onClick={() => setPlayback(isPlaying ? 'paused' : 'playing')}
            aria-label={isPlaying ? 'Pause ASCII animation' : 'Play ASCII animation'}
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
        </div>
      )}
    </div>
  );
}

export default AsciiHero;
