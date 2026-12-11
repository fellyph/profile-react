import { useCallback, useEffect, useRef, useState } from 'react';
import meiaPraiaMp4 from '../../video/meia-praia.mp4';
import meiaPraiaWebm from '../../video/meia-praia.webm';
import {
  ASCII_RAMP,
  AsciiGrid,
  CropRect,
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
const DEFAULT_FOCAL_Y = 0.48;

type Playback = 'playing' | 'paused' | 'reduced' | 'failed';
const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function AsciiHero({
  mp4Src = meiaPraiaMp4,
  webmSrc = meiaPraiaWebm,
  targetFps = DEFAULT_TARGET_FPS,
  focalY = DEFAULT_FOCAL_Y,
  ramp = ASCII_RAMP,
}: AsciiHeroProps) {
  const [playback, setPlayback] = useState<Playback>(() =>
    typeof window !== 'undefined' && window.matchMedia?.(MOTION_QUERY).matches
      ? 'reduced'
      : 'playing'
  );
  const isPlaying = playback === 'playing';
  const hasVideo = isPlaying || playback === 'paused';
  const [visible, setVisible] = useState(
    () =>
      typeof IntersectionObserver === 'undefined' &&
      typeof document !== 'undefined' &&
      !document.hidden
  );
  const [isReady, setIsReady] = useState<boolean>(false);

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

  useEffect(() => {
    const media = window.matchMedia?.(MOTION_QUERY);
    const onMotionChange = ({ matches }: MediaQueryListEvent) => {
      setPlayback((mode) => {
        if (mode === 'paused' || mode === 'failed') return mode;
        return matches ? 'reduced' : 'playing';
      });
    };
    media?.addEventListener?.('change', onMotionChange);
    return () => media?.removeEventListener?.('change', onMotionChange);
  }, []);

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
      const { crop } = cachedCrop;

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
      renderPixelsToAsciiCanvas(
        displayCtx,
        imageData.data,
        grid,
        width,
        height,
        ramp
      );
      if (previous === null) setIsReady(true);
      lastVideoTimeRef.current = timestamp;
    },
    [focalY, getDisplayCtx, ramp, targetFps]
  );

  useEffect(() => {
    if (!hasVideo) {
      setIsReady(false);
      lastVideoTimeRef.current = null;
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

      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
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
    if (!video || !visible || !isPlaying) return;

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
  }, [visible, isPlaying, drawFrame]);

  return (
    <div
      ref={containerRef}
      className={`ascii-hero__stage${isReady ? ' ascii-hero__stage--ready' : ''}`}
    >
      {hasVideo && (
        <video
          ref={videoRef}
          className="ascii-hero__video"
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
          onError={(event) => {
            if (event.target === event.currentTarget) setPlayback('failed');
          }}
        >
          <source src={webmSrc} type="video/webm" />
          <source
            src={mp4Src}
            type="video/mp4"
            onError={() => setPlayback('failed')}
          />
        </video>
      )}

      <canvas
        ref={canvasRef}
        className="ascii-hero__canvas"
        aria-hidden="true"
      />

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
