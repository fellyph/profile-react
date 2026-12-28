import type { AsciiCells } from './glyphPicker';

export const ASCII_RAMP = ' .,:;-~=+*oO0#%&@';
export const ASCII_FONT =
  '"SFMono-Regular", Consolas, "Liberation Mono", Menlo, Courier, monospace';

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
// Neighbors this close in every channel share one fillText call.
const RUN_TOLERANCE = 10;
const sunsetColors = new Array<string>(32 * 32 * 32);
const charAdvanceCache = new Map<string, number>();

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

function similarColor(colors: Uint8ClampedArray, a: number, b: number): boolean {
  return Math.abs(colors[a * 4] - colors[b * 4]) < RUN_TOLERANCE &&
    Math.abs(colors[a * 4 + 1] - colors[b * 4 + 1]) < RUN_TOLERANCE &&
    Math.abs(colors[a * 4 + 2] - colors[b * 4 + 2]) < RUN_TOLERANCE;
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
// Share of the frame's width that a full pan leaves behind.
const PAN_TRAVEL = 0.22;

export function computeCameraCrop(
  crop: CropRect,
  videoHeight: number,
  cameraY = 0,
  pan = 0
): CropRect {
  // Reserve room to look up and down when the landscape video fills the frame.
  const sh = Math.min(crop.sh, videoHeight / (1 + 2 * VERTICAL_TRAVEL));
  if (!sh || (sh === crop.sh && cameraY === 0 && pan === 0)) return crop;
  const sw = crop.sw * (sh / crop.sh);
  const sx = crop.sx + (crop.sw - sw) / 2;
  const sy = crop.sy + (crop.sh - sh) / 2 + cameraY * sh * VERTICAL_TRAVEL;
  // The clips are as wide as the hero, so turning also moves closer to one side.
  const zoom = 1 - PAN_TRAVEL * Math.abs(pan);
  return {
    sx: sx + sw * PAN_TRAVEL * Math.max(pan, 0),
    sy: clamp(sy, 0, videoHeight - sh) + sh * (1 - zoom) / 2,
    sw: sw * zoom,
    sh: sh * zoom,
  };
}

export function renderAsciiCanvas(
  ctx: CanvasRenderingContext2D,
  { chars, glyphs, colors }: AsciiCells,
  grid: AsciiGrid,
  canvasWidth: number,
  canvasHeight: number
): void {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  const font = `600 ${grid.fontSize}px ${ASCII_FONT}`;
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
      let cell = row * cols;
      let runStart = 0;
      let runCell = 0;
      let runColor = '';
      let run = '';

      for (let col = 0; col <= cols; col++, cell++) {
        let glyph = 0;
        let color = '';
        if (col < cols) {
          glyph = glyphs[cell];
          if (glyph) {
            color = runColor && similarColor(colors, runCell, cell)
              ? runColor
              : sunsetColor(colors[cell * 4], colors[cell * 4 + 1], colors[cell * 4 + 2]);
          }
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
          runCell = cell;
          runColor = color;
          run = '';
        }
        if (color) run += chars[glyph];
      }
    }
  } finally {
    if (useHorizontalScale) {
      ctx.restore();
    }
  }
}
