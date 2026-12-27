import { ASCII_FONT, clamp, type AsciiGrid } from './asciiConverter';

// The clips hold about 2x3 pixels per character on a desktop hero.
export const SAMPLES_X = 2;
export const SAMPLES_Y = 3;
const SAMPLES = SAMPLES_X * SAMPLES_Y;

const PRINTABLE = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
const GLYPH_WIDTH = 12;
const GLYPH_HEIGHT = 21;

const CONTRAST = 1.18;
const LOCAL_CONTRAST = 0.9;
// Cells with less tonal range than this read as a flat area.
const FLAT_RANGE = 0.12;
// How much better a new glyph must fit before it replaces the current one.
const FLAT_HOLD = 0.3;
const SHAPE_HOLD = 0.03;

export interface AsciiCells {
  /** Index 0 is a space. */
  chars: readonly string[];
  /** One index into chars per cell. */
  glyphs: Uint8Array;
  /** One RGBA mean per cell. */
  colors: Uint8ClampedArray;
}

/** Ink in each 2x3 region of every character, relative to the densest region. */
function measureInk(chars: readonly string[]): Float32Array {
  const ink = new Float32Array(chars.length * SAMPLES);
  const canvas = document.createElement('canvas');
  canvas.width = GLYPH_WIDTH * chars.length;
  canvas.height = GLYPH_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return ink;

  ctx.font = `600 ${Math.round(GLYPH_HEIGHT * 1.08)}px ${ASCII_FONT}`;
  ctx.textBaseline = 'top';
  ctx.scale(GLYPH_WIDTH / ctx.measureText('M').width, 1);
  ctx.fillText(chars.join(''), 0, 0);

  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    const row = Math.floor((y * SAMPLES_Y) / GLYPH_HEIGHT) * SAMPLES_X;
    for (let x = 0; x < canvas.width; x++) {
      const column = Math.floor(((x % GLYPH_WIDTH) * SAMPLES_X) / GLYPH_WIDTH);
      ink[Math.floor(x / GLYPH_WIDTH) * SAMPLES + row + column] +=
        data[(y * canvas.width + x) * 4 + 3];
    }
  }
  const densest = ink.reduce((most, value) => Math.max(most, value), 1);
  return ink.map((value) => value / densest);
}

/**
 * Chooses a character for each cell and remembers it, so video noise doesn't
 * make the text flicker. Flat areas follow the ramp. Edges use the character
 * whose shape is closest to the samples inside the cell.
 */
export class GlyphPicker {
  private readonly chars: string[];
  private readonly ink: Float32Array;
  private readonly rampGlyphs: Uint8Array;
  private readonly rampLevels: Int16Array;
  private readonly inkByTone: Float32Array;
  // Nearest glyph + 1 for six samples of three bits each. Zero is unknown.
  private readonly nearest = new Uint8Array(1 << (3 * SAMPLES));
  private readonly target = new Float32Array(SAMPLES);
  private glyphs = new Uint8Array(0);
  private colors = new Uint8ClampedArray(0);
  // Brightness of each sample, grouped by cell.
  private light = new Float32Array(0);
  // Running totals of cell brightness, with an empty first row and column.
  private totals = new Float64Array(0);

  constructor(ramp: string) {
    const levels = [...(ramp || ' ')];
    this.chars = [...new Set([...PRINTABLE, ...levels])];
    this.ink = measureInk(this.chars);
    this.rampGlyphs = Uint8Array.from(levels, (char) => this.chars.indexOf(char));
    this.rampLevels = new Int16Array(this.chars.length).fill(-1);
    this.rampGlyphs.forEach((glyph, level) => { this.rampLevels[glyph] = level; });

    // Give edges the same weight as the ramp at each tone, or they stand out.
    let heaviest = 0;
    const weights = Array.from(this.rampGlyphs, (glyph) => {
      let total = 0;
      for (let i = 0; i < SAMPLES; i++) total += this.ink[glyph * SAMPLES + i];
      return (heaviest = Math.max(heaviest, total / SAMPLES));
    });
    this.inkByTone = Float32Array.from({ length: 256 }, (_, tone) => {
      const level = clamp((tone / 255) * weights.length - 0.5, 0, weights.length - 1);
      const below = Math.floor(level);
      const above = Math.min(below + 1, weights.length - 1);
      return weights[below] + (weights[above] - weights[below]) * (level - below);
    });
  }

