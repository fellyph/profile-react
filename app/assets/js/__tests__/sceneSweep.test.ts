import { SAMPLES_X, SAMPLES_Y } from '../hero/glyphPicker';
import { sweepScene } from '../hero/sceneSweep';

const grid = { cols: 20, rows: 40 };
const OLD = 200;
const NEW = 100;

/** Classifies each row of cells after a sweep from a gray 200 scene to a gray 100 one. */
function rowsAt(progress: number) {
  const rowBytes = grid.cols * SAMPLES_X * SAMPLES_Y * 4;
  const incoming = new Uint8ClampedArray(rowBytes * grid.rows).fill(NEW);
  sweepScene(incoming, new Uint8ClampedArray(incoming.length).fill(OLD), grid, progress);
  return Array.from({ length: grid.rows }, (_, row) => {
    const values = incoming.subarray(row * rowBytes, (row + 1) * rowBytes)
      .filter((_, i) => i % 4 !== 3);
    if (values.every((value) => value === NEW)) return 'new';
    return values.every((value) => value === OLD) ? 'old' : 'decoding';
  });
}

it('starts on the old scene and ends on the new one', () => {
  expect(new Set(rowsAt(0))).toEqual(new Set(['old']));
  expect(new Set(rowsAt(1))).toEqual(new Set(['new']));
});

it('moves one decoding band down the screen without mixing the two scenes', () => {
  const order = rowsAt(0.5).filter((state, row, rows) => state !== rows[row - 1]);
  expect(order).toEqual(['new', 'decoding', 'old']);
  const front = (progress: number) => rowsAt(progress).lastIndexOf('decoding');
  expect(front(0.7)).toBeGreaterThan(front(0.3));
});
