import {
  ASCII_RAMP,
  computeCoverCrop,
  computeGridDimensions,
  computeLuminance,
  enhanceSunsetColor,
  luminanceToAsciiChar,
  renderPixelsToAsciiCanvas,
} from '../hero/asciiConverter';

describe('asciiConverter utilities', () => {
  describe('computeLuminance & luminanceToAsciiChar', () => {
    it('maps pure black to the lightest/empty character and pure white to the densest', () => {
      expect(computeLuminance(0, 0, 0)).toBe(0);
      expect(computeLuminance(255, 255, 255)).toBe(255);
      expect(luminanceToAsciiChar(0, 0, 0)).toBe(ASCII_RAMP[0]);
      expect(luminanceToAsciiChar(255, 255, 255)).toBe(
        ASCII_RAMP[ASCII_RAMP.length - 1]
      );
    });

    it('maps mid-tone sunset colors to middle ramp characters', () => {
      const char = luminanceToAsciiChar(180, 120, 60);
      const index = ASCII_RAMP.indexOf(char);
      expect(index).toBeGreaterThan(2);
      expect(index).toBeLessThan(ASCII_RAMP.length - 1);
    });

    it('returns a space when given an empty ramp', () => {
      expect(luminanceToAsciiChar(255, 255, 255, '')).toBe(' ');
    });
  });

  describe('enhanceSunsetColor', () => {
    it('lifts dark colors slightly while keeping channels in [0, 255]', () => {
      const [r, g, b] = enhanceSunsetColor(0, 0, 0);
      expect(r).toBeGreaterThan(0);
      expect(g).toBeGreaterThan(0);
      expect(b).toBeGreaterThan(0);

      const [wr, wg, wb] = enhanceSunsetColor(255, 255, 255);
      expect(wr).toBe(255);
      expect(wg).toBe(255);
      expect(wb).toBe(255);
    });

    it('boosts warm sunset saturation without clipping valid hues', () => {
      const [r, g, b] = enhanceSunsetColor(200, 130, 50);
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(b);
      expect(r - b).toBeGreaterThan(150);
    });
  });

  describe('computeCoverCrop', () => {
    it('crops vertically around focalY when fitting portrait video into a landscape desktop hero', () => {
      const crop = computeCoverCrop(320, 568, 1440, 680, 0.48);
      expect(crop.sx).toBe(0);
      expect(crop.sw).toBe(320);
      expect(crop.sh).toBeCloseTo(320 / (1440 / 680), 2);
      expect(crop.sy).toBeGreaterThan(100);
      expect(crop.sy + crop.sh).toBeLessThan(568);
    });

    it('crops horizontally when target is narrower than the video aspect ratio', () => {
      const crop = computeCoverCrop(320, 568, 200, 800, 0.48);
      expect(crop.sy).toBe(0);
      expect(crop.sh).toBe(568);
      expect(crop.sw).toBeCloseTo(568 * (200 / 800), 2);
      expect(crop.sx).toBeCloseTo((320 - crop.sw) / 2, 2);
    });

    it('handles zero or negative dimensions safely', () => {
      expect(computeCoverCrop(0, 0, 100, 100)).toEqual({
        sx: 0,
        sy: 0,
        sw: 0,
        sh: 0,
      });
    });
  });

  describe('computeGridDimensions', () => {
    it('targets high-resolution ~220-260 columns on desktop viewports', () => {
      const grid = computeGridDimensions(1366, 680);
      expect(grid.cols).toBeGreaterThanOrEqual(220);
      expect(grid.cols).toBeLessThanOrEqual(260);
      expect(grid.rows).toBeGreaterThan(55);
      expect(grid.fontSize).toBeGreaterThanOrEqual(6);
    });

    it('scales down cleanly to readable high density on mobile viewports', () => {
      const grid = computeGridDimensions(375, 560);
      expect(grid.cols).toBeGreaterThanOrEqual(80);
      expect(grid.cols).toBeLessThanOrEqual(110);
      expect(grid.rows).toBeGreaterThan(55);
    });
  });

  describe('renderPixelsToAsciiCanvas', () => {
    it('clears the canvas and draws non-space ASCII glyphs with RGB colors', () => {
      const fillRect = jest.fn();
      const fillText = jest.fn();
      const mockCtx = {
        fillStyle: '',
        font: '',
        textBaseline: '',
        textAlign: '',
        fillRect,
        fillText,
      } as unknown as CanvasRenderingContext2D;

      // 2x1 grid: first pixel pure black (space -> skipped), second pixel bright amber (drawn)
      const pixels = new Uint8ClampedArray([
        0, 0, 0, 255,
        255, 190, 60, 255,
      ]);

      renderPixelsToAsciiCanvas(
        mockCtx,
        pixels,
        { cols: 2, rows: 1, cellWidth: 10, cellHeight: 16, fontSize: 16 },
        20,
        16
      );

      expect(fillRect).toHaveBeenCalledWith(0, 0, 20, 16);
      expect(fillText).toHaveBeenCalledTimes(1);
      expect(fillText).toHaveBeenCalledWith(expect.any(String), 10, 0);
      expect(mockCtx.fillStyle).toMatch(/^rgb\(\d+,\d+,\d+\)$/);
    });
  });
});