  /** Takes RGBA samples, SAMPLES_X by SAMPLES_Y for each cell. */
  pick(samples: Uint8ClampedArray, { cols, rows }: Pick<AsciiGrid, 'cols' | 'rows'>): AsciiCells {
    const count = cols * rows;
    if (this.glyphs.length !== count) {
      this.glyphs = new Uint8Array(count);
      this.colors = new Uint8ClampedArray(count * 4);
      this.light = new Float32Array(count * SAMPLES);
    }
    if (this.totals.length !== (cols + 1) * (rows + 1)) {
      this.totals = new Float64Array((cols + 1) * (rows + 1));
    }
    const { glyphs, colors, light, totals, target, rampGlyphs, rampLevels, inkByTone } = this;
    const stride = cols * SAMPLES_X * 4;

    for (let row = 0, cell = 0; row < rows; row++) {
      let rowLight = 0;
      for (let col = 0; col < cols; col++, cell++) {
        let r = 0;
        let g = 0;
        let b = 0;
        for (let i = 0; i < SAMPLES; i++) {
          const offset = (row * SAMPLES_Y + (i >> 1)) * stride + (col * SAMPLES_X + (i & 1)) * 4;
          const red = samples[offset];
          const green = samples[offset + 1];
          const blue = samples[offset + 2];
          const value = (54 * red + 183 * green + 19 * blue) / 65280;
          light[cell * SAMPLES + i] = value;
          rowLight += value / SAMPLES;
          r += red;
          g += green;
          b += blue;
        }
        colors[cell * 4] = r / SAMPLES;
        colors[cell * 4 + 1] = g / SAMPLES;
        colors[cell * 4 + 2] = b / SAMPLES;
        const total = (row + 1) * (cols + 1) + col + 1;
        totals[total] = totals[total - cols - 1] + rowLight;
      }
    }

    for (let row = 0, cell = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++, cell++) {
        const lift = LOCAL_CONTRAST * (
          meanLight(totals, cols, col, col + 1, row, row + 1) - meanLight(
            totals, cols,
            Math.max(0, col - 4), Math.min(cols, col + 5),
            Math.max(0, row - 2), Math.min(rows, row + 3)
          )
        );
        let darkest = 1;
        let brightest = 0;
        let total = 0;
        for (let i = 0; i < SAMPLES; i++) {
          const tone = clamp((light[cell * SAMPLES + i] + lift - 0.5) * CONTRAST + 0.5, 0, 1);
          target[i] = tone;
          total += tone;
          if (tone < darkest) darkest = tone;
          if (tone > brightest) brightest = tone;
        }

        if (brightest - darkest < FLAT_RANGE) {
          const position = (total / SAMPLES) * rampGlyphs.length;
          const current = rampLevels[glyphs[cell]];
          const keep = current >= 0 &&
            position > current - FLAT_HOLD && position < current + 1 + FLAT_HOLD;
          if (!keep) {
            glyphs[cell] = rampGlyphs[Math.min(rampGlyphs.length - 1, Math.floor(position))];
          }
          continue;
        }

        // Darken the weaker samples so the edge survives in a single character.
        const peak = inkByTone[Math.round(brightest * 255)];
        let key = 0;
        for (let i = 0; i < SAMPLES; i++) {
          const ink = inkByTone[Math.round(target[i] * 255)];
          target[i] = peak ? ink * Math.sqrt(ink / peak) : 0;
          key = (key << 3) | Math.round(target[i] * 7);
        }
        const best = this.closest(key);
        if (this.distance(glyphs[cell]) - this.distance(best) >= SHAPE_HOLD) glyphs[cell] = best;
      }
    }
    return { chars: this.chars, glyphs, colors };
  }

  private distance(glyph: number): number {
    let sum = 0;
    for (let i = 0; i < SAMPLES; i++) {
      const difference = this.target[i] - this.ink[glyph * SAMPLES + i];
      sum += difference * difference;
    }
    return sum;
  }

  private closest(key: number): number {
    if (!this.nearest[key]) {
      let best = 0;
      let shortest = Infinity;
      for (let glyph = 0; glyph < this.chars.length; glyph++) {
        const distance = this.distance(glyph);
        if (distance < shortest) {
          shortest = distance;
          best = glyph;
        }
      }
      this.nearest[key] = best + 1;
    }
    return this.nearest[key] - 1;
  }
}

/** Averages a rectangle of cells from running totals, whatever its size. */
function meanLight(
  totals: Float64Array, cols: number,
  left: number, right: number, top: number, bottom: number
): number {
  const above = top * (cols + 1);
  const below = bottom * (cols + 1);
  const sum = totals[below + right] - totals[below + left] - totals[above + right] + totals[above + left];
  return sum / ((right - left) * (bottom - top));
}
