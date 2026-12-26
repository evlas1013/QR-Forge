import type { Vec2 } from './triangulate2d';

/**
 * G2 Continuous-Curvature Squircle & Lamé Superellipse Corner Geometry.
 *
 * Uses closed-form dual-cubic Bezier G2 continuity matching the Lamé superellipse
 * |u|^n + |v|^n = 1:
 *   - Curvature k = 0 at both straight-edge joins (zero G1/G2 curvature jump)
 *   - Exact Lamé squircle position a = 2^(-1/n) and curvature k = (n - 1) / (sqrt(2) * a * L)
 *     across the 45-degree corner apex.
 */

export interface SquircleCoeffs {
  /** Normalized 45-degree apex coordinate a = 2^(-1/n) in (0.7071..1) */
  a: number;
  /** First Bezier tangent handle distance along straight edge from entry */
  d1: number;
  /** Second Bezier G2 zero-curvature handle distance along straight edge from entry */
  d2: number;
  exponent: number;
}

function fmt(val: number): string {
  return Number(val.toFixed(4)).toString();
}

export function getSquircleCoeffs(exponent = 4.0): SquircleCoeffs {
  const n = Math.max(2.4, Math.min(8.0, exponent));
  const a = Math.pow(2, -1 / n);
  const d2 = 2 * a - 1;
  const oneMinusA = 1 - a;
  const rawD1 = d2 - (3 * (n - 1) * oneMinusA * oneMinusA) / a;
  const d1 = Math.max(0.04, Math.min(d2 - 0.02, rawD1));
  return { a, d1, d2, exponent: n };
}

/**
 * Emits SVG path commands (`M/L enter C ... apex C ... exit`) for a 90-degree corner at `(cx, cy)`
 * with incoming unit direction `(ux1, uy1)`, outgoing unit direction `(ux2, uy2)`, and shoulder `L`.
 */
export function squircleCornerSvg(
  cx: number,
  cy: number,
  ux1: number,
  uy1: number,
  ux2: number,
  uy2: number,
  L: number,
  exponent = 4.0,
  moveToFirst = false
): string {
  const { a, d1, d2 } = getSquircleCoeffs(exponent);

  const enterX = cx - ux1 * L;
  const enterY = cy - uy1 * L;

  // Both B11 and B12 stay collinear with the incoming straight edge => exact G2 k(0) = 0!
  const b11x = cx - ux1 * ((1 - d1) * L);
  const b11y = cy - uy1 * ((1 - d1) * L);
  const b12x = cx - ux1 * ((1 - d2) * L);
  const b12y = cy - uy1 * ((1 - d2) * L);

  // 45-degree squircle apex
  const oneMinusAL = (1 - a) * L;
  const apexX = cx - ux1 * oneMinusAL + ux2 * oneMinusAL;
  const apexY = cy - uy1 * oneMinusAL + uy2 * oneMinusAL;

  // Mirror handles on outgoing straight edge => exact G2 across apex AND exact G2 k(1) = 0 at exit!
  const b21x = cx + ux2 * ((1 - d2) * L);
  const b21y = cy + uy2 * ((1 - d2) * L);
  const b22x = cx + ux2 * ((1 - d1) * L);
  const b22y = cy + uy2 * ((1 - d1) * L);

  const exitX = cx + ux2 * L;
  const exitY = cy + uy2 * L;

  return [
    `${moveToFirst ? 'M' : 'L'} ${fmt(enterX)} ${fmt(enterY)}`,
    `C ${fmt(b11x)} ${fmt(b11y)} ${fmt(b12x)} ${fmt(b12y)} ${fmt(apexX)} ${fmt(apexY)}`,
    `C ${fmt(b21x)} ${fmt(b21y)} ${fmt(b22x)} ${fmt(b22y)} ${fmt(exitX)} ${fmt(exitY)}`,
  ].join(' ');
}

/**
 * Closed G2 continuous-curvature squircle rectangle path (clockwise in Y-down SVG coordinates).
 * When `shoulderRadius >= min(w, h) / 2`, all four transitions meet smoothly to form a pure squircle!
 */
