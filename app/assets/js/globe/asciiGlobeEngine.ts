import { TalkPin } from './talksData';
import { MASK_HEIGHT, MASK_WIDTH, getWorldLandMask } from './worldLandMask';

export interface GlobeCamera {
  rotY: number;
  rotX: number;
}

export interface ProjectedPin {
  talk: TalkPin;
  screenX: number;
  screenY: number;
  depthZ: number;
  visible: boolean;
}

export interface GlobeRenderOptions {
  selectedId: string | null;
  hoveredId: string | null;
  pulsePhase: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const LAND_RAMP = '.:-=+*oO0#%@';
const OCEAN_RAMP = ' .,:';
const FONT_FAMILY =
  '"SFMono-Regular", Consolas, "Liberation Mono", Menlo, Courier, monospace';

const LIGHT_X = -0.52;
const LIGHT_Y = 0.44;
const LIGHT_Z = 0.73;

export function latLngToCameraRotation(latDeg: number, lngDeg: number): GlobeCamera {
  const rotY = -lngDeg * DEG_TO_RAD;
  const clampedLat = Math.max(-55, Math.min(55, latDeg));
  const rotX = clampedLat * DEG_TO_RAD * 0.72;
  return { rotY, rotX };
}

export function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) {
    diff += Math.PI * 2;
  }
  return diff;
}

export function projectPinToScreen(
  talk: TalkPin,
  camera: GlobeCamera,
  width: number,
  height: number
): ProjectedPin {
  const lat = talk.lat * DEG_TO_RAD;
  const lon = talk.lng * DEG_TO_RAD;

  const cosLat = Math.cos(lat);
  const wx = cosLat * Math.sin(lon);
  const wy = Math.sin(lat);
  const wz = cosLat * Math.cos(lon);

  const cosY = Math.cos(camera.rotY);
  const sinY = Math.sin(camera.rotY);
  const x1 = wx * cosY + wz * sinY;
  const z1 = -wx * sinY + wz * cosY;

  const cosX = Math.cos(camera.rotX);
  const sinX = Math.sin(camera.rotX);
  const y2 = wy * cosX - z1 * sinX;
  const z2 = wy * sinX + z1 * cosX;

  const radius = Math.min(width, height) * 0.43;
  const cx = width * 0.5;
  const cy = height * 0.5;

  return {
    talk,
    screenX: cx + x1 * radius,
    screenY: cy - y2 * radius,
    depthZ: z2,
    visible: z2 > 0.08,
  };
}

export function projectAllPins(
  talks: readonly TalkPin[],
  camera: GlobeCamera,
  width: number,
  height: number
): ProjectedPin[] {
  return talks.map((talk) => projectPinToScreen(talk, camera, width, height));
}

