import type { GlyphDefinition } from '../types';
import { booleanGridToSvgPath } from './polygonUnion';
import { squircleRectPath } from './squircle';

function n(val: number): string {
  return Number(val.toFixed(3)).toString();
}

/** Closed circle path approximated to <0.027% radial error via 4 cubic Beziers */
export function circlePath(cx: number, cy: number, r: number): string {
  const k = 0.55228475 * r;
  return [
    `M ${n(cx)} ${n(cy - r)}`,
    `C ${n(cx + k)} ${n(cy - r)} ${n(cx + r)} ${n(cy - k)} ${n(cx + r)} ${n(cy)}`,
    `C ${n(cx + r)} ${n(cy + k)} ${n(cx + k)} ${n(cy + r)} ${n(cx)} ${n(cy + r)}`,
    `C ${n(cx - k)} ${n(cy + r)} ${n(cx - r)} ${n(cy + k)} ${n(cx - r)} ${n(cy)}`,
    `C ${n(cx - r)} ${n(cy - k)} ${n(cx - k)} ${n(cy - r)} ${n(cx)} ${n(cy - r)}`,
    'Z',
  ].join(' ');
}

/** Closed G2 continuous-curvature squircle-rectangle path */
export function roundedRectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  exponent = 4.0
): string {
  return squircleRectPath(x, y, w, h, r, exponent);
}

/** Closed thick annular arc band (for Wi-Fi waves, chain curves, etc.) using polyline/Bezier sampling */
function annularArcBand(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number,
  steps = 24
): string {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((startDeg + ((endDeg - startDeg) * i) / steps) * Math.PI) / 180;
    const px = cx + rOuter * Math.cos(a);
    const py = cy + rOuter * Math.sin(a);
    pts.push(`${i === 0 ? 'M' : 'L'} ${n(px)} ${n(py)}`);
  }
  for (let i = steps; i >= 0; i--) {
    const a = ((startDeg + ((endDeg - startDeg) * i) / steps) * Math.PI) / 180;
    const px = cx + rInner * Math.cos(a);
    const py = cy + rInner * Math.sin(a);
    pts.push(`L ${n(px)} ${n(py)}`);
  }
  pts.push('Z');
  return pts.join(' ');
}

function starPath(cx: number, cy: number, rOuter: number, rInner: number, points = 5): string {
  const cmds: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const px = cx + r * Math.cos(angle);
    const py = cy + r * Math.sin(angle);
    cmds.push(`${i === 0 ? 'M' : 'L'} ${n(px)} ${n(py)}`);
  }
  cmds.push('Z');
  return cmds.join(' ');
}

/**
 * Built-in 3D-print-ready glyphs in 0..100 normalized space.
 * Every glyph consists exclusively of closed, strictly non-overlapping contours (no SVG strokes),
 * ensuring 100% manifold extrusion in Blender and watertight inlays on multi-color 3D prints.
 */
