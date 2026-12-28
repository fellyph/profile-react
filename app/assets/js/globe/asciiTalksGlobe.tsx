import { type PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useReducedMotion } from '../useReducedMotion';
import { GlobeAnimator } from './globeAnimator';
import { RECENT_TALKS, type TalkPin } from './talksData';

const TAP_TOLERANCE_PX = 3;

interface Gesture {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
}

function isTap(gesture: Gesture, event: PointerEvent) {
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

export default function AsciiTalksGlobe({ talks = RECENT_TALKS }: { talks?: readonly TalkPin[] }) {
  const animator = useMemo(() => new GlobeAnimator(talks), [talks]);
  const [selectedId, setSelectedId] = useState(talks[0]?.id);
  const [isOverPin, setIsOverPin] = useState(false);
  // 'auto' spins unless the visitor prefers reduced motion.
  const [rotation, setRotation] = useState<'auto' | 'paused' | 'playing'>('auto');
  const reduceMotion = useReducedMotion(() => {
    setRotation((mode) => (mode === 'playing' ? 'auto' : mode));
    animator.settle();
  });
  const isAutoRotating = rotation === 'playing' || (rotation === 'auto' && !reduceMotion);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const gestureRef = useRef<Gesture | null>(null);

  useEffect(() => animator.setAutoRotate(isAutoRotating), [animator, isAutoRotating]);

  const focusTalk = (talk: TalkPin) => {
    setSelectedId(talk.id);
    setRotation('paused');
    animator.focus(talk, !reduceMotion);
  };

  const talkAt = ({ currentTarget, clientX, clientY }: PointerEvent) => {
    const { left, top } = currentTarget.getBoundingClientRect();
    return animator.talkAt(clientX - left, clientY - top);
  };

  const hover = (talk: TalkPin | null) => {
    animator.hover(talk?.id ?? null);
    setIsOverPin(talk !== null);
  };

  const startGesture = (event: PointerEvent) => {
    if (gestureRef.current || event.button !== 0) return;
    const { pointerId, clientX: x, clientY: y } = event;
    gestureRef.current = { pointerId, startX: x, startY: y, lastX: x, lastY: y, moved: false };
    animator.startDrag();
    hover(null);
    event.currentTarget.setPointerCapture(pointerId);
  };

  const moveGesture = (event: PointerEvent) => {
    const gesture = gestureRef.current;
    if (!gesture) {
      hover(talkAt(event));
      return;
    }
    if (event.pointerId !== gesture.pointerId || isTap(gesture, event)) return;
    animator.drag(event.clientX - gesture.lastX, event.clientY - gesture.lastY);
    gesture.moved = true;
    gesture.lastX = event.clientX;
    gesture.lastY = event.clientY;
  };

  const endGesture = (event: PointerEvent, cancelled: boolean) => {
    const gesture = gestureRef.current;
    if (gesture?.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    animator.endDrag();
    const talk = !cancelled && isTap(gesture, event) ? talkAt(event) : null;
    if (talk) focusTalk(talk);
  };

  const selectedTalk = talks.find((talk) => talk.id === selectedId) ?? talks[0];

  return (
    <div className="talks-globe__layout">
      <div className="talks-globe__stage">
        <canvas
          ref={animator.observe}
          className={`talks-globe__canvas${isOverPin ? ' talks-globe__canvas--pointer' : ''}`}
          aria-hidden="true"
          onPointerDown={startGesture}
          onPointerMove={moveGesture}
          onPointerUp={(event) => endGesture(event, false)}
          onPointerCancel={(event) => endGesture(event, true)}
          onLostPointerCapture={(event) => endGesture(event, true)}
          onPointerLeave={() => {
            if (!gestureRef.current) hover(null);
          }}
        />
        <button
          type="button"
          className="talks-globe__toggle"
          onClick={() => {
            animator.cancelTurn();
            setRotation(isAutoRotating ? 'paused' : 'playing');
          }}
          aria-label={isAutoRotating ? 'Pause globe rotation' : 'Spin globe'}
        >
          {isAutoRotating ? 'Pause' : 'Spin'}
        </button>
      </div>

      <div className="talks-globe__panel">
        {selectedTalk && (
          <article className="talks-globe__spotlight" aria-live="polite">
            <div className="talks-globe__meta">
              <span className="talks-globe__event">{selectedTalk.event}</span>
              <span className="talks-globe__year">{selectedTalk.month} {selectedTalk.year}</span>
            </div>
            <h3
              ref={titleRef}
              tabIndex={-1}
              className="talks-globe__talk-title"
              lang={selectedTalk.lang}
            >
              {selectedTalk.title}
            </h3>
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
                  onClick={(event) => {
                    if (event.detail === 0) {
                      // Commit the new title and language before moving keyboard focus.
                      flushSync(() => focusTalk(talk));
                      titleRef.current?.focus();
                    } else {
                      focusTalk(talk);
                    }
                  }}
                >
                  <span className="talks-globe__pin-dot" aria-hidden="true" />
                  <span className="talks-globe__pin-city">{talk.city}</span>
                  <span className="talks-globe__pin-event">
                    {talk.event} · {talk.month} {talk.year}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
