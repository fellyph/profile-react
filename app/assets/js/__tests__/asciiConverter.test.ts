import {
  computeCameraCrop,
  computeCoverCrop,
  computeGridDimensions,
  renderAsciiCanvas,
} from '../hero/asciiConverter';
import {
  advanceCamera,
  cameraView,
  createCamera,
  dragCamera,
  ORBIT_SECONDS,
  projectScene,
  steerCamera,
} from '../hero/heroCamera';

describe('asciiConverter utilities', () => {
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

  describe('hero camera', () => {
    it.each([[320, 568], [384, 216]])(
      'pans vertically inside a %i by %i source without changing the aspect ratio',
      (width, height) => {
        const crop = computeCoverCrop(width, height, 920, 540, 0.48);
        const up = computeCameraCrop(crop, height, -1);
        const center = computeCameraCrop(crop, height, 0);
        const down = computeCameraCrop(crop, height, 1);
        expect(up.sy).toBeLessThan(center.sy);
        expect(down.sy).toBeGreaterThan(center.sy);
        for (const view of [up, center, down]) {
          expect(view.sy).toBeGreaterThanOrEqual(0);
          expect(view.sy + view.sh).toBeLessThanOrEqual(height);
          expect(view.sw / view.sh).toBeCloseTo(920 / 540);
          expect(view.sw).toBe(center.sw);
        }
        if (height === 568) expect(center).toEqual(crop);
      }
    );

    it('loops on all three axes and does not advance while playback is stopped', () => {
      const camera = createCamera();
      const start = advanceCamera(camera, 0);
      const rising = advanceCamera(camera, ORBIT_SECONDS / 8);
      expect(rising.x).toBeGreaterThan(0);
      expect(rising.y).toBeGreaterThan(0);
      expect(advanceCamera(camera, 0)).toEqual(rising);
      const closest = advanceCamera(camera, ORBIT_SECONDS * 3 / 8);
      expect(closest.z).toBeGreaterThan(rising.z);
      const falling = advanceCamera(camera, ORBIT_SECONDS * 3 / 8);
      expect(falling.x).toBeLessThan(0);
      expect(falling.y).toBeLessThan(0);
      expect(advanceCamera(camera, ORBIT_SECONDS / 8)).toEqual(start);
    });

    it('eases the pointer in and rejoins the current orbit after release', () => {
      const camera = createCamera();
      steerCamera(camera, -1, 1);
      const first = advanceCamera(camera, 0.05);
      const held = advanceCamera(camera, 0.95);
      expect(first.x).toBeGreaterThan(held.x);
      expect(first.y).toBeLessThan(held.y);
      expect(held.x).toBeCloseTo(-1, 2);
      expect(held.y).toBeCloseTo(1, 2);
      camera.pointer = null;
      const release = advanceCamera(camera, 0.05);
      expect(release.x).toBeLessThan(0);
      const resumed = advanceCamera(camera, 3.95);
      const uninterrupted = advanceCamera(createCamera(), 5);
      expect(resumed.x).toBeCloseTo(uninterrupted.x, 3);
      expect(resumed.y).toBeCloseTo(uninterrupted.y, 3);
      expect(resumed.z).toBe(uninterrupted.z);
    });

    it('resumes drifting even if the pointer stays parked over the image', () => {
      const camera = createCamera();
      steerCamera(camera, 1, 1);
      let view = advanceCamera(camera, 0);
      for (let frame = 0; frame < 100; frame++) view = advanceCamera(camera, 0.05);
      const idle = advanceCamera(createCamera(), 5);
      expect(view.x).toBeCloseTo(idle.x, 3);
      expect(view.y).toBeCloseTo(idle.y, 3);
    });

    it('picks the scene up without a jump and holds it while a finger is down', () => {
      const camera = createCamera();
      const start = advanceCamera(camera, 2);
      dragCamera(camera, start, true);
      const grabbed = advanceCamera(camera, 0.05);
      expect(grabbed.x).toBeCloseTo(start.x, 1);
      expect(grabbed.y).toBeCloseTo(start.y, 1);
      expect(grabbed.pan).toBe(0);
      dragCamera(camera, { x: 1, y: 0, pan: 1 }, true);
      for (let frame = 0; frame < 100; frame++) advanceCamera(camera, 0.05);
      expect(cameraView(camera)).toMatchObject({
        x: expect.closeTo(1, 3), y: expect.closeTo(0, 3), pan: expect.closeTo(1, 3),
      });
      dragCamera(camera, cameraView(camera), false);
      for (let frame = 0; frame < 100; frame++) advanceCamera(camera, 0.05);
      expect(cameraView(camera).pan).toBeCloseTo(0, 3);
    });

    it('pans to either edge of the clip without leaving it or changing its proportions', () => {
      const crop = computeCoverCrop(320, 568, 390, 257, 0.48);
      const left = computeCameraCrop(crop, 568, 0, -1);
      const right = computeCameraCrop(crop, 568, 0, 1);
      expect(left.sx).toBe(0);
      expect(right.sx + right.sw).toBeCloseTo(320);
      expect(right.sx).toBeGreaterThan(60);
      for (const view of [left, right]) {
        expect(view.sw / view.sh).toBeCloseTo(390 / 257);
        expect(view.sy + view.sh / 2).toBeCloseTo(crop.sy + crop.sh / 2);
      }
      expect(computeCameraCrop(crop, 568, 0, 0)).toEqual(crop);
    });

    it.each([-1, 1])('moves the foreground more than the sky with continuous coverage at x=%i', (x) => {
      const grid = computeGridDimensions(550, 275, { minCols: 101, maxCols: 101 });
      const pixels = new Uint8ClampedArray(grid.cols * grid.rows * 4);
      const output = new Uint8ClampedArray(pixels.length);
      for (let i = 0; i < pixels.length; i += 4) {
        pixels[i] = ((i / 4) % grid.cols) * 2;
        pixels[i + 1] = Math.floor(i / 4 / grid.cols) * 6;
        pixels[i + 2] = 192;
        pixels[i + 3] = 255;
      }
      projectScene(
        pixels, output, grid, { sx: 0, sy: 0, sw: 200, sh: 100 }, 100,
        { horizonY: 0.46, shorelineY: 0.68 }, { x, y: 0, z: 0 }
      );
      const red = (row: number, col: number) => output[(row * grid.cols + col) * 4];
      const sky = (red(0, 50) - 100) * x;
      const water = (red(grid.rows - 1, 50) - 100) * x;
      expect(sky).toBeGreaterThan(0);
      expect(water).toBeGreaterThan(sky);
      expect(output.every((value, i) => i % 4 !== 2 || value === 192)).toBe(true);
      expect(output[1]).not.toBe(output[100 * 4 + 1]);
    });
  });

  describe('renderAsciiCanvas', () => {
    const cells = (...pixels: number[][]) => ({
      chars: [' ', '#'],
      glyphs: Uint8Array.from(pixels, ([r, g, b]) => (r + g + b ? 1 : 0)),
      colors: Uint8ClampedArray.from(pixels.flatMap((pixel) => [...pixel, 255])),
    });

    it('skips blank cells and keeps the original warm sunset color', () => {
      const fillRect = jest.fn();
      const fillText = jest.fn();
      const mockCtx = {
        fillStyle: '',
        font: '',
        textBaseline: '',
        textAlign: '',
        fillRect,
        fillText,
        measureText: () => ({ width: 10 }),
        save: jest.fn(),
        scale: jest.fn(),
        restore: jest.fn(),
      } as unknown as CanvasRenderingContext2D;

      const pixels = cells(
        [0, 0, 0],
        [255, 190, 60]
      );

      renderAsciiCanvas(
        mockCtx,
        pixels,
        { cols: 2, rows: 1, cellWidth: 10, cellHeight: 16, fontSize: 16 },
        20,
        16
      );

      expect(fillRect).toHaveBeenCalledWith(0, 0, 20, 16);
      expect(fillText).toHaveBeenCalledTimes(1);
      expect(fillText).toHaveBeenCalledWith('#', 10, 0);
      expect(mockCtx.fillStyle).toBe('rgb(248,200,32)');
    });

    it('batches consecutive same-color pixels into one fillText call and splits on spaces or color changes', () => {
      const drawnRuns: Array<{ text: string; x: number; y: number; fillStyle: string }> = [];
      const mockCtx = {
        fillStyle: '',
        font: '',
        textBaseline: '',
        textAlign: '',
        fillRect: jest.fn(),
        fillText: jest.fn((text: string, x: number, y: number) => {
          drawnRuns.push({ text, x, y, fillStyle: String(mockCtx.fillStyle) });
        }),
        measureText: () => ({ width: 10 }),
        save: jest.fn(),
        scale: jest.fn(),
        restore: jest.fn(),
      } as unknown as CanvasRenderingContext2D;

      const pixels = cells(
        [255, 190, 60],
        [255, 191, 61],
        [0, 0, 0],
        [255, 190, 60],
        [40, 220, 255],
        [40, 220, 255]
      );

      renderAsciiCanvas(
        mockCtx,
        pixels,
        { cols: 6, rows: 1, cellWidth: 10, cellHeight: 16, fontSize: 16 },
        60,
        16
      );

      expect(drawnRuns).toHaveLength(3);
      expect(drawnRuns[0].text).toHaveLength(2);
      expect(drawnRuns[0].x).toBe(0);
      expect(drawnRuns[0].y).toBe(0);
      expect(drawnRuns[1].text).toHaveLength(1);
      expect(drawnRuns[1].x).toBe(30);
      expect(drawnRuns[1].fillStyle).toBe(drawnRuns[0].fillStyle);
      expect(drawnRuns[2].text).toHaveLength(2);
      expect(drawnRuns[2].x).toBe(40);
      expect(drawnRuns[0].fillStyle).toBe('rgb(248,200,32)');
      expect(drawnRuns[2].fillStyle).toBe('rgb(8,248,248)');

      for (const run of drawnRuns) {
        expect(run.text).not.toContain(' ');
      }
    });

    it('aligns batched runs with horizontal scaling', () => {
      const save = jest.fn();
      const scale = jest.fn();
      const restore = jest.fn();
      const measureText = jest.fn(() => ({ width: 8 }));
      const fillText = jest.fn();
      const mockCtx = {
        fillStyle: '',
        font: '',
        textBaseline: '',
        textAlign: '',
        fillRect: jest.fn(),
        fillText,
        measureText,
        save,
        scale,
        restore,
      } as unknown as CanvasRenderingContext2D;

      const pixels = cells(
        [255, 190, 60],
        [255, 190, 60],
        [0, 0, 0],
        [40, 220, 255]
      );

      renderAsciiCanvas(
        mockCtx,
        pixels,
        { cols: 4, rows: 1, cellWidth: 10, cellHeight: 18, fontSize: 19 },
        40,
        18
      );

      expect(measureText).toHaveBeenCalledWith('M');
      expect(save).toHaveBeenCalledTimes(1);
      expect(scale).toHaveBeenCalledWith(10 / 8, 1);
      expect(restore).toHaveBeenCalledTimes(1);
      expect(fillText).toHaveBeenCalledTimes(2);
      expect(fillText).toHaveBeenNthCalledWith(1, expect.stringMatching(/^\S{2}$/), 0, 0);
      expect(fillText).toHaveBeenNthCalledWith(2, expect.stringMatching(/^\S$/), 24, 0);
    });
  });
});