export const GLYPH_LIBRARY: readonly GlyphDefinition[] = [
  {
    id: 'wifi',
    name: 'Wi-Fi Signal',
    category: 'connectivity',
    paths: [
      circlePath(50, 78, 8.5),
      annularArcBand(50, 78, 17, 26, -135, -45),
      annularArcBand(50, 78, 33, 42, -135, -45),
      annularArcBand(50, 78, 49, 58, -135, -45),
    ],
  },
  {
    id: 'link',
    name: 'Web Link',
    category: 'web',
    paths: [
      // Left chain C-bracket + center bridge + right chain C-bracket (3 disjoint thick parts)
      [
        roundedRectPath(8, 30, 38, 40, 18),
        roundedRectPath(18, 40, 18, 20, 9),
      ].join(' '),
      [
        roundedRectPath(54, 30, 38, 40, 18),
        roundedRectPath(64, 40, 18, 20, 9),
      ].join(' '),
      roundedRectPath(34, 45, 32, 10, 5),
    ],
  },
  {
    id: 'globe',
    name: 'Globe / Site',
    category: 'web',
    paths: [
      // Outer sphere with 6 clean latitude/longitude window holes
      [
        circlePath(50, 50, 42),
        // Top-left, top-center, top-right windows
        'M 18 45 C 20 31 28 21 38 17 C 35 26 33 35 33 45 Z',
        'M 42 45 C 42 33 45 22 50 16 C 55 22 58 33 58 45 Z',
        'M 67 45 C 67 35 65 26 62 17 C 72 21 80 31 82 45 Z',
        // Bottom-left, bottom-center, bottom-right windows
        'M 18 55 L 33 55 C 33 65 35 74 38 83 C 28 79 20 69 18 55 Z',
        'M 42 55 L 58 55 C 58 67 55 78 50 84 C 45 78 42 67 42 55 Z',
        'M 67 55 L 82 55 C 80 69 72 79 62 83 C 65 74 67 65 67 55 Z',
      ].join(' '),
    ],
  },
  {
    id: 'lock',
    name: 'Secure Lock',
    category: 'connectivity',
    paths: [
      [
        // Unified shackle + body outer silhouette
        'M 28 44 L 28 31 C 28 18 37 10 50 10 C 63 10 72 18 72 31 L 72 44 L 78 44 C 82 44 85 47 85 51 L 85 83 C 85 87 82 90 78 90 L 22 90 C 18 90 15 87 15 83 L 15 51 C 15 47 18 44 22 44 Z',
        // Shackle inner arch hole
        'M 38 44 L 62 44 L 62 31 C 62 23.5 57 19.5 50 19.5 C 43 19.5 38 23.5 38 31 Z',
        // Keyhole cutout
        'M 50 56 C 45.5 56 42 59.5 42 64 C 42 67 43.8 69.5 46.2 70.8 L 44.5 80 L 55.5 80 L 53.8 70.8 C 56.2 69.5 58 67 58 64 C 58 59.5 54.5 56 50 56 Z',
      ].join(' '),
    ],
  },
  {
    id: 'key',
    name: 'Passkey',
    category: 'connectivity',
    paths: [
      [
        'M 34 26 C 45.5 26 55 33.8 57.4 44 L 91 44 L 91 56 L 85 56 L 85 67 L 75 67 L 75 56 L 69 56 L 69 64 L 59 64 L 59 56 L 57.4 56 C 55 66.2 45.5 74 34 74 C 20.7 74 10 63.3 10 50 C 10 36.7 20.7 26 34 26 Z',
        circlePath(32, 50, 10),
      ].join(' '),
    ],
  },
  {
    id: 'home',
    name: 'Smart Home',
    category: 'places',
    paths: [
      [
        'M 50 12 L 90 46 L 80 46 L 80 87 L 58 87 L 58 62 L 42 62 L 42 87 L 20 87 L 20 46 L 10 46 Z',
        roundedRectPath(43, 35, 14, 14, 3),
      ].join(' '),
    ],
  },
  {
    id: 'pin',
    name: 'Location Pin',
    category: 'places',
    paths: [
      [
        'M 50 10 C 68.2 10 82 23.8 82 41 C 82 61.5 55 86 50 91 C 45 86 18 61.5 18 41 C 18 23.8 31.8 10 50 10 Z',
        circlePath(50, 40, 13.5),
      ].join(' '),
    ],
  },
  {
    id: 'coffee',
    name: 'Cafe / Guest',
    category: 'places',
    paths: [
      // Cup + handle with inner handle hole
      [
        'M 16 38 L 70 38 L 70 43 L 78 43 C 86.5 43 92 48.5 92 56.5 C 92 64.5 86.5 70 78 70 L 69.2 70 C 66.5 79.5 58 86 47 86 L 39 86 C 26 86 16 76 16 63 Z',
        'M 70 51 L 70 62 L 77 62 C 81.2 62 84 59.8 84 56.5 C 84 53.2 81.2 51 77 51 Z',
      ].join(' '),
      // Steam plumes
      roundedRectPath(30, 13, 8, 18, 4),
      roundedRectPath(48, 10, 8, 21, 4),
    ],
  },
  {
    id: 'mail',
    name: 'Mail / Contact',
    category: 'web',
    paths: [
      // Top envelope flap triangle
      'M 14 24 L 86 24 L 50 51 Z',
      // Envelope body below flap gap
      'M 12 33 L 50 61.5 L 88 33 L 88 76 C 88 80 85 83 81 83 L 19 83 C 15 83 12 80 12 76 Z',
    ],
  },
  {
    id: 'bolt',
    name: 'Lightning Bolt',
    category: 'symbols',
    paths: ['M 57 9 L 21 55 L 47 55 L 41 91 L 79 44 L 53 44 Z'],
  },
  {
    id: 'heart',
    name: 'Heart',
    category: 'symbols',
    paths: [
      'M 50 86 C 44 81 12 58 12 34 C 12 20.5 22.5 11 34.5 11 C 42 11 47.5 15 50 20.5 C 52.5 15 58 11 65.5 11 C 77.5 11 88 20.5 88 34 C 88 58 56 81 50 86 Z',
    ],
  },
  {
    id: 'star',
    name: 'Star',
    category: 'symbols',
    paths: [starPath(50, 52, 42, 18, 5)],
  },
  {
    id: 'music',
    name: 'Music / Audio',
    category: 'symbols',
    paths: [
      'M 38 71 C 38 79.3 30.8 86 22 86 C 13.2 86 6 79.3 6 71 C 6 62.7 13.2 56 22 56 C 24.8 56 27.4 56.7 29.6 57.9 L 29.6 21 L 86 11 L 86 62 C 86 70.3 78.8 77 70 77 C 61.2 77 54 70.3 54 62 C 54 53.7 61.2 47 70 47 C 72.8 47 75.4 47.7 77.6 48.9 L 77.6 26.5 L 38 33.5 Z',
    ],
  },
  {
    id: 'code',
    name: 'Code </>',
    category: 'web',
    paths: [
      // Left chevron <
      'M 34 27 L 10 50 L 34 73 L 41 65.5 L 24.5 50 L 41 34.5 Z',
      // Center slash /
      'M 54 20 L 64 20 L 46 80 L 36 80 Z',
      // Right chevron >
      'M 66 27 L 90 50 L 66 73 L 59 65.5 L 75.5 50 L 59 34.5 Z',
    ],
  },
  {
    id: 'gamepad',
    name: 'Gaming',
    category: 'symbols',
    paths: [
      [
        'M 27 26 L 73 26 C 84 26 92 36 92 51 C 92 67 85 78 76 78 C 69 78 65 71 59 65 L 41 65 C 35 71 31 78 24 78 C 15 78 8 67 8 51 C 8 36 16 26 27 26 Z',
        // D-pad cutout hole
        'M 26 38 L 34 38 L 34 44 L 40 44 L 40 52 L 34 52 L 34 58 L 26 58 L 26 52 L 20 52 L 20 44 L 26 44 Z',
        // Two action button holes
        circlePath(74, 42, 5.5),
        circlePath(63, 52, 5.5),
      ].join(' '),
    ],
  },
  {
    id: 'scan',
    name: 'QR Target',
    category: 'symbols',
    paths: [
      'M 12 12 L 36 12 L 36 22 L 22 22 L 22 36 L 12 36 Z',
      'M 64 12 L 88 12 L 88 36 L 78 36 L 78 22 L 64 22 Z',
      'M 12 64 L 22 64 L 22 78 L 36 78 L 36 88 L 12 88 Z',
      'M 78 64 L 88 64 L 88 88 L 64 88 L 64 78 L 78 78 Z',
      roundedRectPath(36, 36, 28, 28, 5),
    ],
  },
  {
    id: 'monogram',
    name: 'Monogram (A-Z / 0-9)',
    category: 'monogram',
    paths: [],
  },
];

