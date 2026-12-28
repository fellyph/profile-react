import { type PointerEvent, useCallback, useRef, useState } from 'react';
import { clamp } from './asciiConverter';
import { type Camera, cameraView, dragCamera, steerCamera } from './heroCamera';

// Sideways travel that tells a drag from a tap or the start of a page scroll.
const DRAG_SLOP = 8;
// Share of the hero's width that turns the camera from the center to its limit.
const DRAG_REACH = 0.35;

interface Drag {
  pointerId: number;
  lastX: number;
  lastY: number;
  view: { x: number; y: number; pan: number } | null;
}

/** Steers the camera with the mouse position, or with a finger or pen drag. */
export function useCameraPointer(camera: Camera, enabled: boolean) {
  const drag = useRef<Drag | null>(null);
  const [hasDragged, setHasDragged] = useState(false);

  const release = useCallback(() => {
    const view = drag.current?.view;
    drag.current = null;
    // Hold the view after a drag, so the next one can continue from it.
    if (view) dragCamera(camera, view, false);
    else camera.pointer = null;
  }, [camera]);

  const start = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return;
    const { pointerId, clientX, clientY } = event;
    drag.current = { pointerId, lastX: clientX, lastY: clientY, view: null };
  };

  const move = (event: PointerEvent) => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    if (!width || !height) return;
    if (event.pointerType === 'mouse') {
      steerCamera(
        camera,
        ((event.clientX - left) / width) * 2 - 1,
        ((event.clientY - top) / height) * 2 - 1
      );
      return;
    }

    const gesture = drag.current;
    if (gesture?.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.lastX;
    const dy = event.clientY - gesture.lastY;
    if (!gesture.view) {
      if (Math.abs(dx) < DRAG_SLOP) return;
      // Pick the scene up where the camera is, without a jump.
      gesture.view = cameraView(camera);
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
    dragCamera(camera, gesture.view, true);
  };

  return {
    hasDragged,
    release,
    handlers: {
      onPointerDown: start,
      onPointerMove: enabled ? move : undefined,
      onPointerLeave: release,
      onPointerCancel: release,
    },
  };
}
