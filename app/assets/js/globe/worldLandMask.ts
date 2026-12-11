export const MASK_WIDTH = 360;
export const MASK_HEIGHT = 180;

type LonLat = readonly [number, number];

const LAND_POLYGONS: readonly (readonly LonLat[])[] = [
  // North America + Central America
  [
    [-168, 66], [-162, 70], [-140, 70], [-125, 70], [-110, 68], [-94, 64],
    [-82, 62], [-78, 52], [-64, 58], [-55, 52], [-60, 45], [-67, 45],
    [-70, 42], [-75, 35], [-81, 30], [-81, 25], [-83, 28], [-88, 30],
    [-97, 26], [-96, 19], [-88, 21], [-83, 15], [-78, 8], [-82, 8],
    [-86, 11], [-92, 15], [-105, 20], [-110, 24], [-115, 31], [-122, 37],
    [-124, 48], [-134, 57], [-148, 60], [-160, 56], [-166, 61],
  ],
  // Greenland
  [
    [-54, 60], [-42, 60], [-32, 68], [-18, 76], [-26, 82], [-50, 82],
    [-64, 77], [-56, 68],
  ],
  // Cuba / Caribbean
  [
    [-85, 22], [-75, 20], [-74, 21], [-84, 23],
  ],
  // South America
  [
    [-78, 9], [-72, 11], [-62, 10], [-51, 2], [-35, -6], [-38, -14],
    [-41, -22], [-48, -26], [-54, -34], [-63, -41], [-67, -50], [-69, -55],
    [-74, -52], [-73, -40], [-71, -30], [-71, -18], [-81, -5], [-79, 2],
  ],
  // UK & Ireland
  [
    [-10, 52], [-6, 51], [1, 51], [1, 55], [-3, 58], [-8, 56],
  ],
  // Iceland
  [
    [-24, 64], [-14, 64], [-14, 66], [-24, 66],
  ],
  // Europe + Scandinavia
  [
    [-9.5, 37], [-9.5, 43], [-2, 43.5], [-4, 48], [2, 51], [8, 54],
    [10, 58], [5, 61], [12, 66], [22, 70], [31, 70], [36, 65],
    [40, 62], [42, 50], [38, 45], [29, 41], [25, 38], [23, 36.5],
    [20.5, 38.5], [20, 40], [14, 45], [16, 40], [12, 42], [8, 44], [3.5, 42], [2.5, 41],
    [0, 39], [-2, 36.5], [-6, 36],
  ],
  // Africa
  [
    [-17, 15], [-13, 28], [-6, 35], [10, 37], [15, 32], [25, 32],
    [33, 31], [38, 22], [43, 12], [51, 11], [42, 0], [40, -11],
    [35, -24], [28, -33], [19, -35], [15, -26], [12, -16], [12, -6],
    [9, 4], [2, 6], [-8, 5], [-16, 11],
  ],
  // Madagascar
  [
    [44, -25], [47, -25], [50, -14], [47, -13], [44, -19],
  ],
  // Asia + Middle East + India + Southeast Asia
  [
    [27, 41], [40, 42], [42, 55], [58, 68], [72, 72], [104, 75],
    [136, 72], [170, 66], [162, 58], [142, 54], [136, 44], [128, 35],
    [122, 39], [120, 32], [121, 24], [110, 20], [106, 10], [100, 14],
    [102, 2], [98, 8], [94, 17], [88, 22], [80, 14], [77, 8],
    [74, 14], [72, 19], [69, 22], [66, 25], [56, 26], [59, 22], [52, 16], [44, 13],
    [35, 29], [35, 36],
  ],
  // Japan
  [
    [130, 32], [136, 34], [141, 38], [145, 44], [141, 45], [138, 39], [131, 34],
  ],
  // Indonesia / Borneo / Sumatra
  [
    [96, 5], [106, -6], [116, -8], [118, 2], [114, 5], [104, 0],
  ],
  // Australia
  [
    [114, -22], [122, -17], [131, -12], [142, -11], [150, -21], [153, -29],
    [149, -37], [140, -38], [132, -32], [115, -34], [113, -27],
  ],
  // New Zealand
  [
    [167, -46], [171, -44], [178, -37], [174, -36], [168, -42],
  ],
  // Antarctica
  [
    [-180, -72], [-120, -73], [-60, -64], [-40, -72], [20, -70], [80, -68],
    [140, -67], [180, -72], [180, -90], [-180, -90],
  ],
];

function fillLandRow(row: Uint8Array, lat: number, ring: readonly LonLat[]) {
  const crossings: number[] = [];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat) {
      const lon = ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
      const col = Math.floor(((lon + 180) / 360) * MASK_WIDTH);
      const cellCenter = ((col + 0.5) / MASK_WIDTH) * 360 - 180;
      crossings.push(cellCenter < lon ? col + 1 : col);
    }
  }
  crossings.sort((a, b) => a - b);
  for (let i = 0; i < crossings.length; i += 2) {
    row.fill(1, crossings[i], crossings[i + 1]);
  }
}

let cachedLandMask: Uint8Array | null = null;

export function getWorldLandMask(): Uint8Array {
  if (cachedLandMask) {
    return cachedLandMask;
  }

  const mask = new Uint8Array(MASK_WIDTH * MASK_HEIGHT);
  for (let row = 0; row < MASK_HEIGHT; row++) {
    const lat = 90 - ((row + 0.5) / MASK_HEIGHT) * 180;
    const cells = mask.subarray(row * MASK_WIDTH, (row + 1) * MASK_WIDTH);
    for (const ring of LAND_POLYGONS) {
      fillLandRow(cells, lat, ring);
    }
  }

  cachedLandMask = mask;
  return mask;
}

export function isLandAt(latDeg: number, lonDeg: number): boolean {
  const mask = getWorldLandMask();
  const normalizedLon = ((((lonDeg + 180) % 360) + 360) % 360);
  const col = Math.min(MASK_WIDTH - 1, Math.floor((normalizedLon / 360) * MASK_WIDTH));
  const row = Math.min(
    MASK_HEIGHT - 1,
    Math.max(0, Math.floor(((90 - latDeg) / 180) * MASK_HEIGHT))
  );
  return mask[row * MASK_WIDTH + col] === 1;
}
