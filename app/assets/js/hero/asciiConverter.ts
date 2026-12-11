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
const COLOR_CACHE_MAX_SIZE = 8192;
const LUMINANCE_CONTRAST_GAIN = 1.18;
const COLOR_SATURATION_GAIN = 1.3;
const COLOR_SHADOW_LIFT = 14;
const COLOR_QUANTIZE_MASK = 0xf8;
const FIXED_SATURATION_SCALE = Math.round(COLOR_SATURATION_GAIN * 256);

const rampLutCache = new Map<string, string[]>();
const colorStringCache = new Map<number, string>();
const charAdvanceCache = new Map<string, number>();

function stretchLuminance(raw: number): number {
  const stretched = clamp((raw / 255 - 0.5) * LUMINANCE_CONTRAST_GAIN + 0.5, 0, 1);
  return Math.round(stretched * 255);
}

function getColorString(colorKey: number): string {
  let colorStr = colorStringCache.get(colorKey);
  if (colorStr === undefined) {
    if (colorStringCache.size >= COLOR_CACHE_MAX_SIZE) {
      colorStringCache.clear();
    }
    colorStr = `rgb(${colorKey >> 16},${(colorKey >> 8) & 0xff},${colorKey & 0xff})`;
    colorStringCache.set(colorKey, colorStr);
  }
  return colorStr;
}

function getRampLut(ramp: string): string[] {
  const cached = rampLutCache.get(ramp);
  if (cached) {
    return cached;
  }

  const rampLen = ramp.length;
  const lut = new Array<string>(256);
  for (let i = 0; i < 256; i++) {
    const lum = stretchLuminance(i);
    const charIndex = Math.min(rampLen - 1, Math.floor((lum / 255) * rampLen));
    lut[i] = ramp[charIndex];
  }

  rampLutCache.set(ramp, lut);
  return lut;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeLuminance(r: number, g: number, b: number): number {
  const raw = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return stretchLuminance(raw);
}

export function luminanceToAsciiChar(
  r: number,
  g: number,
  b: number,
  ramp: string = ASCII_RAMP
): string {
  if (!ramp.length) {
    return ' ';
  }
  const lum = computeLuminance(r, g, b);
  const index = Math.min(
    ramp.length - 1,
    Math.floor((lum / 255) * ramp.length)
  );
  return ramp[index];
}

export function enhanceSunsetColor(
  r: number,
  g: number,
  b: number
): [number, number, number] {
  const avg = 0.299 * r + 0.587 * g + 0.114 * b;

  const nr = clamp(
    Math.round(avg + (r - avg) * COLOR_SATURATION_GAIN + COLOR_SHADOW_LIFT),
    0,
    255
  );
  const ng = clamp(
    Math.round(avg + (g - avg) * COLOR_SATURATION_GAIN + COLOR_SHADOW_LIFT),
    0,
    255
  );
  const nb = clamp(
    Math.round(avg + (b - avg) * COLOR_SATURATION_GAIN + COLOR_SHADOW_LIFT),
    0,
    255
  );

  return [nr, ng, nb];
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
      let runColorKey = -1;
      let runStartCol = 0;
      let runText = '';

      for (let col = 0; col < cols; col++, idx += 4) {
        const r = pixels[idx];
        const g = pixels[idx + 1];
        const b = pixels[idx + 2];

        const rawLum = (54 * r + 183 * g + 19 * b) >> 8;
        const char = lut[rawLum];
        if (char === ' ') {
          if (runColorKey !== -1) {
            if (runColorKey !== lastColorKey) {
              ctx.fillStyle = getColorString(runColorKey);
              lastColorKey = runColorKey;
            }
            ctx.fillText(runText, runStartCol * xStep, y);
            runColorKey = -1;
            runText = '';
          }
          continue;
        }

        const avg = (77 * r + 150 * g + 29 * b) >> 8;
        const er = avg + (((r - avg) * FIXED_SATURATION_SCALE) >> 8) + COLOR_SHADOW_LIFT;
        const eg = avg + (((g - avg) * FIXED_SATURATION_SCALE) >> 8) + COLOR_SHADOW_LIFT;
        const eb = avg + (((b - avg) * FIXED_SATURATION_SCALE) >> 8) + COLOR_SHADOW_LIFT;

        const qr = (er < 0 ? 0 : er > 255 ? 255 : er) & COLOR_QUANTIZE_MASK;
        const qg = (eg < 0 ? 0 : eg > 255 ? 255 : eg) & COLOR_QUANTIZE_MASK;
        const qb = (eb < 0 ? 0 : eb > 255 ? 255 : eb) & COLOR_QUANTIZE_MASK;
        const colorKey = (qr << 16) | (qg << 8) | qb;

        if (colorKey === runColorKey) {
          runText += char;
        } else {
          if (runColorKey !== -1) {
            if (runColorKey !== lastColorKey) {
              ctx.fillStyle = getColorString(runColorKey);
              lastColorKey = runColorKey;
            }
            ctx.fillText(runText, runStartCol * xStep, y);
          }
          runColorKey = colorKey;
          runStartCol = col;
          runText = char;
        }
      }

      if (runColorKey !== -1) {
        if (runColorKey !== lastColorKey) {
          ctx.fillStyle = getColorString(runColorKey);
          lastColorKey = runColorKey;
        }
        ctx.fillText(runText, runStartCol * xStep, y);
      }
    }
  } finally {
    if (useHorizontalScale) {
      ctx.restore();
    }
  }
}
