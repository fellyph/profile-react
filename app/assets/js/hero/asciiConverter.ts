export const ASCII_RAMP = ' .,:;-~=+*oO0#%&@';

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface AsciiGrid {
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  fontSize: number;
}

export interface GridOptions {
  minCols?: number;
  maxCols?: number;
  targetCharWidth?: number;
  charAspectRatio?: number;
}

const DEFAULT_MIN_COLS = 80;
const DEFAULT_MAX_COLS = 260;
const DEFAULT_TARGET_CHAR_WIDTH = 5.5;
const DEFAULT_CHAR_ASPECT_RATIO = 0.6;
const SATURATION_SCALE = Math.round(1.3 * 256);
const SHADOW_LIFT = 14;
const sunsetColors = new Array<string>(32 * 32 * 32);
const charAdvanceCache = new Map<string, number>();
const rampLutCache = new Map<string, string[]>();

function sunsetChannel(value: number, average: number): number {
  const saturated = average + (((value - average) * SATURATION_SCALE) >> 8);
  return clamp(saturated + SHADOW_LIFT, 0, 255) & 0xf8;
}

function sunsetColor(r: number, g: number, b: number): string {
  const average = (77 * r + 150 * g + 29 * b) >> 8;
  const red = sunsetChannel(r, average);
  const green = sunsetChannel(g, average);
  const blue = sunsetChannel(b, average);
  const key = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
  return sunsetColors[key] ??= `rgb(${red},${green},${blue})`;
}