export function renderAsciiGlobe(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: GlobeCamera,
  talks: readonly TalkPin[],
  options: GlobeRenderOptions
): ProjectedPin[] {
  ctx.fillStyle = '#070708';
  ctx.fillRect(0, 0, width, height);

  const minDim = Math.min(width, height);
  if (minDim < 20) {
    return [];
  }

  const radius = minDim * 0.43;
  const cx = width * 0.5;
  const cy = height * 0.5;

  const cellWidth = Math.max(5.2, Math.min(7.2, minDim / 68));
  const cellHeight = cellWidth / 0.6;
  const fontSize = Math.max(8, Math.round(cellHeight * 1.04));

  const cols = Math.floor(width / cellWidth);
  const rows = Math.floor(height / cellHeight);
  const offsetX = (width - cols * cellWidth) * 0.5;
  const offsetY = (height - rows * cellHeight) * 0.5;

  const cosY = Math.cos(camera.rotY);
  const sinY = Math.sin(camera.rotY);
  const cosX = Math.cos(camera.rotX);
  const sinX = Math.sin(camera.rotX);
  const landMask = getWorldLandMask();

  ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  let lastColor = '';

  for (let row = 0; row < rows; row++) {
    const sy = offsetY + row * cellHeight;
    const ny = (cy - (sy + cellHeight * 0.5)) / radius;
    const ny2 = ny * ny;
    if (ny2 > 1.09) {
      continue;
    }

    for (let col = 0; col < cols; col++) {
      const sx = offsetX + col * cellWidth;
      const nx = (sx + cellWidth * 0.5 - cx) / radius;
      const r2 = nx * nx + ny2;

      if (r2 > 1.0) {
        if (r2 <= 1.07) {
          const haloColor = 'rgba(255,190,110,0.22)';
          if (haloColor !== lastColor) {
            ctx.fillStyle = haloColor;
            lastColor = haloColor;
          }
          ctx.fillText('.', sx, sy);
        }
        continue;
      }

      const nz = Math.sqrt(1 - r2);

      // Inverse pitch (rotX) then inverse yaw (rotY) to map view point -> Earth coords
      const y1 = ny * cosX + nz * sinX;
      const z1 = -ny * sinX + nz * cosX;
      const wx = nx * cosY - z1 * sinY;
      const wz = nx * sinY + z1 * cosY;

      const latDeg = Math.asin(Math.max(-1, Math.min(1, y1))) * RAD_TO_DEG;
      const lonDeg = Math.atan2(wx, wz) * RAD_TO_DEG;

      const maskCol = Math.min(
        MASK_WIDTH - 1,
        Math.floor(((lonDeg + 180) / 360) * MASK_WIDTH)
      );
      const maskRow = Math.min(
        MASK_HEIGHT - 1,
        Math.max(0, Math.floor(((90 - latDeg) / 180) * MASK_HEIGHT))
      );
      const isLand = landMask[maskRow * MASK_WIDTH + maskCol] === 1;

      const diffuse = Math.max(0, nx * LIGHT_X + ny * LIGHT_Y + nz * LIGHT_Z);
      const rim = Math.pow(1 - nz, 2.2);

      let char: string;
      let color: string;

      if (isLand) {
        const shade = Math.min(1, 0.16 + diffuse * 0.84 + rim * 0.2);
        const rampIdx = Math.min(
          LAND_RAMP.length - 1,
          Math.floor(shade * LAND_RAMP.length)
        );
        char = LAND_RAMP[rampIdx];
        const r = Math.min(255, Math.round(135 + shade * 120)) & 0xf8;
        const g = Math.min(255, Math.round(92 + shade * 122)) & 0xf8;
        const b = Math.min(255, Math.round(44 + shade * 82)) & 0xf8;
        color = `rgb(${r},${g},${b})`;
      } else {
        const onLatGrid = Math.abs(((latDeg + 90) % 30) - 15) > 13.7;
        const onLonGrid = Math.abs(((lonDeg + 180) % 30) - 15) > 13.7;
        const shade = Math.min(1, 0.12 + diffuse * 0.55 + rim * 0.45);
        if (onLatGrid || onLonGrid) {
          char = ':';
          const v = Math.min(255, Math.round(62 + shade * 78)) & 0xf8;
          color = `rgb(${(v * 0.7) & 0xf8},${(v * 0.85) & 0xf8},${v})`;
        } else {
          const oceanIdx = Math.min(
            OCEAN_RAMP.length - 1,
            Math.floor(shade * OCEAN_RAMP.length)
          );
          char = OCEAN_RAMP[oceanIdx];
          if (char === ' ') {
            continue;
          }
          const r = Math.round(28 + shade * 42) & 0xf8;
          const g = Math.round(44 + shade * 58) & 0xf8;
          const b = Math.round(64 + shade * 86) & 0xf8;
          color = `rgb(${r},${g},${b})`;
        }
      }

      if (color !== lastColor) {
        ctx.fillStyle = color;
        lastColor = color;
      }
      ctx.fillText(char, sx, sy);
    }
  }

  const projected = projectAllPins(talks, camera, width, height);
  const sortedPins = [...projected].sort((a, b) => a.depthZ - b.depthZ);

  for (const pin of sortedPins) {
    if (!pin.visible) {
      continue;
    }

    const isSelected = pin.talk.id === options.selectedId;
    const isHovered = pin.talk.id === options.hoveredId;
    const pulse = 0.5 + 0.5 * Math.sin(options.pulsePhase);

    if (typeof ctx.beginPath === 'function' && typeof ctx.arc === 'function') {
      if (isSelected || isHovered) {
        const ringRadius = isSelected ? 9 + pulse * 5 : 9;
        ctx.beginPath();
        ctx.arc(pin.screenX, pin.screenY, ringRadius, 0, Math.PI * 2);
        ctx.strokeStyle = isSelected
          ? `rgba(255, 224, 130, ${0.85 - pulse * 0.45})`
          : 'rgba(255, 255, 255, 0.7)';
        ctx.lineWidth = isSelected ? 2 : 1.5;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(pin.screenX, pin.screenY, isSelected ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? '#ffe082' : isHovered ? '#ffffff' : '#ff9e43';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pin.screenX, pin.screenY, isSelected ? 2 : 1.5, 0, Math.PI * 2);
      ctx.fillStyle = '#070708';
      ctx.fill();
    }

    if (isSelected || isHovered) {
      const label = `${pin.talk.city}`;
      ctx.font = `600 11px ${FONT_FAMILY}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const textWidth =
        typeof ctx.measureText === 'function'
          ? ctx.measureText(label).width
          : label.length * 7;
      const pillPadX = 6;
      const pillH = 20;
      const pillW = textWidth + pillPadX * 2;
      const preferLeft = pin.screenX + 12 + pillW > width - 8;
      const pillX = preferLeft ? pin.screenX - 12 - pillW : pin.screenX + 12;
      const pillY = Math.max(6, Math.min(height - pillH - 6, pin.screenY - pillH * 0.5));

      ctx.fillStyle = 'rgba(7, 7, 8, 0.88)';
      ctx.fillRect(pillX, pillY, pillW, pillH);
      if (typeof ctx.strokeRect === 'function') {
        ctx.strokeStyle = isSelected ? '#ffe082' : 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(pillX, pillY, pillW, pillH);
      }
      ctx.fillStyle = isSelected ? '#ffe082' : '#ffffff';
      ctx.fillText(label, pillX + pillPadX, pillY + pillH * 0.5 + 0.5);
    }
  }

  return projected;
}
