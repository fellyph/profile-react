import {
  ASCII_RAMP,
  type AsciiGrid,
  computeCameraCrop,
  computeCoverCrop,
  computeGridDimensions,
  renderAsciiCanvas,
} from './asciiConverter';
import { FrameBudget } from './frameBudget';
import { GlyphPicker, SAMPLES_X, SAMPLES_Y } from './glyphPicker';
import { advanceCamera, createCamera, projectScene } from './heroCamera';
import type { HeroScene } from './heroScenes';
import { sweepScene } from './sceneSweep';

const TARGET_FPS = 20;
const SWEEP_SECONDS = 0.9;

export interface HeroFrame {
  video: HTMLVideoElement;
  /** Holds the projected frame. CSS stretches it over the text as a glow. */
  sampler: HTMLCanvasElement;
  scene: HeroScene;
  still: boolean;
  /** Draws even if this moment of the clip is already on screen. */
  force?: boolean;
  mediaTime?: number;
}

/** Draws video frames as text and keeps everything that lasts between draws. */
export class HeroRenderer {
  readonly camera = createCamera();
  private readonly budget = new FrameBudget();
  private picker: GlyphPicker | undefined;
  private displayCtx: CanvasRenderingContext2D | null = null;
  private samplerCtx: CanvasRenderingContext2D | null = null;
  private grid: AsciiGrid | null = null;
  private size = { width: 0, height: 0 };
  private lastTime: number | null = null;
  private projected: ImageData | null = null;
  private outgoing: ImageData | null = null;

  /** Treats the next draw as the first one of a clip. */
  restart() {
    this.lastTime = null;
    this.grid = null;
  }

  /** Forgets the frames on screen, so the next scene appears without a sweep. */
  clear() {
    this.projected = null;
    this.outgoing = null;
  }

  resetCamera() {
    Object.assign(this.camera, createCamera());
  }

  /** Sweeps to the next scene over the last projected view, with its own horizon. */
  sweepFromCurrent() {
    if (!this.projected) return;
    this.outgoing = this.projected;
    this.projected = null;
  }

  /** Fits the canvas to its container. Returns whether it needs a new draw. */
  resize(canvas: HTMLCanvasElement, container: { width: number; height: number }): boolean {
    const width = Math.max(1, Math.round(container.width));
    const height = Math.max(1, Math.round(container.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (
      this.grid &&
      canvas.width === pixelWidth &&
      canvas.height === pixelHeight &&
      this.size.width === width &&
      this.size.height === height
    ) {
      return false;
    }

    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    this.displayCtx ??= canvas.getContext('2d', { alpha: false });
    this.displayCtx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.size = { width, height };
    this.grid = computeGridDimensions(width, height, this.budget);
    return true;
  }

  /** Returns whether this drew the first frame of a clip. */
  draw({ video, sampler, scene, still, force = false, mediaTime }: HeroFrame): boolean {
    const { grid, displayCtx } = this;
    const { width, height } = this.size;
    if (!grid || !displayCtx || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return false;
    }

    const timestamp = mediaTime ?? video.currentTime;
    const previous = this.lastTime;
    const fps = this.budget.frameRate(TARGET_FPS);
    if (
      !force &&
      previous !== null &&
      Math.round(previous * fps) === Math.round(timestamp * fps)
    ) {
      return false;
    }

    const start = performance.now();
    this.samplerCtx ??= sampler.getContext('2d', { willReadFrequently: true });
    const { samplerCtx } = this;
    if (!samplerCtx) return false;
    const sampled = { cols: grid.cols * SAMPLES_X, rows: grid.rows * SAMPLES_Y };
    if (sampler.width !== sampled.cols || sampler.height !== sampled.rows) {
      sampler.width = sampled.cols;
      sampler.height = sampled.rows;
      // The last row of text can extend past the hero.
      sampler.style.height = `${grid.rows * grid.cellHeight}px`;
    }

    // Only decoded playback time moves the camera. Keep its phase across clips.
    const dt = previous === null || force ? 0 : timestamp - previous;
    const view = still ? null : advanceCamera(this.camera, dt < 0 ? 1 / fps : dt);
    const { videoWidth, videoHeight } = video;
    const crop = computeCameraCrop(
      computeCoverCrop(videoWidth, videoHeight, width, height, scene.focalY),
      videoHeight,
      view?.y,
      view?.pan
    );
    samplerCtx.drawImage(
      video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, sampled.cols, sampled.rows
    );

    const source = samplerCtx.getImageData(0, 0, sampled.cols, sampled.rows);
    let image = source;
    if (view) {
      if (this.projected?.width !== sampled.cols || this.projected.height !== sampled.rows) {
        this.projected = samplerCtx.createImageData(sampled.cols, sampled.rows);
      }
      image = this.projected;
      projectScene(source.data, image.data, sampled, crop, videoHeight, scene, view);
    }
    if (this.outgoing) {
      const { width: cols, height: rows, data } = this.outgoing;
      if (timestamp >= SWEEP_SECONDS || cols !== sampled.cols || rows !== sampled.rows) {
        this.outgoing = null;
      } else {
        sweepScene(image.data, data, grid, timestamp / SWEEP_SECONDS);
      }
    }
    if (image !== source) samplerCtx.putImageData(image, 0, 0);

    this.picker ??= new GlyphPicker(ASCII_RAMP);
    renderAsciiCanvas(displayCtx, this.picker.pick(image.data, grid), grid, width, height);
    this.lastTime = timestamp;

    if (!force) {
      const previousWidth = this.budget.targetCharWidth;
      this.budget.record(performance.now() - start);
      if (this.budget.targetCharWidth !== previousWidth) {
        this.grid = computeGridDimensions(width, height, this.budget);
      }
    }
    return previous === null;
  }
}