function getRampLut(ramp: string): string[] {
  let lut = rampLutCache.get(ramp);
  if (!lut) {
    lut = Array.from({ length: 256 }, (_, value) => {
      const level = clamp((value / 255 - 0.5) * 1.18 + 0.5, 0, 1);
      const luminance = Math.round(level * 255);
      return ramp[Math.min(ramp.length - 1, Math.floor((luminance / 255) * ramp.length))];
    });
    rampLutCache.set(ramp, lut);
  }
  return lut;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeCoverCrop(
  videoWidth: number,
  videoHeight: number,
  targetWidth: number,
  targetHeight: number,
  focalY: number = 0.5
): CropRect {
  if (
    videoWidth <= 0 ||
    videoHeight <= 0 ||
    targetWidth <= 0 ||
    targetHeight <= 0
  ) {
    return { sx: 0, sy: 0, sw: Math.max(0, videoWidth), sh: Math.max(0, videoHeight) };
  }

  const videoAspect = videoWidth / videoHeight;
  const targetAspect = targetWidth / targetHeight;

  if (targetAspect > videoAspect) {
    const sw = videoWidth;
    const sh = Math.min(videoHeight, videoWidth / targetAspect);
    const maxSy = videoHeight - sh;
    const desiredSy = focalY * videoHeight - sh / 2;
    const sy = clamp(desiredSy, 0, maxSy);
    return { sx: 0, sy, sw, sh };
  }

  const sh = videoHeight;
  const sw = Math.min(videoWidth, videoHeight * targetAspect);
  const sx = (videoWidth - sw) / 2;
  return { sx, sy: 0, sw, sh };
}

export function computeGridDimensions(
  containerWidth: number,
  containerHeight: number,
  options: GridOptions = {}
): AsciiGrid {
  const minCols = options.minCols ?? DEFAULT_MIN_COLS;
  const maxCols = options.maxCols ?? DEFAULT_MAX_COLS;
  const targetCharWidth = options.targetCharWidth ?? DEFAULT_TARGET_CHAR_WIDTH;
  const charAspectRatio = options.charAspectRatio ?? DEFAULT_CHAR_ASPECT_RATIO;

  const safeWidth = Math.max(1, containerWidth);
  const safeHeight = Math.max(1, containerHeight);

  const idealCols = Math.round(safeWidth / targetCharWidth);
  const cols = clamp(idealCols, minCols, maxCols);
  const cellWidth = safeWidth / cols;
  const cellHeight = cellWidth / charAspectRatio;
  const rows = Math.max(1, Math.ceil(safeHeight / cellHeight));
  const fontSize = Math.max(6, Math.round(cellHeight * 1.08));

  return {
    cols,
    rows,
    cellWidth,
    cellHeight,
    fontSize,
  };
}

const VERTICAL_TRAVEL = 0.055;

export function computeCameraCrop(
  crop: CropRect,
  videoHeight: number,
  cameraY: number
): CropRect {
  // Reserve room to look up and down when the landscape video fills the frame.
  const sh = Math.min(crop.sh, videoHeight / (1 + 2 * VERTICAL_TRAVEL));
  if (!sh || (sh === crop.sh && cameraY === 0)) return crop;
  const sw = crop.sw * (sh / crop.sh);
  const sx = crop.sx + (crop.sw - sw) / 2;
  const sy = crop.sy + (crop.sh - sh) / 2 + cameraY * sh * VERTICAL_TRAVEL;
  return { sx, sy: clamp(sy, 0, videoHeight - sh), sw, sh };
}

export function applyHorizontalParallax(
  pixels: Uint8ClampedArray,
  { cols, rows }: AsciiGrid,
  crop: CropRect,
  videoHeight: number,
  { horizonY, shorelineY }: { horizonY: number; shorelineY: number },
  cameraX: number
): void {
  const last = cols - 1;
  const step = cameraX > 0 ? 1 : -1;

  for (let row = 0; row < rows; row++) {
    const y = (crop.sy + ((row + 0.5) / rows) * crop.sh) / videoHeight;
    // On a flat sea, inverse depth grows with distance below the horizon.
    const near = clamp((y - horizonY) / (shorelineY - horizonY), 0, 1);
    const shift = cameraX * (0.08 + 0.18 * near);
    const start = row * cols * 4;

    // Project inside the original edges. Read ahead in the direction of travel
    // so interpolation can reuse the sampled frame without a second buffer.
    for (let col = step > 0 ? 1 : last - 1; col > 0 && col < last; col += step) {
      const x = (2 * col) / last - 1;
      const source = ((x + shift) / (1 + x * shift) + 1) * last / 2;
      const left = Math.floor(source);
      const blend = source - left;
      const from = start + left * 4;
      const to = start + col * 4;
      for (let channel = 0; channel < 3; channel++) {
        const a = pixels[from + channel];
        const b = pixels[from + channel + 4];
        pixels[to + channel] = a + (b - a) * blend;
      }
    }
  }
}

export function renderPixelsToAsciiCanvas(
  ctx: CanvasRenderingContext2D,
  pixels: Uint8ClampedArray,
  grid: AsciiGrid,
  canvasWidth: number,
  canvasHeight: number,
  ramp: string = ASCII_RAMP
): void {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  if (!ramp.length) {
    return;
  }

  const lut = getRampLut(ramp);

  const font = `600 ${grid.fontSize}px "SFMono-Regular", Consolas, "Liberation Mono", Menlo, Courier, monospace`;
  ctx.font = font;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const canScale =
    typeof ctx.measureText === 'function' &&
    typeof ctx.save === 'function' &&
    typeof ctx.scale === 'function' &&
    typeof ctx.restore === 'function';

  let charAdvance = 0;
  if (canScale) {
    const cachedAdvance = charAdvanceCache.get(font);
    if (cachedAdvance !== undefined) {
      charAdvance = cachedAdvance;
    } else {
      const measured = ctx.measureText('M').width;
      if (Number.isFinite(measured) && measured > 0) {
        charAdvance = measured;
        charAdvanceCache.set(font, measured);
      }
    }
  }

  let lastColor = '';
  const { cols, rows, cellWidth, cellHeight } = grid;
  const useHorizontalScale = canScale && charAdvance > 0;
  const xStep = useHorizontalScale ? charAdvance : cellWidth;

  if (useHorizontalScale) {
    ctx.save();
    ctx.scale(cellWidth / charAdvance, 1);
  }

  try {
    for (let row = 0; row < rows; row++) {
      const y = row * cellHeight;
      let idx = row * cols * 4;
      let runStart = 0;
      let runColor = '';
      let run = '';

      for (let col = 0; col <= cols; col++, idx += 4) {
        let char = ' ';
        let color = '';
        if (col < cols) {
          const r = pixels[idx];
          const g = pixels[idx + 1];
          const b = pixels[idx + 2];
          char = lut[(54 * r + 183 * g + 19 * b) >> 8];
          if (char !== ' ') color = sunsetColor(r, g, b);
        }
        if (color !== runColor) {
          if (run) {
            if (runColor !== lastColor) {
              ctx.fillStyle = runColor;
              lastColor = runColor;
            }
            ctx.fillText(run, runStart * xStep, y);
          }
          runStart = col;
          runColor = color;
          run = '';
        }
        if (color) run += char;
      }
    }
  } finally {
    if (useHorizontalScale) {
      ctx.restore();
    }
  }
}
