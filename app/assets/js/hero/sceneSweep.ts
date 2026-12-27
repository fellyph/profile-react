import { SAMPLES_X, SAMPLES_Y } from './glyphPicker';
import { type AsciiGrid } from './asciiConverter';

// Rows still decoding, as a share of the hero's height.
const BAND = 0.14;
const PHOSPHOR = [91, 236, 19];

/**
 * Redraws the screen from top to bottom, like a terminal. Rows above the band
 * already show the new scene and rows below keep the old one. The band holds
 * green noise, which the glyph picker turns into scrambled characters.
 */
export function sweepScene(
  incoming: Uint8ClampedArray,
  outgoing: Uint8ClampedArray,
  { cols, rows }: Pick<AsciiGrid, 'cols' | 'rows'>,
  progress: number
) {
  const stride = cols * SAMPLES_X * 4;
  const rowBytes = stride * SAMPLES_Y;
  const band = BAND * rows;
  const front = progress * (rows + 2 * band);

  for (let row = 0; row < rows; row++) {
    const start = row * rowBytes;
    if (row > front) {
      incoming.set(outgoing.subarray(start, start + rowBytes), start);
      continue;
    }
    if (row < front - 2 * band) continue;

    for (let col = 0; col < cols; col++) {
      // Stagger each cell so the band has a ragged edge.
      const age = (front - row) / band - stagger(col, row);
      if (age > 1) continue;
      for (let y = 0; y < SAMPLES_Y; y++) {
        for (let x = 0; x < SAMPLES_X; x++) {
          const offset = start + y * stride + (col * SAMPLES_X + x) * 4;
          const lit = Math.random() < 0.6 ? 1 - 0.6 * age : 0;
          for (let channel = 0; channel < 3; channel++) {
            incoming[offset + channel] = age <= 0
              ? outgoing[offset + channel]
              : PHOSPHOR[channel] * lit;
          }
        }
      }
    }
  }
}

function stagger(col: number, row: number): number {
  const wave = Math.sin(col * 12.9898 + row * 78.233) * 43758.5453;
  return wave - Math.floor(wave);
}
