import {
  latLngToCameraRotation,
  projectPinToScreen,
  renderAsciiGlobe,
  shortestAngleDelta,
} from '../globe/asciiGlobeEngine';
import { RECENT_TALKS } from '../globe/talksData';
import { isLandAt } from '../globe/worldLandMask';

describe('worldLandMask', () => {
  it('identifies all recent talk cities as land and mid-oceans as water', () => {
    const results = RECENT_TALKS.map((talk) => ({
      city: talk.city,
      land: isLandAt(talk.lat, talk.lng),
    }));
    expect(results).toEqual(
      RECENT_TALKS.map((talk) => ({ city: talk.city, land: true }))
    );
    expect(isLandAt(0, -150)).toBe(false);
    expect(isLandAt(-20, -20)).toBe(false);
  });
});

describe('asciiGlobeEngine', () => {
  it('centers a talk pin near the middle of the canvas when rotated to its lat/lng', () => {
    const mumbai = RECENT_TALKS[0];
    const camera = latLngToCameraRotation(mumbai.lat, mumbai.lng);
    const projected = projectPinToScreen(mumbai, camera, 400, 400);

    expect(projected.visible).toBe(true);
    expect(projected.depthZ).toBeGreaterThan(0.9);
    expect(projected.screenX).toBeCloseTo(200, 0);
    expect(projected.screenY).toBeGreaterThan(150);
    expect(projected.screenY).toBeLessThan(250);
  });

  it('marks pins on the far hemisphere as not visible', () => {
    const mumbai = RECENT_TALKS[0];
    const oppositeCamera = latLngToCameraRotation(-mumbai.lat, mumbai.lng + 180);
    const projected = projectPinToScreen(mumbai, oppositeCamera, 400, 400);

    expect(projected.visible).toBe(false);
    expect(projected.depthZ).toBeLessThan(0);
  });

  it('computes shortest wrapped angular delta', () => {
    expect(shortestAngleDelta(0, Math.PI * 1.9)).toBeCloseTo(-Math.PI * 0.1, 4);
    expect(shortestAngleDelta(Math.PI * 1.9, 0)).toBeCloseTo(Math.PI * 0.1, 4);
  });

  it('renders ASCII globe glyphs and visible pins onto a 2D context', () => {
    const fillRect = jest.fn();
    const fillText = jest.fn();
    const arc = jest.fn();
    const beginPath = jest.fn();
    const fill = jest.fn();
    const stroke = jest.fn();
    const strokeRect = jest.fn();

    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textBaseline: '',
      textAlign: '',
      fillRect,
      fillText,
      arc,
      beginPath,
      fill,
      stroke,
      strokeRect,
      measureText: () => ({ width: 42 }),
    } as unknown as CanvasRenderingContext2D;

    const camera = latLngToCameraRotation(41.3874, 2.1686);
    const pins = renderAsciiGlobe(mockCtx, 320, 320, camera, RECENT_TALKS, {
      selectedId: 'wasm-io-2026',
      hoveredId: null,
      pulsePhase: 0.5,
    });

    expect(fillRect).toHaveBeenCalledWith(0, 0, 320, 320);
    expect(fillText.mock.calls.length).toBeGreaterThan(200);
    expect(arc).toHaveBeenCalled();
    expect(pins.filter((p) => p.visible).length).toBeGreaterThan(0);
  });
});
