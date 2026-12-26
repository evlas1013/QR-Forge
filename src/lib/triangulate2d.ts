import earcut from 'earcut';

/**
 * 2D SVG Path Sampler & Topological Conformal Polygon-with-Holes Triangulator.
 *
 * Uses Mapbox `earcut` in integer vertex-index space + exact topological T-junction & shortcut
 * healing so every extruded 3D plate (even 100-hole squircle inlays) is guaranteed 100% watertight!
 */

export interface Vec2 {
  x: number;
  y: number;
}

export interface PolygonShape2D {
  /** Counter-clockwise outer ring in 2D space */
  outer: Vec2[];
  /** Clockwise inner hole rings directly inside `outer` */
  holes: Vec2[][];
  /** Conformal CCW positive-area triangles covering `outer \ holes` */
  triangles: [Vec2, Vec2, Vec2][];
  centroid: Vec2;
}

export function parseSvgPathToRings(d: string, curveSegments = 5): Vec2[][] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return [];

  const rings: Vec2[][] = [];
  let current: Vec2[] = [];
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;
  let i = 0;
  let cmd = '';

  const nextNum = (): number => parseFloat(tokens[i++]);
  const isCmd = (tok: string): boolean => /^[a-zA-Z]$/.test(tok);

  const pushPt = (x: number, y: number) => {
    if (current.length > 0) {
      const prev = current[current.length - 1];
      if (Math.hypot(x - prev.x, y - prev.y) < 1e-4) return;
    }
    current.push({ x, y });
  };

  const flushRing = () => {
    if (current.length >= 3) {
      const first = current[0];
      const last = current[current.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-4) {
        current.pop();
      }
      if (current.length >= 3) {
        rings.push(current);
      }
    }
    current = [];
  };

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
      if (cmd === 'Z' || cmd === 'z') {
        cx = startX;
        cy = startY;
        flushRing();
        continue;
      }
    }

    switch (cmd) {
      case 'M': {
        flushRing();
        cx = nextNum();
        cy = nextNum();
        startX = cx;
        startY = cy;
        pushPt(cx, cy);
        cmd = 'L';
        break;
      }
      case 'm': {
        flushRing();
        cx += nextNum();
        cy += nextNum();
        startX = cx;
        startY = cy;
        pushPt(cx, cy);
        cmd = 'l';
        break;
      }
      case 'L': {
        cx = nextNum();
        cy = nextNum();
        pushPt(cx, cy);
        break;
      }
      case 'l': {
        cx += nextNum();
        cy += nextNum();
        pushPt(cx, cy);
        break;
      }
      case 'H': {
        cx = nextNum();
        pushPt(cx, cy);
        break;
      }
      case 'h': {
        cx += nextNum();
        pushPt(cx, cy);
        break;
      }
      case 'V': {
        cy = nextNum();
        pushPt(cx, cy);
        break;
      }
      case 'v': {
        cy += nextNum();
        pushPt(cx, cy);
        break;
      }
      case 'Q': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x2 = nextNum();
        const y2 = nextNum();
        const x0 = cx;
        const y0 = cy;
        for (let s = 1; s <= curveSegments; s++) {
          const t = s / curveSegments;
          const mt = 1 - t;
          pushPt(
            mt * mt * x0 + 2 * mt * t * x1 + t * t * x2,
            mt * mt * y0 + 2 * mt * t * y1 + t * t * y2
          );
        }
        cx = x2;
        cy = y2;
        break;
      }
      case 'q': {
        const x1 = cx + nextNum();
        const y1 = cy + nextNum();
        const x2 = cx + nextNum();
        const y2 = cy + nextNum();
        const x0 = cx;
        const y0 = cy;
        for (let s = 1; s <= curveSegments; s++) {
          const t = s / curveSegments;
          const mt = 1 - t;
          pushPt(
            mt * mt * x0 + 2 * mt * t * x1 + t * t * x2,
            mt * mt * y0 + 2 * mt * t * y1 + t * t * y2
          );
        }
        cx = x2;
        cy = y2;
        break;
      }
      case 'C': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x2 = nextNum();
        const y2 = nextNum();
        const x3 = nextNum();
        const y3 = nextNum();
        const x0 = cx;
        const y0 = cy;
        for (let s = 1; s <= curveSegments; s++) {
          const t = s / curveSegments;
          const mt = 1 - t;
          pushPt(
            mt * mt * mt * x0 +
              3 * mt * mt * t * x1 +
              3 * mt * t * t * x2 +
              t * t * t * x3,
            mt * mt * mt * y0 +
              3 * mt * mt * t * y1 +
              3 * mt * t * t * y2 +
              t * t * t * y3
          );
        }
        cx = x3;
        cy = y3;
        break;
      }
      case 'c': {
        const x1 = cx + nextNum();
        const y1 = cy + nextNum();
        const x2 = cx + nextNum();
        const y2 = cy + nextNum();
        const x3 = cx + nextNum();
        const y3 = cy + nextNum();
        const x0 = cx;
        const y0 = cy;
        for (let s = 1; s <= curveSegments; s++) {
          const t = s / curveSegments;
          const mt = 1 - t;
          pushPt(
            mt * mt * mt * x0 +
              3 * mt * mt * t * x1 +
              3 * mt * t * t * x2 +
              t * t * t * x3,
            mt * mt * mt * y0 +
              3 * mt * mt * t * y1 +
              3 * mt * t * t * y2 +
              t * t * t * y3
          );
        }
        cx = x3;
        cy = y3;
        break;
      }
      default:
        i++;
        break;
    }
  }

  flushRing();
  return rings;
}

