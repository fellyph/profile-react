import { useCallback, useEffect, useRef, useState } from 'react';
import meiaPraiaMp4 from '../../video/meia-praia.mp4';
import meiaPraiaWebm from '../../video/meia-praia.webm';
import {
  ASCII_RAMP,
  AsciiGrid,
  computeCoverCrop,
  computeGridDimensions,
  renderPixelsToAsciiCanvas,
} from './asciiConverter';

export interface AsciiHeroProps {
  mp4Src?: string;
  webmSrc?: string;
  targetFps?: number;
  focalY?: number;
  ramp?: string;
}

const DEFAULT_TARGET_FPS = 20;
const DEFAULT_FOCAL_Y = 0.48;

function getReducedMotionPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function AsciiHero({
  mp4Src = meiaPraiaMp4,
  webmSrc = meiaPraiaWebm,
  targetFps = DEFAULT_TARGET_FPS,
  focalY = DEFAULT_FOCAL_Y,
  ramp = ASCII_RAMP,
}: AsciiHeroProps) {
  const [isPlaying, setIsPlaying] = useState<boolean>(
    () => !getReducedMotionPreference()
  );
  const [isReady, setIsReady] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const samplerCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const gridRef = useRef<AsciiGrid | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);

  const isPlayingRef = useRef<boolean>(isPlaying);
  const isInViewRef = useRef<boolean>(true);
  const isDocVisibleRef = useRef<boolean>(true);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const drawFrame = useCallback(() => {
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
      return false;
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

    const samplerCtx = sampler.getContext('2d', { willReadFrequently: true });
    const displayCtx = canvas.getContext('2d');
    if (!samplerCtx || !displayCtx) {
      return false;
    }

    const crop = computeCoverCrop(
      video.videoWidth,
      video.videoHeight,
      width,
      height,
      focalY
    );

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
    setIsReady(true);
    return true;
  }, [focalY, ramp]);

  const stopLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const syncPlayback = useCallback(() => {
    const video = videoRef.current;
    const shouldRun =
      isPlayingRef.current && isInViewRef.current && isDocVisibleRef.current;

    if (!shouldRun) {
      stopLoop();
      if (video && !video.paused) {
        video.pause();
      }
      return;
    }

    if (video) {
      video.muted = true;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay blocked by browser policy; show static frame and let user press Play
          isPlayingRef.current = false;
          setIsPlaying(false);
          stopLoop();
          drawFrame();
        });
      }
    }

    if (rafIdRef.current === null) {
      const frameInterval = 1000 / Math.max(1, targetFps);
      const tick = (now: number) => {
        if (
          !isPlayingRef.current ||
          !isInViewRef.current ||
          !isDocVisibleRef.current
        ) {
          rafIdRef.current = null;
          return;
        }

        if (now - lastFrameTimeRef.current >= frameInterval) {
          lastFrameTimeRef.current = now;
          drawFrame();
        }

        rafIdRef.current = requestAnimationFrame(tick);
      };

      rafIdRef.current = requestAnimationFrame(tick);
    }
  }, [drawFrame, stopLoop, targetFps]);

  const updateCanvasSize = useCallback(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) {
      return;
    }

    const rect = container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (ctx && typeof ctx.setTransform === 'function') {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    sizeRef.current = { width, height };
    gridRef.current = computeGridDimensions(width, height);
    drawFrame();
  }, [drawFrame]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = true;
    }

    updateCanvasSize();

    const handleLoadedData = () => {
      drawFrame();
      syncPlayback();
    };

    if (video) {
      video.addEventListener('loadeddata', handleLoadedData);
      video.addEventListener('seeked', drawFrame);
      if (video.readyState >= 2) {
        handleLoadedData();
      }
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      resizeObserver = new ResizeObserver(() => {
        updateCanvasSize();
      });
      resizeObserver.observe(containerRef.current);
    } else {
      window.addEventListener('resize', updateCanvasSize);
    }

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined' && containerRef.current) {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            isInViewRef.current = entry.isIntersecting;
            syncPlayback();
          }
        },
        { threshold: 0.05 }
      );
      intersectionObserver.observe(containerRef.current);
    }

    const handleVisibilityChange = () => {
      isDocVisibleRef.current = !document.hidden;
      syncPlayback();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const handleMotionPreferenceChange = (event: MediaQueryListEvent) => {
      const nextPlaying = !event.matches;
      isPlayingRef.current = nextPlaying;
      setIsPlaying(nextPlaying);
      syncPlayback();
    };
    if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleMotionPreferenceChange);
    }

    syncPlayback();

    return () => {
      stopLoop();
      if (video) {
        video.removeEventListener('loadeddata', handleLoadedData);
        video.removeEventListener('seeked', drawFrame);
        video.pause();
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener('resize', updateCanvasSize);
      }
      if (intersectionObserver) {
        intersectionObserver.disconnect();
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleMotionPreferenceChange);
      }
    };
  }, [drawFrame, stopLoop, syncPlayback, updateCanvasSize]);

  useEffect(() => {
    syncPlayback();
  }, [isPlaying, syncPlayback]);

  const handleTogglePlayback = () => {
    setIsPlaying((prev) => {
      const next = !prev;
      isPlayingRef.current = next;
      return next;
    });
  };

  return (
    <div
      ref={containerRef}
      className={`ascii-hero__stage${isReady ? ' ascii-hero__stage--ready' : ''}`}
    >
      <video
        ref={videoRef}
        className="ascii-hero__video"
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
        tabIndex={-1}
      >
        <source src={webmSrc} type="video/webm" />
        <source src={mp4Src} type="video/mp4" />
      </video>

      <canvas
        ref={canvasRef}
        className="ascii-hero__canvas"
        aria-hidden="true"
      />

      <button
        type="button"
        className="ascii-hero__toggle"
        onClick={handleTogglePlayback}
        aria-label={
          isPlaying ? 'Pause ASCII animation' : 'Play ASCII animation'
        }
        aria-pressed={!isPlaying}
      >
        {isPlaying ? (
          <svg
            className="ascii-hero__toggle-icon"
            viewBox="0 0 12 12"
            width="10"
            height="10"
            aria-hidden="true"
          >
            <rect x="2" y="1.5" width="3" height="9" fill="currentColor" />
            <rect x="7" y="1.5" width="3" height="9" fill="currentColor" />
          </svg>
        ) : (
          <svg
            className="ascii-hero__toggle-icon"
            viewBox="0 0 12 12"
            width="10"
            height="10"
            aria-hidden="true"
          >
            <polygon points="2.5,1.5 10.5,6 2.5,10.5" fill="currentColor" />
          </svg>
        )}
        <span>{isPlaying ? 'Pause' : 'Play'}</span>
      </button>
    </div>
  );
}

export default AsciiHero;
