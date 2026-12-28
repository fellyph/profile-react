import { clamp, type AsciiGrid, type CropRect } from './asciiConverter';

export const ORBIT_SECONDS = 12;
const POINTER_HOLD_SECONDS = 1.5;
const FOCAL_LENGTH = 1.6; // In half-frame widths, about a 64 degree horizontal view.

export interface Camera {
  elapsed: number;
  pointer: { x: number; y: number; pan: number; remaining: number } | null;
  steering: number;
  x: number;
  y: number;
  // Extra sideways travel that only a drag uses.
  pan: number;
}

export function createCamera(): Camera {
  return { elapsed: 0, pointer: null, steering: 0, x: 0, y: 0, pan: 0 };
}

export function steerCamera(camera: Camera, x: number, y: number) {
  camera.pointer = {
    x: clamp(x, -1, 1),
    y: clamp(y, -1, 1),
    pan: 0,
    remaining: POINTER_HOLD_SECONDS,
  };
}

/** Moves the view with a finger. A held view waits for release before it drifts again. */
export function dragCamera(
  camera: Camera,
  { x, y, pan }: { x: number; y: number; pan: number },
  held: boolean
) {
  camera.pointer = { x, y, pan, remaining: held ? Infinity : POINTER_HOLD_SECONDS };
}

export function cameraView(camera: Camera) {
  const phase = camera.elapsed * (2 * Math.PI / ORBIT_SECONDS);
  // Keep the orbit running underneath the pointer so letting go never rewinds it.
  const drift = 1 - camera.steering;
  return {
    x: camera.x + drift * 0.56 * Math.sin(phase),
    y: camera.y + drift * 0.34 * Math.sin(2 * phase),
    z: (1 - Math.cos(phase)) / 2,
    pan: camera.pan,
  };
}

export function advanceCamera(camera: Camera, seconds: number) {
  camera.elapsed = (camera.elapsed + seconds) % ORBIT_SECONDS;
  const target = camera.pointer;
  if (target) {
    target.remaining -= seconds;
    if (target.remaining <= 0) camera.pointer = null;
  }
  const ease = 1 - Math.exp(-seconds / (target ? 0.14 : 0.38));
  camera.steering += ((target ? 1 : 0) - camera.steering) * ease;
  camera.x += ((target?.x ?? 0) - camera.x) * ease;
  camera.y += ((target?.y ?? 0) - camera.y) * ease;
  camera.pan += ((target?.pan ?? 0) - camera.pan) * ease;
  return cameraView(camera);
}

export function projectScene(
  source: Uint8ClampedArray,
  output: Uint8ClampedArray,
  { cols, rows }: Pick<AsciiGrid, 'cols' | 'rows'>,
  crop: CropRect,
  videoHeight: number,
  { horizonY, shorelineY }: { horizonY: number; shorelineY: number },
  view: { x: number; y: number; z: number }
) {
  if (cols < 2 || rows < 2) {
    output.set(source);
    return;
  }
  const half = (cols - 1) / 2;
  const horizon = ((horizonY * videoHeight - crop.sy) / crop.sh) * rows - 0.5;
  const shoreDistance = ((shorelineY - horizonY) * videoHeight / crop.sh) * rows;
  const yaw = view.x * 0.049;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // Leave enough margin for the outermost ray at full yaw.
  const scale = 0.94 - 0.06 * view.x ** 2 - 0.015 * view.z;
  const forward = 0.11 + 0.12 * view.x ** 2 + 0.16 * view.z;
  const lateral = 0.205 * view.x;
  // Copy whole RGBA pixels. This runs for every sample of every frame.
  const from = new Uint32Array(source.buffer, source.byteOffset, cols * rows);
  const to = new Uint32Array(output.buffer, output.byteOffset, cols * rows);

  let dest = 0;
  for (let row = 0; row < rows; row++) {
    // At the horizon the ray points to infinity. Below it, intersect the sea
    // plane so the same camera movement displaces the closest waves most.
    const y = (row - horizon) * scale;
    const near = clamp(y / shoreDistance, 0, 1);
    const originX = FOCAL_LENGTH * sin + lateral * near;
    const originZ = cos + forward * near;
    const height = y * (1 - view.y * 0.045);

    for (let col = 0; col < cols; col++) {
      const x = (col - half) * scale / half;
      const inverseZ = 1 / (originZ - x * sin / FOCAL_LENGTH);
      const u = clamp(half + (x * cos + originX) * half * inverseZ, 0, cols - 1);
      const v = clamp(horizon + height * inverseZ, 0, rows - 1);

      // The nearest sample is enough because every character averages several.
      to[dest++] = from[Math.floor(v + 0.5) * cols + Math.floor(u + 0.5)];
    }
  }
}