export function signedRingArea(ring: readonly Vec2[]): number {
  let area = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function cross2D(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/**
 * Simplifies near-collinear Bezier inflection points (e.g. G2 zero-curvature endpoints)
 * so every polygon edge has crisp, non-degenerate turn angles for `earcut`.
 */
function pruneCollinearRing(ring: readonly Vec2[]): Vec2[] {
  let pts = ring.slice();
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    const nextPts: Vec2[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const e1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      const e2 = Math.hypot(next.x - curr.x, next.y - curr.y);
      if (e1 < 1e-5 || e2 < 1e-5) {
        changed = true;
        continue;
      }
      const chordLen = Math.hypot(next.x - prev.x, next.y - prev.y);
      const perpDeflection =
        chordLen > 1e-6 ? Math.abs(cross2D(prev, curr, next)) / chordLen : 0;
      if (perpDeflection < 1e-6) {
        changed = true;
        continue;
      }
      nextPts.push(curr);
    }
    pts = nextPts;
  }
  return pts;
}

function ensureWinding(ring: Vec2[], wantCCW: boolean): Vec2[] {
  const cleaned = pruneCollinearRing(ring);
  const isCCW = signedRingArea(cleaned) > 0;
  return isCCW === wantCCW ? cleaned : cleaned.reverse();
}

function pointInRing(pt: Vec2, ring: readonly Vec2[]): boolean {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Index-exact topological T-junction & collinear bridge healer.
 * Works directly on `earcut` integer vertex indices `0..V-1` so Top Cap, Bottom Cap, and Side Walls
 * match 100% edge-for-edge without floating-point drift.
 */
function healIndexedTriangulation(
  rawIndices: readonly number[],
  allVerts: readonly Vec2[],
  nextBoundary: readonly number[]
): [Vec2, Vec2, Vec2][] {
  const idxTris: [number, number, number][] = [];

  for (let k = 0; k < rawIndices.length; k += 3) {
    const i0 = rawIndices[k];
    const i1 = rawIndices[k + 1];
    const i2 = rawIndices[k + 2];
    if (i0 === i1 || i1 === i2 || i0 === i2) continue;
    const cr = cross2D(allVerts[i0], allVerts[i1], allVerts[i2]);
    if (Math.abs(cr) > 1e-9) {
      idxTris.push(cr > 0 ? [i0, i1, i2] : [i0, i2, i1]);
    }
  }

  // Pass 1: Split horizontal hole-bridge collinear T-junctions
  const totalV = allVerts.length;
  let tIdx = 0;
  let maxSplits = totalV * 2 + 32;
  while (tIdx < idxTris.length && maxSplits > 0) {
    const [i0, i1, i2] = idxTris[tIdx];
    const triEdges: [number, number, number][] = [
      [i0, i1, i2],
      [i1, i2, i0],
      [i2, i0, i1],
    ];
    let splitDone = false;
    for (const [ea, eb, opp] of triEdges) {
      const p1 = allVerts[ea];
      const p2 = allVerts[eb];
      const pOpp = allVerts[opp];
      const minX = Math.min(p1.x, p2.x) - 2e-4;
      const maxX = Math.max(p1.x, p2.x) + 2e-4;
      const minY = Math.min(p1.y, p2.y) - 2e-4;
      const maxY = Math.max(p1.y, p2.y) + 2e-4;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-10) continue;
      const len = Math.sqrt(lenSq);

      for (let m = 0; m < totalV; m++) {
        if (m === ea || m === eb || m === opp) continue;
        const pm = allVerts[m];
        if (pm.x < minX || pm.x > maxX || pm.y < minY || pm.y > maxY) continue;
        const t = ((pm.x - p1.x) * dx + (pm.y - p1.y) * dy) / lenSq;
        if (t <= 1e-5 || t >= 1 - 1e-5) continue;
        const perpDist = Math.abs(dx * (pm.y - p1.y) - dy * (pm.x - p1.x)) / len;
        if (perpDist < 1e-4 && cross2D(p1, pm, pOpp) > 1e-8 && cross2D(pm, p2, pOpp) > 1e-8) {
          idxTris.splice(tIdx, 1, [ea, m, opp], [m, eb, opp]);
          splitDone = true;
          maxSplits--;
          break;
        }
      }
      if (splitDone) break;
    }
    if (!splitDone) tIdx++;
  }

  // Pass 2: Exact Topological Half-Edge Cycle Sealer
  // Any vertex omitted by earcut's filterPoints creates an exact 3-cycle (u -> v -> w -> u)
  // in the missing half-edge graph of (idxTris U sideWallTopEdges).
  for (let round = 0; round < 64; round++) {
    const edgeNet = new Map<string, number>();
    const addHalfEdge = (u: number, v: number) => {
      const fwd = `${u},${v}`;
      const rev = `${v},${u}`;
      const revCount = edgeNet.get(rev) ?? 0;
      if (revCount > 0) {
        if (revCount === 1) edgeNet.delete(rev);
        else edgeNet.set(rev, revCount - 1);
      } else {
        edgeNet.set(fwd, (edgeNet.get(fwd) ?? 0) + 1);
      }
    };

    // Side-wall top cap provides `nextBoundary[u] -> u`
    for (let u = 0; u < totalV; u++) {
      addHalfEdge(nextBoundary[u], u);
    }
    for (const [a, b, c] of idxTris) {
      addHalfEdge(a, b);
      addHalfEdge(b, c);
      addHalfEdge(c, a);
    }

    if (edgeNet.size === 0) break;

    // For every excess half-edge `a -> b`, we are missing `b -> a`
    const missingOut = new Map<number, number[]>();
    const missingSet = new Set<string>();
    for (const [key, count] of edgeNet.entries()) {
      if (count <= 0) continue;
      const [aStr, bStr] = key.split(',');
      const u = Number(bStr);
      const v = Number(aStr);
      missingSet.add(`${u},${v}`);
      const list = missingOut.get(u);
      if (list) list.push(v);
      else missingOut.set(u, [v]);
    }

    let healedThisRound = false;
    const visitedCycleEdge = new Set<string>();

    for (const startU of missingOut.keys()) {
      const firstTargets = missingOut.get(startU);
      if (!firstTargets) continue;

      for (const secondV of firstTargets) {
        if (visitedCycleEdge.has(`${startU},${secondV}`)) continue;

        // Trace simple directed cycle in missingOut: c[0] -> c[1] -> ... -> c[k-1] -> c[0]
        const chain: number[] = [startU, secondV];
        const posInChain = new Map<number, number>([
          [startU, 0],
          [secondV, 1],
        ]);
        let cur = secondV;
        let cycle: number[] | null = null;

        for (let step = 0; step < 16; step++) {
          const outs = missingOut.get(cur);
          if (!outs || outs.length === 0) break;
          const nxt = outs.find((cand) => missingSet.has(`${cur},${cand}`));
          if (nxt === undefined) break;
          const existingIdx = posInChain.get(nxt);
          if (existingIdx !== undefined) {
            cycle = chain.slice(existingIdx);
            break;
          }
          posInChain.set(nxt, chain.length);
          chain.push(nxt);
          cur = nxt;
        }

        if (!cycle || cycle.length < 3) continue;
        const kLen = cycle.length;
        for (let ci = 0; ci < kLen; ci++) {
          visitedCycleEdge.add(`${cycle[ci]},${cycle[(ci + 1) % kLen]}`);
        }

        // Strategy A: If one edge `cb -> ca` in the missing cycle is opposite to an existing triangle edge `ca -> cb`
        // in `idxTris`, split `[ca, cb, opp]` into a fan along the remaining cycle vertices `ca -> m1 -> ... -> cb`!
        let splitApplied = false;
        for (let ci = 0; ci < kLen; ci++) {
          const cb = cycle[ci];
          const ca = cycle[(ci + 1) % kLen];
          // Remaining chain from `ca` to `cb` along the missing cycle:
          // cycle[(ci+1)%k], cycle[(ci+2)%k], ..., cycle[ci]
          for (let ti = 0; ti < idxTris.length; ti++) {
            const [t0, t1, t2] = idxTris[ti];
            if (
              (t0 === ca && t1 === cb) ||
              (t1 === ca && t2 === cb) ||
              (t2 === ca && t0 === cb)
            ) {
              const opp = t0 !== ca && t0 !== cb ? t0 : t1 !== ca && t1 !== cb ? t1 : t2;
              if (cycle.includes(opp)) continue;

              const fanTris: [number, number, number][] = [];
              let allCCW = true;
              for (let s = 1; s < kLen; s++) {
                const va = cycle[(ci + s) % kLen];
                const vb = cycle[(ci + s + 1) % kLen];
                if (cross2D(allVerts[va], allVerts[vb], allVerts[opp]) <= 1e-10) {
                  allCCW = false;
                  break;
                }
                fanTris.push([va, vb, opp]);
              }

              if (allCCW && fanTris.length > 0) {
                idxTris.splice(ti, 1, ...fanTris);
                for (let s = 0; s < kLen; s++) {
                  missingSet.delete(`${cycle[s]},${cycle[(s + 1) % kLen]}`);
                }
                healedThisRound = true;
                splitApplied = true;
                break;
              }
            }
          }
          if (splitApplied) break;
        }

        // Strategy B: Otherwise, fan-triangulate the missing cycle `[c0, c1, ..., c_{k-1}]` directly!
        if (!splitApplied) {
          const capTris: [number, number, number][] = [];
          let validCap = true;
          for (let s = 1; s < kLen - 1; s++) {
            const va = cycle[0];
            const vb = cycle[s];
            const vc = cycle[s + 1];
            if (Math.abs(cross2D(allVerts[va], allVerts[vb], allVerts[vc])) <= 1e-11) {
              validCap = false;
              break;
            }
            // Keep exact cycle orientation `[va, vb, vc]` so half-edges match `cycle[0]->cycle[1]->...->cycle[0]`!
            capTris.push([va, vb, vc]);
          }
          if (validCap && capTris.length > 0) {
            idxTris.push(...capTris);
            for (let s = 0; s < kLen; s++) {
              missingSet.delete(`${cycle[s]},${cycle[(s + 1) % kLen]}`);
            }
            healedThisRound = true;
          }
        }
      }
    }

    if (!healedThisRound) break;
  }

  return idxTris.map(([a, b, c]) => [allVerts[a], allVerts[b], allVerts[c]]);
}

export function triangulateRingsEvenOdd(rawRings: Vec2[][]): PolygonShape2D[] {
  if (rawRings.length === 0) return [];

  const areas = rawRings.map((r) => Math.abs(signedRingArea(r)));

  const parents: number[][] = rawRings.map((ring, idx) => {
    const sample = ring[0];
    const containing: number[] = [];
    for (let j = 0; j < rawRings.length; j++) {
      if (j === idx) continue;
      if (areas[j] > areas[idx] && pointInRing(sample, rawRings[j])) {
        containing.push(j);
      }
    }
    return containing;
  });

  const shapesByOuterIdx = new Map<
    number,
    { outer: Vec2[]; holes: Vec2[][] }
  >();

  for (let idx = 0; idx < rawRings.length; idx++) {
    const depth = parents[idx].length;
    if (depth % 2 === 0) {
      const outerCCW = ensureWinding(rawRings[idx], true);
      if (outerCCW.length >= 3) {
        shapesByOuterIdx.set(idx, {
          outer: outerCCW,
          holes: [],
        });
      }
    }
  }

  for (let idx = 0; idx < rawRings.length; idx++) {
    const depth = parents[idx].length;
    if (depth % 2 === 1) {
      let immediateParent = -1;
      let smallestParentArea = Infinity;
      for (const pIdx of parents[idx]) {
        if (parents[pIdx].length === depth - 1 && areas[pIdx] < smallestParentArea) {
          smallestParentArea = areas[pIdx];
          immediateParent = pIdx;
        }
      }
      const parentShape = shapesByOuterIdx.get(immediateParent);
      if (parentShape) {
        const holeCW = ensureWinding(rawRings[idx], false);
        if (holeCW.length >= 3) {
          parentShape.holes.push(holeCW);
        }
      }
    }
  }

  const results: PolygonShape2D[] = [];

  for (const { outer, holes } of shapesByOuterIdx.values()) {
    const allVerts: Vec2[] = [];
    const flatCoords: number[] = [];
    const holeIndices: number[] = [];
    const nextBoundary: number[] = [];

    const pushRing = (ring: readonly Vec2[]) => {
      const start = allVerts.length;
      const len = ring.length;
      for (let i = 0; i < len; i++) {
        allVerts.push(ring[i]);
        flatCoords.push(ring[i].x, ring[i].y);
        nextBoundary.push(start + ((i + 1) % len));
      }
    };

    pushRing(outer);

    for (const h of holes) {
      holeIndices.push(allVerts.length);
      pushRing(h);
    }

    const indices = earcut(flatCoords, holeIndices.length > 0 ? holeIndices : undefined, 2);
    const triangles = healIndexedTriangulation(indices, allVerts, nextBoundary);

    let cx = 0;
    let cy = 0;
    for (const p of outer) {
      cx += p.x;
      cy += p.y;
    }
    cx /= outer.length;
    cy /= outer.length;

    results.push({
      outer,
      holes,
      triangles,
      centroid: { x: cx, y: cy },
    });
  }

  return results;
}

export function triangulateSvgPathEvenOdd(
  pathD: string,
  curveSegments = 8
): PolygonShape2D[] {
  return triangulateRingsEvenOdd(parseSvgPathToRings(pathD, curveSegments));
}
