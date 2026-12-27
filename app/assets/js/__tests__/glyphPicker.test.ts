import { ASCII_RAMP } from '../hero/asciiConverter';
import { GlyphPicker, SAMPLES_X, SAMPLES_Y } from '../hero/glyphPicker';

// Stand-in for the browser's font: ink per region, left to right, top to bottom.
const SHAPES: Record<string, number[]> = {
  '"': [1, 1, 0, 0, 0, 0],
  _: [0, 0, 0, 0, 1, 1],
  '[': [1, 0, 1, 0, 1, 0],
};

function inkFor(char: string) {
  const level = ASCII_RAMP.indexOf(char) / (ASCII_RAMP.length - 1);
  return SHAPES[char] ?? new Array(6).fill(level < 0 ? 0.5 : level);
}

beforeEach(() => {
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    let text = '';
    return {
      scale: jest.fn(),
      measureText: () => ({ width: 10 }),
      fillText: (value: string) => { text = value; },
      getImageData: (_x: number, _y: number, width: number, height: number) => {
        const data = new Uint8ClampedArray(width * height * 4);
        const glyphWidth = width / text.length;
        for (let i = 0; i < width * height; i++) {
          const x = i % width;
          const row = Math.floor((Math.floor(i / width) * SAMPLES_Y) / height);
          const column = Math.floor(((x % glyphWidth) * SAMPLES_X) / glyphWidth);
          data[i * 4 + 3] = inkFor(text[Math.floor(x / glyphWidth)])[row * SAMPLES_X + column] * 255;
        }
        return { data };
      },
    } as unknown as CanvasRenderingContext2D;
  });
});

afterEach(() => jest.restoreAllMocks());

function pickOne(picker: GlyphPicker, samples: number[]) {
  const pixels = Uint8ClampedArray.from(samples.flatMap((value) => [value, value, value, 255]));
  const { chars, glyphs } = picker.pick(pixels, { cols: 1, rows: 1 });
  return chars[glyphs[0]];
}
const flat = (value: number) => new Array<number>(6).fill(value);

it('maps flat areas to the ramp, with blanks at the dark end', () => {
  const picker = new GlyphPicker(ASCII_RAMP);
  expect(pickOne(picker, flat(0))).toBe(' ');
  expect(pickOne(picker, flat(255))).toBe('@');
  expect(pickOne(new GlyphPicker(''), flat(255))).toBe(' ');
});

it.each([
  ['"', [255, 255, 0, 0, 0, 0]],
  ['_', [0, 0, 0, 0, 255, 255]],
  ['[', [255, 0, 255, 0, 255, 0]],
])('draws an edge with %s, the character of the same shape', (char, samples) => {
  expect(pickOne(new GlyphPicker(ASCII_RAMP), samples)).toBe(char);
});

it('ignores video noise between two tones and follows a real change', () => {
  const picker = new GlyphPicker(ASCII_RAMP);
  const before = pickOne(picker, flat(128));
  const boundary = Array.from({ length: 40 }, (_, i) => 128 + i)
    .find((value) => pickOne(new GlyphPicker(ASCII_RAMP), flat(value)) !== before)!;
  expect(pickOne(picker, flat(boundary))).toBe(before);
  expect(pickOne(picker, flat(boundary + 12))).not.toBe(before);
});

it('reports the mean color of each cell', () => {
  const pixels = new Uint8ClampedArray(6 * 4).map((_, i) => [i < 12 ? 200 : 100, 60, 0, 255][i % 4]);
  const { colors } = new GlyphPicker(ASCII_RAMP).pick(pixels, { cols: 1, rows: 1 });
  expect([...colors.slice(0, 3)]).toEqual([150, 60, 0]);
});