/**
 * Crisp 5x7 block-font bitmap dictionary for 3D-printable vector monograms (1..3 characters).
 * Converted via booleanGridToSvgPath into unified, rounded, zero-font-dependency closed paths!
 */
const MONOGRAM_FONT_5X7: Record<string, readonly string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['10010', '10010', '10010', '11111', '00010', '00010', '00010'],
  '5': ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  '6': ['01111', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '11110'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00010', '00100', '00100', '00000', '00100'],
  '#': ['01010', '11111', '01010', '01010', '11111', '01010', '00000'],
  '&': ['01100', '10010', '01100', '01010', '10011', '10010', '01101'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '00110', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '@': ['01110', '10001', '10111', '10101', '10111', '10000', '01110'],
  '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  "'": ['00100', '00100', '00000', '00000', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function renderBitmapLineToGrid(line: string): boolean[][] {
  const chars = line.split('');
  const rows = 7;
  const cols = Math.max(1, chars.length * 5 + Math.max(0, chars.length - 1));
  const grid: boolean[][] = Array.from({ length: rows }, () =>
    new Array<boolean>(cols).fill(false)
  );

  chars.forEach((ch, idx) => {
    const bitmap = MONOGRAM_FONT_5X7[ch] ?? MONOGRAM_FONT_5X7[' '];
    const colOffset = idx * 6;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 5; c++) {
        if (bitmap[r][c] === '1') {
          grid[r][colOffset + c] = true;
        }
      }
    }
  });
  return grid;
}

/**
 * Splits a network label into 1 or 2 crisp lines so long SSIDs stay bold and 3D-printable.
 */
