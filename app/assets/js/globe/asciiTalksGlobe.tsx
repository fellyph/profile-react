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
const MIN_ROTATION_VISIBILITY = 0.25;
const PIN_HIT_RADIUS_PX = 18;
const TAP_TOLERANCE_PX = 3;
const MAX_ROT_X = 1.05;

interface Gesture {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
}

function isTap(gesture: Gesture, event: React.PointerEvent<HTMLCanvasElement>) {
  return (
    !gesture.moved &&
    Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) <=
      TAP_TOLERANCE_PX
  );
}

function formatCoords(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}°${latDir}, ${Math.abs(lng).toFixed(1)}°${lngDir}`;
}

export function AsciiTalksGlobe({ talks = RECENT_TALKS }: AsciiTalksGlobeProps) {
  const [selectedId, setSelectedId] = useState<string>(talks[0]?.id ?? '');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [motionQuery] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia?.('(prefers-reduced-motion: reduce)')
      : undefined
  );
  const [reduceMotion, setReduceMotion] = useState(motionQuery?.matches ?? false);
  const [rotation, setRotation] = useState<'auto' | 'paused' | 'playing'>('auto');
  const isAutoRotating = rotation === 'auto' ? !reduceMotion : rotation === 'playing';

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const sizeRef = useRef({ width: 0, height: 0, dpr: 0 });

  const initialCamera = talks[0]
    ? latLngToCameraRotation(talks[0].lat, talks[0].lng)
    : { rotY: 0, rotX: 0.35 };
  const cameraRef = useRef<GlobeCamera>({ ...initialCamera });
  const targetCameraRef = useRef<GlobeCamera | null>(null);
  const projectedPinsRef = useRef<ProjectedPin[]>([]);

  const selectedIdRef = useRef<string>(selectedId);
  const hoveredIdRef = useRef<string | null>(hoveredId);
  const autoRotateRef = useRef<boolean>(isAutoRotating);
  const gestureRef = useRef<Gesture | null>(null);
  const isInViewRef = useRef(false);
  const canRotateRef = useRef(true);
  const rafIdRef = useRef<number | null>(null);
  const pulsePhaseRef = useRef<number>(0);

  const drawGlobe = useCallback(() => {
    const ctx = ctxRef.current;
    const { width, height } = sizeRef.current;
    if (!ctx || !isInViewRef.current || document.hidden) {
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
      !document.hidden &&
      ctxRef.current &&
      !gestureRef.current &&
      ((autoRotateRef.current && canRotateRef.current) || targetCameraRef.current !== null);

    if (!shouldAnimate) {
      stopLoop();
      return;
    }

    if (rafIdRef.current !== null) {
      return;
    }

    const frameInterval = 1000 / TARGET_FPS;
    let lastTime: number | undefined;

    const tick = (now: number) => {
      if (!isInViewRef.current || document.hidden) {
        rafIdRef.current = null;
        return;
      }

      lastTime ??= now;
      const deltaMs = now - lastTime;

      if (deltaMs >= frameInterval) {
        const dt = Math.min(0.1, deltaMs / 1000);
        lastTime = now;
        pulsePhaseRef.current += dt * 3.4;

        const target = targetCameraRef.current;
        if (target) {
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
        } else if (autoRotateRef.current) {
          cameraRef.current.rotY += AUTO_ROTATE_SPEED * dt;
        }

        drawGlobe();

        if ((!autoRotateRef.current || !canRotateRef.current) && targetCameraRef.current === null) {
          rafIdRef.current = null;
          return;
        }
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [drawGlobe, stopLoop]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const refresh = (force: boolean) => {
      if (!isInViewRef.current || document.hidden) {
        stopLoop();
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const last = sizeRef.current;
      if (width !== last.width || height !== last.height || dpr !== last.dpr) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctxRef.current ??= canvas.getContext('2d', { alpha: false });
        ctxRef.current?.setTransform(dpr, 0, 0, dpr, 0, 0);
        sizeRef.current = { width, height, dpr };
      } else if (!force) {
        return;
      }
      drawGlobe();
      ensureLoop();
    };

    const onResize = () => refresh(false);
    const onVisibilityChange = () => refresh(true);
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(canvas);
    } else {
      window.addEventListener('resize', onResize);
    }

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        isInViewRef.current = entry.isIntersecting;
        canRotateRef.current = entry.intersectionRatio >= MIN_ROTATION_VISIBILITY;
        onVisibilityChange();
      }, { threshold: [0, MIN_ROTATION_VISIBILITY] });
      intersectionObserver.observe(canvas);
    } else {
      isInViewRef.current = true;
      onVisibilityChange();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopLoop();
      isInViewRef.current = false;
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [drawGlobe, ensureLoop, stopLoop]);

  useEffect(() => {
    const onMotionChange = ({ matches }: MediaQueryListEvent) => {
      setReduceMotion(matches);
      if (matches) {
        setRotation((mode) => mode === 'playing' ? 'auto' : mode);
        stopLoop();
        if (targetCameraRef.current) {
          cameraRef.current = targetCameraRef.current;
          targetCameraRef.current = null;
          drawGlobe();
        }
      }
    };
    motionQuery?.addEventListener?.('change', onMotionChange);
    return () => motionQuery?.removeEventListener?.('change', onMotionChange);
  }, [motionQuery, drawGlobe, stopLoop]);

  useEffect(() => {
    autoRotateRef.current = isAutoRotating;
    ensureLoop();
  }, [isAutoRotating, ensureLoop]);

  useEffect(() => {
    if (hoveredIdRef.current !== hoveredId) {
      hoveredIdRef.current = hoveredId;
      drawGlobe();
    }
  }, [hoveredId, drawGlobe]);

  const focusTalk = useCallback(
    (talk: TalkPin) => {
      setSelectedId(talk.id);
      selectedIdRef.current = talk.id;
      setRotation('paused');
      autoRotateRef.current = false;
      const target = latLngToCameraRotation(talk.lat, talk.lng);
      if (reduceMotion || !isInViewRef.current) {
        cameraRef.current = target;
        targetCameraRef.current = null;
        drawGlobe();
      } else {
        targetCameraRef.current = target;
        ensureLoop();
      }
    },
    [reduceMotion, drawGlobe, ensureLoop]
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
    if (gestureRef.current || event.button !== 0) {
      return;
    }
    const { pointerId, clientX, clientY } = event;
    gestureRef.current = {
      pointerId,
      startX: clientX,
      startY: clientY,
      lastX: clientX,
      lastY: clientY,
      moved: false,
    };
    targetCameraRef.current = null;
    stopLoop();
    setHoveredId(null);
    event.currentTarget.setPointerCapture(pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const gesture = gestureRef.current;
    if (gesture) {
      if (event.pointerId !== gesture.pointerId || isTap(gesture, event)) {
        return;
      }
      gesture.moved = true;
      const dx = event.clientX - gesture.lastX;
      const dy = event.clientY - gesture.lastY;
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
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

  const finishGesture = (
    event: React.PointerEvent<HTMLCanvasElement>,
    cancelled: boolean
  ) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) {
      return;
    }

    gestureRef.current = null;
    if (!cancelled && isTap(gesture, event)) {
      const hit = findPinAtPoint(event.clientX, event.clientY);
      if (hit) {
        focusTalk(hit);
        return;
      }
    }
    ensureLoop();
  };

  const handlePointerLeave = () => {
    if (!gestureRef.current && hoveredIdRef.current !== null) {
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
          Recent talks
        </h2>
        <span className="talks-globe__hint">
          Drag to spin or pick a city
        </span>
      </header>

      <div className="talks-globe__layout">
        <div className="talks-globe__stage">
          <canvas
            ref={canvasRef}
            className={`talks-globe__canvas${
              hoveredId ? ' talks-globe__canvas--pointer' : ''
            }`}
            aria-hidden="true"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(event) => finishGesture(event, false)}
            onPointerCancel={(event) => finishGesture(event, true)}
            onLostPointerCapture={(event) => finishGesture(event, true)}
            onPointerLeave={handlePointerLeave}
          />
          <button
            type="button"
            className="talks-globe__toggle"
            onClick={() => {
              targetCameraRef.current = null;
              setRotation(isAutoRotating ? 'paused' : 'playing');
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