export function squircleRectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  shoulderRadius: number,
  exponent = 4.0
): string {
  const L = Math.max(0, Math.min(shoulderRadius, w / 2, h / 2));
  if (L <= 1e-4) {
    return `M ${fmt(x)} ${fmt(y)} L ${fmt(x + w)} ${fmt(y)} L ${fmt(x + w)} ${fmt(y + h)} L ${fmt(x)} ${fmt(y + h)} Z`;
  }

  const x2 = x + w;
  const y2 = y + h;

  // Clockwise corners in Y-down SVG space: TR (x2, y), BR (x2, y2), BL (x, y2), TL (x, y)
  return [
    // Top-Right: incoming East (1,0), outgoing South (0,1)
    squircleCornerSvg(x2, y, 1, 0, 0, 1, L, exponent, true),
    // Bottom-Right: incoming South (0,1), outgoing West (-1,0)
    squircleCornerSvg(x2, y2, 0, 1, -1, 0, L, exponent, false),
    // Bottom-Left: incoming West (-1,0), outgoing North (0,-1)
    squircleCornerSvg(x, y2, -1, 0, 0, -1, L, exponent, false),
    // Top-Left: incoming North (0,-1), outgoing East (1,0)
    squircleCornerSvg(x, y, 0, -1, 1, 0, L, exponent, false),
    'Z',
  ].join(' ');
}

/**
 * Samples a convex 2D CCW squircle-cornered square footprint around `(cx, cy)` in right-handed 3D XY space.
 * Uses exact analytical Lamé superellipse coordinates `(|u|^n + |v|^n = 1)` on the corner shoulders!
 */
export function buildSquircleBlockFootprintCCW(
  cx: number,
  cy: number,
  halfW: number,
  roundness: number,
  exponent = 4.0,
  stepsPerCorner = 4
): Vec2[] {
  // Map roundness [0..0.5] to shoulder L in [0..halfW]. At roundness = 0.5, L = halfW (pure full squircle block!).
  const clampedRound = Math.max(0, Math.min(0.5, roundness));
  const L = clampedRound * (halfW * 2);
  if (L <= 1e-3) {
    return [
      { x: cx - halfW, y: cy - halfW },
      { x: cx + halfW, y: cy - halfW },
      { x: cx + halfW, y: cy + halfW },
      { x: cx - halfW, y: cy + halfW },
    ];
  }

  const n = Math.max(2.4, Math.min(8.0, exponent));
  const power = 2 / n;
  const inner = halfW - L;
  const pts: Vec2[] = [];

  // 4 quadrants in CCW order (Right-handed +X right, +Y up): TR (0..pi/2), TL (pi/2..pi), BL (pi..3pi/2), BR (3pi/2..2pi)
  const quadrants = [
    { ox: cx + inner, oy: cy + inner, sx: 1, sy: 1, reverse: false },
    { ox: cx - inner, oy: cy + inner, sx: -1, sy: 1, reverse: true },
    { ox: cx - inner, oy: cy - inner, sx: -1, sy: -1, reverse: false },
    { ox: cx + inner, oy: cy - inner, sx: 1, sy: -1, reverse: true },
  ];

  for (const q of quadrants) {
    for (let s = 0; s <= stepsPerCorner; s++) {
      // Avoid duplicate vertices when inner === 0 (full squircle where adjacent quadrants meet at axis midpoints)
      if (inner <= 1e-5 && s === stepsPerCorner) continue;

      const idx = q.reverse ? stepsPerCorner - s : s;
      const theta = (idx / stepsPerCorner) * (Math.PI / 2);
      const u = Math.pow(Math.cos(theta), power) * L;
      const v = Math.pow(Math.sin(theta), power) * L;
      pts.push({
        x: q.ox + q.sx * u,
        y: q.oy + q.sy * v,
      });
    }
  }

  return pts;
}

/**
 * Tests whether nonnegative offset `(dx, dy)` from center lies inside a squircle-cornered square of half-size `h`.
 */
export function isInsideSquircleRegion(
  dx: number,
  dy: number,
  h: number,
  cornerRatio = 0.45,
  exponent = 4.0
): boolean {
  if (dx >= h || dy >= h) return false;
  const L = Math.max(1e-5, Math.min(h, h * cornerRatio));
  const inner = h - L;
  if (dx <= inner || dy <= inner) return true;
  const u = (dx - inner) / L;
  const v = (dy - inner) / L;
  const n = Math.max(2.4, Math.min(8.0, exponent));
  return Math.pow(u, n) + Math.pow(v, n) < 1.0;
}