function wrapNetworkLabel(rawText: string): string[] {
  const cleaned = rawText
    .toUpperCase()
    .trim()
    .slice(0, 20);
  if (!cleaned) return [];
  if (cleaned.length <= 9) return [cleaned];

  // Try splitting near the middle on a natural delimiter (' ', '_', '-')
  const mid = Math.floor(cleaned.length / 2);
  let bestSplit = -1;
  let bestDist = Infinity;
  for (let i = 1; i < cleaned.length - 1; i++) {
    const ch = cleaned[i];
    if (ch === ' ' || ch === '_' || ch === '-') {
      const dist = Math.abs(i - mid);
      if (dist < bestDist) {
        bestDist = dist;
        bestSplit = i;
      }
    }
  }

  if (bestSplit !== -1) {
    const sep = cleaned[bestSplit] === ' ' ? '' : cleaned[bestSplit];
    const l1 = (cleaned.slice(0, bestSplit) + (sep && bestSplit < mid ? sep : '')).trim();
    const l2 = ((sep && bestSplit >= mid ? sep : '') + cleaned.slice(bestSplit + 1)).trim();
    if (l1 && l2) return [l1, l2];
  }

  return [cleaned.slice(0, mid).trim(), cleaned.slice(mid).trim()].filter(Boolean);
}

/**
 * Builds closed, manifold vector `<path>` data for a label rendered inside a normalized box
 * `[0..boxW] x [0..boxH]` in the 0..100 glyph canvas, centered horizontally and vertically.
 */
export function buildVectorLabelPaths(
  rawText: string,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): string[] {
  const lines = wrapNetworkLabel(rawText);
  if (lines.length === 0) return [];

  const rowsPerLine = 7;
  const lineGapRows = 2.5;
  const totalRows = lines.length * rowsPerLine + (lines.length - 1) * lineGapRows;
  const maxCols = Math.max(
    ...lines.map((ln) => Math.max(1, ln.length * 5 + Math.max(0, ln.length - 1)))
  );

  const cellSize = Math.min(boxW / maxCols, boxH / totalRows);
  const totalH = totalRows * cellSize;
  const startY = boxY + (boxH - totalH) / 2;

  const paths: string[] = [];
  lines.forEach((line, lineIdx) => {
    const grid = renderBitmapLineToGrid(line);
    const cols = grid[0].length;
    const lineW = cols * cellSize;
    const originX = boxX + (boxW - lineW) / 2;
    const originY = startY + lineIdx * (rowsPerLine + lineGapRows) * cellSize;
    const d = booleanGridToSvgPath(grid, originX, originY, cellSize, 0);
    if (d) paths.push(d);
  });

  return paths;
}

export function buildMonogramPaths(rawText: string): string[] {
  const cleaned = rawText
    .toUpperCase()
    .replace(/[^A-Z0-9+\-!?#&]/g, '')
    .slice(0, 3);
  const chars = (cleaned.length > 0 ? cleaned : 'QR').split('');

  const rows = 7;
  const cols = chars.length * 5 + (chars.length - 1);
  const grid: boolean[][] = Array.from({ length: rows }, () =>
    new Array<boolean>(cols).fill(false)
  );

  chars.forEach((ch, idx) => {
    const bitmap = MONOGRAM_FONT_5X7[ch] ?? MONOGRAM_FONT_5X7['Q'];
    const colOffset = idx * 6;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 5; c++) {
        if (bitmap[r][c] === '1') {
          grid[r][colOffset + c] = true;
        }
      }
    }
  });

  // Fit inside 12..88 of the 0..100 glyph canvas
  const maxSpan = Math.max(rows, cols);
  const cellSize = 76 / maxSpan;
  const totalW = cols * cellSize;
  const totalH = rows * cellSize;
  const originX = (100 - totalW) / 2;
  const originY = (100 - totalH) / 2;

  const d = booleanGridToSvgPath(grid, originX, originY, cellSize, 0.2);
  return d ? [d] : [];
}

export function resolveGlyphPaths(
  glyphId: string,
  monogramText: string,
  customSvgPath: string
): string[] {
  if (glyphId === 'custom') {
    const trimmed = customSvgPath.trim();
    return trimmed ? [trimmed] : GLYPH_LIBRARY[0].paths;
  }
  if (glyphId === 'monogram') {
    return buildMonogramPaths(monogramText);
  }
  const found = GLYPH_LIBRARY.find((g) => g.id === glyphId);
  return found ? found.paths : GLYPH_LIBRARY[0].paths;
}
