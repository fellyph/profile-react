import {
  type GlobeCamera,
  type ProjectedPin,
  latLngToCameraRotation,
  renderAsciiGlobe,
  shortestAngleDelta,
} from './asciiGlobeEngine';
import type { TalkPin } from './talksData';

const TARGET_FPS = 30;
const AUTO_ROTATE_SPEED = 0.24;
const MIN_ROTATION_VISIBILITY = 0.25;
const PIN_HIT_RADIUS_PX = 18;
const MAX_ROT_X = 1.05;
const DRAG_SPEED = 0.008;

/** Turns and draws the globe while it's on screen. */
export class GlobeAnimator {
  private readonly talks: readonly TalkPin[];
  private camera: GlobeCamera;
  private target: GlobeCamera | null = null;
  private pins: ProjectedPin[] = [];
  private ctx: CanvasRenderingContext2D | null = null;
  private size = { width: 0, height: 0, dpr: 0 };
  private selectedId: string | null;
  private hoveredId: string | null = null;
  private autoRotate = false;
  private dragging = false;
  private inView = false;
  private canRotate = true;
  private frameId: number | null = null;
  private pulsePhase = 0;

  constructor(talks: readonly TalkPin[]) {
    this.talks = talks;
    this.selectedId = talks[0]?.id ?? null;
    this.camera = talks[0]
      ? latLngToCameraRotation(talks[0].lat, talks[0].lng)
      : { rotY: 0, rotX: 0.35 };
  }

  /** Ref callback. Draws only while the canvas is visible and matches its size. */
  observe = (canvas: HTMLCanvasElement | null) => {
    if (!canvas) return;

    const refresh = (force: boolean) => {
      if (!this.inView || document.hidden) {
        this.stop();
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const last = this.size;
      if (width !== last.width || height !== last.height || dpr !== last.dpr) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        this.ctx ??= canvas.getContext('2d', { alpha: false });
        this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.size = { width, height, dpr };
      } else if (!force) {
        return;
      }
      this.draw();
      this.run();
    };

    const onVisibilityChange = () => refresh(true);
    const resizeObserver = new ResizeObserver(() => refresh(false));
    resizeObserver.observe(canvas);
    const intersectionObserver = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      this.inView = entry.isIntersecting;
      this.canRotate = entry.intersectionRatio >= MIN_ROTATION_VISIBILITY;
      refresh(true);
    }, { threshold: [0, MIN_ROTATION_VISIBILITY] });
    intersectionObserver.observe(canvas);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      this.stop();
      this.inView = false;
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  };

  setAutoRotate(autoRotate: boolean) {
    this.autoRotate = autoRotate;
    this.run();
  }

  hover(id: string | null) {
    if (id === this.hoveredId) return;
    this.hoveredId = id;
    this.draw();
  }

  /** Selects a talk and turns to it, at once when the turn can't or shouldn't be seen. */
  focus(talk: TalkPin, animate: boolean) {
    this.selectedId = talk.id;
    this.autoRotate = false;
    this.target = latLngToCameraRotation(talk.lat, talk.lng);
    if (animate && this.inView) this.run();
    else this.settle();
  }

  /** Stops where the globe is, even halfway to a talk. */
  cancelTurn() {
    this.target = null;
  }

  /** Stops moving and jumps to the talk it was turning to. */
  settle() {
    this.stop();
    if (!this.target) return;
    this.camera = this.target;
    this.target = null;
    this.draw();
  }

  startDrag() {
    this.dragging = true;
    this.target = null;
    this.stop();
  }

  drag(dx: number, dy: number) {
    this.camera.rotY += dx * DRAG_SPEED;
    this.camera.rotX = Math.max(
      -MAX_ROT_X,
      Math.min(MAX_ROT_X, this.camera.rotX + dy * DRAG_SPEED)
    );
    this.draw();
  }

  endDrag() {
    this.dragging = false;
    this.run();
  }

  talkAt(x: number, y: number): TalkPin | null {
    let closest: TalkPin | null = null;
    let closestDistance = PIN_HIT_RADIUS_PX;
    for (const pin of this.pins) {
      if (!pin.visible) continue;
      const distance = Math.hypot(pin.screenX - x, pin.screenY - y);
      if (distance <= closestDistance) {
        closest = pin.talk;
        closestDistance = distance;
      }
    }
    return closest;
  }

  private draw() {
    if (!this.ctx || !this.inView || document.hidden) return;
    const { selectedId, hoveredId, pulsePhase } = this;
    this.pins = renderAsciiGlobe(
      this.ctx, this.size.width, this.size.height, this.camera, this.talks,
      { selectedId, hoveredId, pulsePhase }
    );
  }

  private get isMoving() {
    return this.target !== null || (this.autoRotate && this.canRotate);
  }

  private stop() {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
  }

  private run() {
    if (!this.ctx || !this.inView || document.hidden || this.dragging || !this.isMoving) {
      this.stop();
      return;
    }
    if (this.frameId !== null) return;

    let lastTime: number | undefined;
    const tick = (now: number) => {
      lastTime ??= now;
      const elapsed = now - lastTime;
      if (elapsed >= 1000 / TARGET_FPS) {
        lastTime = now;
        this.advance(Math.min(0.1, elapsed / 1000));
        this.draw();
      }
      this.frameId = this.isMoving ? requestAnimationFrame(tick) : null;
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private advance(seconds: number) {
    this.pulsePhase += seconds * 3.4;
    if (!this.target) {
      this.camera.rotY += AUTO_ROTATE_SPEED * seconds;
      return;
    }
    const dY = shortestAngleDelta(this.camera.rotY, this.target.rotY);
    const dX = this.target.rotX - this.camera.rotX;
    if (Math.abs(dY) < 0.004 && Math.abs(dX) < 0.004) {
      this.camera = this.target;
      this.target = null;
      return;
    }
    const ease = Math.min(1, seconds * 6.5);
    this.camera.rotY += dY * ease;
    this.camera.rotX += dX * ease;
  }
}
