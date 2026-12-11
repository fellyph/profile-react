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

const rampLutCache = new Map<string, string[]>();
const colorStringCache = new Map<number, string>();
const charAdvanceCache = new Map<string, number>();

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
    const stretched = clamp((i / 255 - 0.5) * 1.18 + 0.5, 0, 1);
    const lum = Math.round(stretched * 255);
    const charIndex = Math.min(rampLen - 1, Math.floor((lum / 255) * rampLen));
    lut[i] = ramp[charIndex];
  }

  rampLutCache.set(ramp, lut);
  return lut;
}

/**
 * Clamp a numeric value into the inclusive [min, max] range.
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Compute perceptual luminance (0..255) using Rec. 709 coefficients
 * with gentle contrast expansion so ocean waves, clouds, and sun
 * span the full ASCII ramp clearly.
 */
export function computeLuminance(r: number, g: number, b: number): number {
  const raw = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const normalized = raw / 255;
  // Slight S-curve / contrast stretch around mid-tones
  const stretched = clamp((normalized - 0.5) * 1.18 + 0.5, 0, 1);
  return Math.round(stretched * 255);
}

/**
 * Map an RGB pixel to a character from the ASCII luminance ramp.
 */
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

/**
 * Gently boost color saturation and lift deep shadows so colored ASCII
 * characters stay vivid and legible on a pure black background.
 */
export function enhanceSunsetColor(
  r: number,
  g: number,
  b: number
): [number, number, number] {
  const avg = 0.299 * r + 0.587 * g + 0.114 * b;
  const saturation = 1.3;
  const lift = 14;

  const nr = clamp(Math.round(avg + (r - avg) * saturation + lift), 0, 255);
  const ng = clamp(Math.round(avg + (g - avg) * saturation + lift), 0, 255);
  const nb = clamp(Math.round(avg + (b - avg) * saturation + lift), 0, 255);

  return [nr, ng, nb];
}

/**
 * Compute source crop rectangle for CSS `object-fit: cover` behavior
 * centered horizontally and positioned vertically at `focalY` (0..1).
 * For video-meia-praia.mp4 (480x854), focalY ~ 0.48 centers on the sun,
 * horizon clouds, and rolling ocean waves on wide desktop viewports
 * while revealing more vertical sky & sandy beach on tall mobile screens.
 */
export function computeCoverCrop(
  videoWidth: number,
  videoHeight: number,
  targetWidth: number,
  targetHeight: number,
  focalY: number = 0.48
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
    // Target is wider than source (e.g. desktop hero with portrait video): crop vertically
    const sw = videoWidth;
    const sh = Math.min(videoHeight, videoWidth / targetAspect);
    const maxSy = videoHeight - sh;
    const desiredSy = focalY * videoHeight - sh / 2;
    const sy = clamp(desiredSy, 0, maxSy);
    return { sx: 0, sy, sw, sh };
  }

  // Target is taller/narrower than source: crop horizontally, centered
  const sh = videoHeight;
  const sw = Math.min(videoWidth, videoHeight * targetAspect);
  const sx = (videoWidth - sw) / 2;
  return { sx, sy: 0, sw, sh };
}

/**
 * Calculate responsive ASCII grid dimensions for a container, targeting
 * high-resolution ~220-260 columns on desktop and scaling down cleanly
 * on mobile while respecting monospace character proportions.
 */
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

/**
 * Render an RGBA pixel buffer (cols * rows * 4 bytes) as colored ASCII
 * characters onto a 2D canvas context.
 */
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
        const er = avg + (((r - avg) * 333) >> 8) + 14;
        const eg = avg + (((g - avg) * 333) >> 8) + 14;
        const eb = avg + (((b - avg) * 333) >> 8) + 14;

        // Quantize to multiples of 8 (32 levels/channel) to lengthen runs and reduce fillStyle changes
        const qr = (er < 0 ? 0 : er > 255 ? 255 : er) & 0xf8;
        const qg = (eg < 0 ? 0 : eg > 255 ? 255 : eg) & 0xf8;
        const qb = (eb < 0 ? 0 : eb > 255 ? 255 : eb) & 0xf8;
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
