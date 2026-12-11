import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GlobeCamera,
  ProjectedPin,
  latLngToCameraRotation,
  renderAsciiGlobe,
  shortestAngleDelta,
} from './asciiGlobeEngine';
import { RECENT_TALKS, TalkPin } from './talksData';

export interface AsciiTalksGlobeProps {
  talks?: TalkPin[];
}

const TARGET_FPS = 30;
const AUTO_ROTATE_SPEED = 0.24;
const PIN_HIT_RADIUS_PX = 18;
const MAX_ROT_X = 1.05;

function getReducedMotionPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function formatCoords(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}°${latDir}, ${Math.abs(lng).toFixed(1)}°${lngDir}`;
}

export function AsciiTalksGlobe({ talks = RECENT_TALKS }: AsciiTalksGlobeProps) {
  const [selectedId, setSelectedId] = useState<string>(talks[0]?.id ?? '');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isAutoRotating, setIsAutoRotating] = useState<boolean>(
    () => !getReducedMotionPreference()
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const initialCamera = talks[0]
    ? latLngToCameraRotation(talks[0].lat, talks[0].lng)
    : { rotY: 0, rotX: 0.35 };
  const cameraRef = useRef<GlobeCamera>({ ...initialCamera });
  const targetCameraRef = useRef<GlobeCamera | null>(null);
  const projectedPinsRef = useRef<ProjectedPin[]>([]);

  const selectedIdRef = useRef<string>(selectedId);
  const hoveredIdRef = useRef<string | null>(hoveredId);
  const autoRotateRef = useRef<boolean>(isAutoRotating);
  const isDraggingRef = useRef<boolean>(false);
  const dragMovedRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const isInViewRef = useRef<boolean>(true);
  const isDocVisibleRef = useRef<boolean>(true);
  const rafIdRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const pulsePhaseRef = useRef<number>(0);

  selectedIdRef.current = selectedId;
  hoveredIdRef.current = hoveredId;
  autoRotateRef.current = isAutoRotating;

  const drawGlobe = useCallback(() => {
    const canvas = canvasRef.current;
    const { width, height } = sizeRef.current;
    if (!canvas || width <= 0 || height <= 0) {
      return;
    }

    if (!ctxRef.current) {
      ctxRef.current =
        canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
    }
    const ctx = ctxRef.current;
    if (!ctx) {
      return;
    }

    projectedPinsRef.current = renderAsciiGlobe(
      ctx,
      width,
      height,
      cameraRef.current,
      talks,
      {
        selectedId: selectedIdRef.current,
        hoveredId: hoveredIdRef.current,
        pulsePhase: pulsePhaseRef.current,
      }
    );
  }, [talks]);

  const stopLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const ensureLoop = useCallback(() => {
    const shouldAnimate =
      isInViewRef.current &&
      isDocVisibleRef.current &&
      (autoRotateRef.current || targetCameraRef.current !== null);

    if (!shouldAnimate) {
      stopLoop();
      return;
    }

    if (rafIdRef.current !== null) {
      return;
    }

    const frameInterval = 1000 / TARGET_FPS;
    lastTimeRef.current = 0;

    const tick = (now: number) => {
      if (!isInViewRef.current || !isDocVisibleRef.current) {
        rafIdRef.current = null;
        return;
      }

      if (lastTimeRef.current === 0) {
        lastTimeRef.current = now;
      }
      const deltaMs = now - lastTimeRef.current;

      if (deltaMs >= frameInterval) {
        const dt = Math.min(0.1, deltaMs / 1000);
        lastTimeRef.current = now;
        pulsePhaseRef.current += dt * 3.4;

        const target = targetCameraRef.current;
        if (target && !isDraggingRef.current) {
          const dY = shortestAngleDelta(cameraRef.current.rotY, target.rotY);
          const dX = target.rotX - cameraRef.current.rotX;
          const ease = Math.min(1, dt * 6.5);
          cameraRef.current.rotY += dY * ease;
          cameraRef.current.rotX += dX * ease;

          if (Math.abs(dY) < 0.004 && Math.abs(dX) < 0.004) {
            cameraRef.current.rotY = target.rotY;
            cameraRef.current.rotX = target.rotX;
            targetCameraRef.current = null;
          }
        } else if (autoRotateRef.current && !isDraggingRef.current) {
          cameraRef.current.rotY += AUTO_ROTATE_SPEED * dt;
        }

        drawGlobe();

        if (!autoRotateRef.current && targetCameraRef.current === null) {
          rafIdRef.current = null;
          return;
        }
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [drawGlobe, stopLoop]);

  const updateCanvasSize = useCallback(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) {
      return;
    }

    const rect = stage.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    if (!ctxRef.current) {
      ctxRef.current =
        canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
    }
    if (ctxRef.current && typeof ctxRef.current.setTransform === 'function') {
      ctxRef.current.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    sizeRef.current = { width, height };
    drawGlobe();
  }, [drawGlobe]);

  useEffect(() => {
    updateCanvasSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && stageRef.current) {
      resizeObserver = new ResizeObserver(() => updateCanvasSize());
      resizeObserver.observe(stageRef.current);
    } else {
      window.addEventListener('resize', updateCanvasSize);
    }

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined' && stageRef.current) {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            isInViewRef.current = entry.isIntersecting;
            ensureLoop();
          }
        },
        { threshold: 0.05 }
      );
      intersectionObserver.observe(stageRef.current);
    }

    const handleVisibility = () => {
      isDocVisibleRef.current = !document.hidden;
      ensureLoop();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    ensureLoop();

    return () => {
      stopLoop();
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener('resize', updateCanvasSize);
      }
      if (intersectionObserver) {
        intersectionObserver.disconnect();
      }
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [ensureLoop, stopLoop, updateCanvasSize]);

  useEffect(() => {
    drawGlobe();
    ensureLoop();
  }, [selectedId, hoveredId, isAutoRotating, drawGlobe, ensureLoop]);

  const focusTalk = useCallback(
    (talk: TalkPin) => {
      setSelectedId(talk.id);
      selectedIdRef.current = talk.id;
      setIsAutoRotating(false);
      autoRotateRef.current = false;
      const target = latLngToCameraRotation(talk.lat, talk.lng);
      if (getReducedMotionPreference()) {
        cameraRef.current = target;
        targetCameraRef.current = null;
        drawGlobe();
      } else {
        targetCameraRef.current = target;
        ensureLoop();
      }
    },
    [drawGlobe, ensureLoop]
  );

  const findPinAtPoint = (clientX: number, clientY: number): TalkPin | null => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    let closest: ProjectedPin | null = null;
    let closestDist = PIN_HIT_RADIUS_PX;

    for (const pin of projectedPinsRef.current) {
      if (!pin.visible) {
        continue;
      }
      const dist = Math.hypot(pin.screenX - x, pin.screenY - y);
      if (dist <= closestDist) {
        closest = pin;
        closestDist = dist;
      }
    }
    return closest ? closest.talk : null;
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = true;
    dragMovedRef.current = false;
    targetCameraRef.current = null;
    dragStartRef.current = { x: event.clientX, y: event.clientY };
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDraggingRef.current) {
      const dx = event.clientX - dragStartRef.current.x;
      const dy = event.clientY - dragStartRef.current.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        dragMovedRef.current = true;
      }
      dragStartRef.current = { x: event.clientX, y: event.clientY };
      cameraRef.current.rotY += dx * 0.008;
      cameraRef.current.rotX = Math.max(
        -MAX_ROT_X,
        Math.min(MAX_ROT_X, cameraRef.current.rotX + dy * 0.008)
      );
      drawGlobe();
      return;
    }

    const hit = findPinAtPoint(event.clientX, event.clientY);
    const nextHover = hit ? hit.id : null;
    if (nextHover !== hoveredIdRef.current) {
      setHoveredId(nextHover);
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const wasDragging = isDraggingRef.current;
    const didMove = dragMovedRef.current;
    isDraggingRef.current = false;

    if (typeof event.currentTarget.releasePointerCapture === 'function') {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer was not captured
      }
    }

    if (wasDragging && !didMove) {
      const hit = findPinAtPoint(event.clientX, event.clientY);
      if (hit) {
        focusTalk(hit);
      }
    }
  };

  const handlePointerLeave = () => {
    if (!isDraggingRef.current && hoveredIdRef.current !== null) {
      setHoveredId(null);
    }
  };

  const selectedTalk =
    talks.find((talk) => talk.id === selectedId) ?? talks[0] ?? null;

  return (
    <section
      className="content-section talks-globe"
      aria-labelledby="talks-globe-heading"
    >
      <header className="content-section__header">
        <h2 id="talks-globe-heading" className="content-section__title">
          Recent Talks Around the Globe
        </h2>
        <span className="talks-globe__hint">
          Drag to spin or pick a city
        </span>
      </header>

      <div className="talks-globe__layout">
        <div ref={stageRef} className="talks-globe__stage">
          <canvas
            ref={canvasRef}
            className={`talks-globe__canvas${
              hoveredId ? ' talks-globe__canvas--pointer' : ''
            }`}
            aria-hidden="true"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerLeave}
          />
          <button
            type="button"
            className="talks-globe__toggle"
            onClick={() => {
              setIsAutoRotating((prev) => {
                const next = !prev;
                autoRotateRef.current = next;
                if (next) {
                  targetCameraRef.current = null;
                }
                return next;
              });
            }}
            aria-label={
              isAutoRotating
                ? 'Pause globe rotation'
                : 'Resume globe rotation'
            }
            aria-pressed={!isAutoRotating}
          >
            {isAutoRotating ? 'Pause' : 'Spin'}
          </button>
        </div>

        <div className="talks-globe__panel">
          {selectedTalk && (
            <article className="talks-globe__spotlight" aria-live="polite">
              <div className="talks-globe__meta">
                <span className="talks-globe__event">{selectedTalk.event}</span>
                <span className="talks-globe__year">{selectedTalk.year}</span>
              </div>
              <h3 className="talks-globe__talk-title">{selectedTalk.title}</h3>
              <p className="talks-globe__location">
                {selectedTalk.city}, {selectedTalk.country}{' '}
                <span className="talks-globe__coords">
                  ({formatCoords(selectedTalk.lat, selectedTalk.lng)})
                </span>
              </p>
              {selectedTalk.url && (
                <a
                  className="talks-globe__link"
                  href={selectedTalk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Event details
                </a>
              )}
            </article>
          )}

          <ul className="talks-globe__list" aria-label="Talk locations">
            {talks.map((talk) => {
              const isSelected = talk.id === selectedTalk?.id;
              return (
                <li key={talk.id}>
                  <button
                    type="button"
                    className={`talks-globe__pin-btn${
                      isSelected ? ' talks-globe__pin-btn--active' : ''
                    }`}
                    aria-pressed={isSelected}
                    onClick={() => focusTalk(talk)}
                  >
                    <span className="talks-globe__pin-dot" aria-hidden="true" />
                    <span className="talks-globe__pin-city">{talk.city}</span>
                    <span className="talks-globe__pin-event">
                      {talk.event} · {talk.year}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}

export default AsciiTalksGlobe;
