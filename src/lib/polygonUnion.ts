/**
 * Converts a 2D boolean grid into clean, merged, manifold orthogonal SVG path contours.
 *
 * Why this matters for Blender & 3D printing:
 * - Exporting hundreds of adjacent <rect> elements creates coincident internal faces
 *   when extruded in Blender, resulting in non-manifold meshes in slicers.
 * - Tracing directed boundary edges merges adjacent modules into unified outer polygons
 *   (clockwise in Y-down SVG coords) and inner holes (counter-clockwise), simplifying
 *   collinear segments and optionally rounding corners cleanly.
 */

import { squircleCornerSvg } from './squircle';

interface GridPoint {
  x: number;
  y: number;
}

interface DirectedEdge {
  from: GridPoint;
  to: GridPoint;
  dir: 0 | 1 | 2 | 3; // 0: East, 1: South, 2: West, 3: North
  used: boolean;
}

function pointKey(x: number, y: number): string {
  return `${x},${y}`;
}

function fmt(n: number): string {
  return Number(n.toFixed(4)).toString();
}

/**
 * Traces unified closed contours from a boolean grid `[row][col]`.
 *
 * @param grid Boolean matrix `grid[row][col]` where `true` = filled cell
 * @param originX X offset in output coordinate units (mm)
 * @param originY Y offset in output coordinate units (mm)
 * @param cellSize Size of one module in output coordinate units (mm)
 * @param cornerRoundness Optional corner fillet ratio in `[0, 0.45]` of `cellSize`
 */
export function booleanGridToSvgPath(
  grid: boolean[][],
  originX: number,
  originY: number,
  cellSize: number,
  cornerRoundness = 0,
  squircleExponent = 4.0
): string {
  const rows = grid.length;
  if (rows === 0) return '';
  const cols = grid[0].length;
  if (cols === 0) return '';

  const isFilled = (r: number, c: number): boolean => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    return grid[r][c];
  };

  const edges: DirectedEdge[] = [];
  const outgoingMap = new Map<string, DirectedEdge[]>();

  const addEdge = (x1: number, y1: number, x2: number, y2: number, dir: 0 | 1 | 2 | 3) => {
    const edge: DirectedEdge = {
      from: { x: x1, y: y1 },
      to: { x: x2, y: y2 },
      dir,
      used: false,
    };
    edges.push(edge);
    const key = pointKey(x1, y1);
    const list = outgoingMap.get(key);
    if (list) {
      list.push(edge);
    } else {
      outgoingMap.set(key, [edge]);
    }
  };

  // Emit directed boundary edges around filled cells (CW outer, CCW holes in Y-down space)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!grid[r][c]) continue;
      // Top edge (East)
      if (!isFilled(r - 1, c)) addEdge(c, r, c + 1, r, 0);
      // Right edge (South)
      if (!isFilled(r, c + 1)) addEdge(c + 1, r, c + 1, r + 1, 1);
      // Bottom edge (West)
      if (!isFilled(r + 1, c)) addEdge(c + 1, r + 1, c, r + 1, 2);
      // Left edge (North)
      if (!isFilled(r, c - 1)) addEdge(c, r + 1, c, r, 3);
    }
  }

  if (edges.length === 0) return '';

  const loops: GridPoint[][] = [];

  // At saddle vertices (two diagonal cells kissing at a corner), turning right `(dir + 1) % 4`
  // keeps each contour strictly simple (non-self-intersecting) and separates pinched corners when filleted.
  for (const startEdge of edges) {
    if (startEdge.used) continue;

    const rawPoints: GridPoint[] = [];
    let current: DirectedEdge | undefined = startEdge;

    while (current && !current.used) {
      current.used = true;
      rawPoints.push(current.from);

      if (current.to.x === startEdge.from.x && current.to.y === startEdge.from.y) {
        break;
      }

      const candidates = outgoingMap.get(pointKey(current.to.x, current.to.y));
      if (!candidates) break;

      const curDir: 0 | 1 | 2 | 3 = current.dir;
      const rightTurn = ((curDir + 1) % 4) as 0 | 1 | 2 | 3;
      const straight: 0 | 1 | 2 | 3 = curDir;
      const leftTurn = ((curDir + 3) % 4) as 0 | 1 | 2 | 3;

      // Prefer right turn at ambiguous 4-valent saddle vertices so loops remain simple polygons
      current =
        candidates.find((e) => !e.used && e.dir === rightTurn) ??
        candidates.find((e) => !e.used && e.dir === straight) ??
        candidates.find((e) => !e.used && e.dir === leftTurn) ??
        candidates.find((e) => !e.used);
    }

    // Simplify collinear consecutive vertices
    const simplified = simplifyOrthogonalLoop(rawPoints);
    if (simplified.length >= 4) {
      loops.push(simplified);
    }
  }

  const clampedRound = Math.max(0, Math.min(0.49, cornerRoundness));
  const filletRadius = clampedRound * cellSize;

  const subpaths: string[] = [];

  for (const loop of loops) {
    if (filletRadius <= 1e-5) {
      const parts: string[] = [];
      for (let i = 0; i < loop.length; i++) {
        const px = originX + loop[i].x * cellSize;
        const py = originY + loop[i].y * cellSize;
        parts.push(`${i === 0 ? 'M' : 'L'} ${fmt(px)} ${fmt(py)}`);
      }
      parts.push('Z');
      subpaths.push(parts.join(' '));
    } else {
      // G2 Continuous-Curvature Squircle orthogonal corners
      const parts: string[] = [];
      const n = loop.length;
      for (let i = 0; i < n; i++) {
        const prev = loop[(i - 1 + n) % n];
        const curr = loop[i];
        const next = loop[(i + 1) % n];

        const vx1 = curr.x - prev.x;
        const vy1 = curr.y - prev.y;
        const len1 = Math.hypot(vx1, vy1) * cellSize;

        const vx2 = next.x - curr.x;
        const vy2 = next.y - curr.y;
        const len2 = Math.hypot(vx2, vy2) * cellSize;

        const r = Math.min(filletRadius, len1 * 0.49, len2 * 0.49);

        const ux1 = vx1 / Math.hypot(vx1, vy1);
        const uy1 = vy1 / Math.hypot(vx1, vy1);
        const ux2 = vx2 / Math.hypot(vx2, vy2);
        const uy2 = vy2 / Math.hypot(vx2, vy2);

        const cx = originX + curr.x * cellSize;
        const cy = originY + curr.y * cellSize;

        parts.push(
          squircleCornerSvg(cx, cy, ux1, uy1, ux2, uy2, r, squircleExponent, i === 0)
        );
      }
      parts.push('Z');
      subpaths.push(parts.join(' '));
    }
  }

  return subpaths.join(' ');
}

function simplifyOrthogonalLoop(points: GridPoint[]): GridPoint[] {
  const n = points.length;
  if (n < 4) return points;

  const result: GridPoint[] = [];
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];

    const collinearX = prev.x === curr.x && curr.x === next.x;
    const collinearY = prev.y === curr.y && curr.y === next.y;
    if (!collinearX && !collinearY) {
      result.push(curr);
    }
  }
  return result;
}
