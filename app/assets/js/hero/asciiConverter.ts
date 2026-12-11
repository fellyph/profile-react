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
const TERMINAL_TONES = [
  '#050804', '#101710', '#152411', '#1d3616',
  '#24481a', '#2d5a1d', '#35721b', '#418a1d',
  '#4aa519', '#52bc17', '#5bd51a', '#5bec13',
  '#7bff3a', '#94f552', '#bdf98f', '#e2fdd3',
];
const charAdvanceCache = new Map<string, number>();
const rampLutCache = new Map<string, string[]>();

function getRampLut(ramp: string): string[] {
  let lut = rampLutCache.get(ramp);
  if (!lut) {
    lut = Array.from({ length: 256 }, (_, value) => {
      const level = clamp((value / 255 - 0.5) * 1.18 + 0.5, 0, 1);
      return ramp[Math.min(ramp.length - 1, Math.floor(level * ramp.length))];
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

export function renderPixelsToAsciiCanvas(
  ctx: CanvasRenderingContext2D,
  pixels: Uint8ClampedArray,
  grid: AsciiGrid,
  canvasWidth: number,
  canvasHeight: number,
  ramp: string = ASCII_RAMP
): void {
  ctx.fillStyle = TERMINAL_TONES[0];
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

  let lastColorKey = -1;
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
      let runTone = -1;
      let run = '';

      for (let col = 0; col <= cols; col++, idx += 4) {
        const endOfRow = col === cols;
        const luminance = endOfRow ? 0 :
          (54 * pixels[idx] + 183 * pixels[idx + 1] + 19 * pixels[idx + 2]) >> 8;
        const char = endOfRow ? ' ' : lut[luminance];
        const tone = char === ' ' ? -1 : luminance >> 4;
        if (tone !== runTone) {
          if (run) {
            if (runTone !== lastColorKey) {
              ctx.fillStyle = TERMINAL_TONES[runTone];
              lastColorKey = runTone;
            }
            ctx.fillText(run, runStart * xStep, y);
          }
          runStart = col;
          runTone = tone;
          run = '';
        }
        if (tone !== -1) run += char;
      }
    }
  } finally {
    if (useHorizontalScale) {
      ctx.restore();
    }
  }
}
