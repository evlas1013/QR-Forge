import type {
  GeneratedQrState,
  PlateSettings,
  Variance3DSettings,
} from '../types';
import type { PlateSvgBundle } from './svgPlates';
import { buildSquircleBlockFootprintCCW } from './squircle';
import {
  parseSvgPathToRings,
  triangulateRingsEvenOdd,
  type PolygonShape2D,
  type Vec2,
} from './triangulate2d';

export interface Mesh3D {
  name: string;
  /** Packed triangle vertex positions: 9 floats per triangle (ax,ay,az, bx,by,bz, cx,cy,cz) in millimeters */
  positions: Float32Array;
  /** Packed unit face normals: 3 floats per triangle (nx,ny,nz) */
  normals: Float32Array;
  triangleCount: number;
}

export interface Full3DModelBundle {
  widthMm: number;
  heightMm: number;
  maxZMm: number;
  whiteMesh: Mesh3D;
  blackMesh: Mesh3D;
  glyphMesh: Mesh3D;
}

class MeshBuilder {
  private pos: number[] = [];
  private norm: number[] = [];

  addTriangle(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number
  ): void {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-10) return; // Skip zero-area degenerate triangle
    nx /= len;
    ny /= len;
    nz /= len;

    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.norm.push(nx, ny, nz);
  }

  /** Extrudes a 2D convex CCW footprint `[p0..p_{k-1}]` from flat `zBottom` to tilted planar `zTop(x, y)` */
  addExtrudedConvexPrism(
    ringCCW: readonly Vec2[],
    zBottom: number,
    zTopFn: (x: number, y: number) => number
  ): void {
    const n = ringCCW.length;
    if (n < 3) return;

    const topZ = ringCCW.map((p) => zTopFn(p.x, p.y));

    // Fan-triangulate top cap (CCW -> +Z normal) & bottom cap (CW -> -Z normal)
    const p0 = ringCCW[0];
    const tz0 = topZ[0];
    for (let i = 1; i < n - 1; i++) {
      const p1 = ringCCW[i];
      const p2 = ringCCW[i + 1];
      // Top face
      this.addTriangle(p0.x, p0.y, tz0, p1.x, p1.y, topZ[i], p2.x, p2.y, topZ[i + 1]);
      // Bottom face (reversed winding -> -Z)
      this.addTriangle(p0.x, p0.y, zBottom, p2.x, p2.y, zBottom, p1.x, p1.y, zBottom);
    }

    // Vertical side walls
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const a = ringCCW[i];
      const b = ringCCW[next];
      const ta = topZ[i];
      const tb = topZ[next];

      this.addTriangle(a.x, a.y, zBottom, b.x, b.y, zBottom, b.x, b.y, tb);
      this.addTriangle(a.x, a.y, zBottom, b.x, b.y, tb, a.x, a.y, ta);
    }
  }

  /** Extrudes an arbitrary triangulated PolygonShape2D (with holes) from `zBottom` to `zTopFn(x, y)` */
  addExtrudedPolygonShape(
    shape: PolygonShape2D,
    zBottom: number,
    zTopFn: (x: number, y: number) => number
  ): void {
    for (const [a, b, c] of shape.triangles) {
      // Top cap (CCW -> +Z)
      this.addTriangle(
        a.x,
        a.y,
        zTopFn(a.x, a.y),
        b.x,
        b.y,
        zTopFn(b.x, b.y),
        c.x,
        c.y,
        zTopFn(c.x, c.y)
      );
      // Bottom cap (CW -> -Z)
      this.addTriangle(c.x, c.y, zBottom, b.x, b.y, zBottom, a.x, a.y, zBottom);
    }

    const extrudeBoundary = (ring: readonly Vec2[]) => {
      const m = ring.length;
      for (let i = 0; i < m; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % m];
        const ta = zTopFn(a.x, a.y);
        const tb = zTopFn(b.x, b.y);
        this.addTriangle(a.x, a.y, zBottom, b.x, b.y, zBottom, b.x, b.y, tb);
        this.addTriangle(a.x, a.y, zBottom, b.x, b.y, tb, a.x, a.y, ta);
      }
    };

    // Outer is CCW, holes are CW -> both produce outward normals!
    extrudeBoundary(shape.outer);
    for (const hole of shape.holes) {
      extrudeBoundary(hole);
    }
  }

  build(name: string): Mesh3D {
    return {
      name,
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.norm),
      triangleCount: this.norm.length / 3,
    };
  }
}

/** Fast deterministic 32-bit integer hash -> float in [0, 1) */
function hash2D(ix: number, iy: number, seed: number, channel: number): number {
  let h =
    Math.imul(ix + 374761393, 668265263) ^
    Math.imul(iy + 1274126177, 374761393) ^
    Math.imul(seed + 1013904223, 1597334677) ^
    Math.imul(channel + 17, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/** Smooth 2D value noise in [-1, 1] */
function smoothNoise2D(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const n00 = hash2D(x0, y0, seed, 0) * 2 - 1;
  const n10 = hash2D(x0 + 1, y0, seed, 0) * 2 - 1;
  const n01 = hash2D(x0, y0 + 1, seed, 0) * 2 - 1;
  const n11 = hash2D(x0 + 1, y0 + 1, seed, 0) * 2 - 1;

  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return nx0 + (nx1 - nx0) * uy;
}

function fbmNoise2D(x: number, y: number, seed: number): number {
  return 0.68 * smoothNoise2D(x, y, seed) + 0.32 * smoothNoise2D(x * 2.1, y * 2.1, seed + 97);
}

/** Checks if QR cell `(row, col)` belongs to one of the three 7x7 corner finder patterns */
function isInCornerFinder(row: number, col: number, matrixSize: number): boolean {
  if (row >= 0 && row < 7 && col >= 0 && col < 7) return true;
  if (row >= 0 && row < 7 && col >= matrixSize - 7 && col < matrixSize) return true;
  if (row >= matrixSize - 7 && row < matrixSize && col >= 0 && col < 7) return true;
  return false;
}

/**
 * Builds a convex 2D CCW G2 squircle-cornered footprint around `(cx, cy)` with half-size `halfW`.
 */
function buildBlockFootprintCCW(
  cx: number,
  cy: number,
  halfW: number,
  roundness: number,
  squircleExponent: number
): Vec2[] {
  return buildSquircleBlockFootprintCCW(cx, cy, halfW, roundness, squircleExponent, 4);
}

/**
 * Computes deterministic height offset `dh` (in `[-heightVarianceMm, +heightVarianceMm]`)
 * and planar top slopes `(slopeX, slopeY)` for a block at grid cell `(row, col)`.
 */
function evaluateCellVariance(
  row: number,
  col: number,
  matrixSize: number,
  variance: Variance3DSettings,
  amplitudeScale = 1.0
): { dh: number; slopeX: number; slopeY: number } {
  if (!variance.enabled) {
    return { dh: 0, slopeX: 0, slopeY: 0 };
  }

  if (variance.keepFindersFlat && isInCornerFinder(row, col, matrixSize)) {
    return { dh: 0, slopeX: 0, slopeY: 0 };
  }

  const freq = Math.max(0.2, variance.patternScale);
  const nx = (col / Math.max(1, matrixSize)) * 4.5 * freq;
  const ny = (row / Math.max(1, matrixSize)) * 4.5 * freq;

  let signal = 0;
  switch (variance.pattern) {
    case 'random': {
      signal = hash2D(col, row, variance.seed, 1) * 2 - 1;
      break;
    }
    case 'noise': {
      signal = fbmNoise2D(nx, ny, variance.seed);
      break;
    }
    case 'radial': {
      const dx = col + 0.5 - matrixSize / 2;
      const dy = row + 0.5 - matrixSize / 2;
      const dist = Math.hypot(dx, dy) / (matrixSize * 0.5);
      const jitter = (hash2D(col, row, variance.seed, 1) * 2 - 1) * 0.25;
      signal = Math.cos(dist * Math.PI * 2.6 * freq) * 0.8 + jitter;
      break;
    }
    case 'diagonal': {
      const u = (col + row) / Math.max(1, matrixSize * 2);
      const jitter = (hash2D(col, row, variance.seed, 1) * 2 - 1) * 0.3;
      signal = Math.sin(u * Math.PI * 4.0 * freq) * 0.78 + jitter;
      break;
    }
  }

  const clampedSignal = Math.max(-1, Math.min(1, signal));
  const dh = clampedSignal * variance.heightVarianceMm * amplitudeScale;

  // Random 2-axis top-face normal tilt
  const maxTiltRad = (variance.maxTiltDegrees * amplitudeScale * Math.PI) / 180;
  if (maxTiltRad <= 1e-5) {
    return { dh, slopeX: 0, slopeY: 0 };
  }

  // Uniform random direction + sqrt-biased magnitude so facets catch light dynamically!
  const azim = hash2D(col, row, variance.seed, 2) * Math.PI * 2;
  const mag = (0.3 + 0.7 * Math.sqrt(hash2D(col, row, variance.seed, 3))) * maxTiltRad;
  const tanMag = Math.tan(mag);

  return {
    dh,
    slopeX: Math.cos(azim) * tanMag,
    slopeY: Math.sin(azim) * tanMag,
  };
}

/**
 * Flips an SVG path's Y coordinate `(y -> heightMm - y)` in full 64-bit float precision
 * and triangulates directly in right-handed 3D XY space.
 */
function svgPathTo3DShapes(pathD: string, heightMm: number, curveSegments = 8): PolygonShape2D[] {
  if (!pathD) return [];
  const rings = parseSvgPathToRings(pathD, curveSegments);
  if (rings.length === 0) return [];
  const flippedRings: Vec2[][] = rings.map((ring) =>
    ring.map((pt) => ({ x: pt.x, y: heightMm - pt.y }))
  );
  return triangulateRingsEvenOdd(flippedRings);
}

/**
 * Builds complete, watertight 3D meshes for White Plate, Black QR Plate, and Center Glyph Plate,
 * incorporating artistic block height variance and randomly angled planar top facets.
 */
export function build3DPlates(
  qr: GeneratedQrState,
  svgBundle: PlateSvgBundle,
  plate: PlateSettings,
  variance: Variance3DSettings
): Full3DModelBundle {
  const widthMm = svgBundle.widthMm;
  const heightMm = svgBundle.heightMm;

  const baseSizeMm = plate.plateSizeMm;
  const topTabExtraMm = plate.mounting === 'top-tab' ? baseSizeMm * 0.12 : 0;
  const plaqueTopSvgY = topTabExtraMm;
  const totalModulesWithMargin = qr.matrixSize + plate.quietZoneModules * 2;
  const moduleSizeMm = baseSizeMm / totalModulesWithMargin;
  const qrOriginSvgX = plate.quietZoneModules * moduleSizeMm;
  const qrOriginSvgY = plaqueTopSvgY + plate.quietZoneModules * moduleSizeMm;

  const whiteBuilder = new MeshBuilder();
  const blackBuilder = new MeshBuilder();
  const glyphBuilder = new MeshBuilder();

  const whiteBaseZ = Math.max(0.4, variance.whiteBaseHeightMm);
  const isLayered = plate.exportMode === 'layered';

  // 1. WHITE BASE PLATE MESH
  const whiteShapes = svgPathTo3DShapes(svgBundle.whitePathD, heightMm, 5);
  for (const shape of whiteShapes) {
    whiteBuilder.addExtrudedPolygonShape(shape, 0, () => whiteBaseZ);
  }

  // Optional: Textured White Mosaic Blocks on top of solid white base in Layered mode!
  let whiteReliefAllowance = 0;
  if (isLayered && variance.enabled && variance.textureWhiteBlocks) {
    const whiteTileMean = Math.min(0.45, variance.blackBaseHeightMm * 0.36);
    whiteReliefAllowance = whiteTileMean;
    const effectiveGap = Math.max(0.012, variance.tileGapMm);
    const halfCell = Math.max(0.1, (moduleSizeMm - effectiveGap) / 2);

    for (let r = 0; r < qr.matrixSize; r++) {
      for (let c = 0; c < qr.matrixSize; c++) {
        // Skip dark modules and center glyph cutout modules
        if (qr.activeGrid[r][c] || qr.cutoutGrid[r][c]) continue;

        const cx3d = qrOriginSvgX + (c + 0.5) * moduleSizeMm;
        const cySvg = qrOriginSvgY + (r + 0.5) * moduleSizeMm;
        const cy3d = heightMm - cySvg;

        const { dh, slopeX, slopeY } = evaluateCellVariance(
          r,
          c,
          qr.matrixSize,
          variance,
          0.45
        );

        const footprint = buildBlockFootprintCCW(
          cx3d,
          cy3d,
          halfCell,
          plate.moduleCornerRoundness,
          plate.squircleExponent ?? 4.0
        );

        const centerZ = Math.max(whiteBaseZ + 0.14, whiteBaseZ + whiteTileMean + dh);
        const minAllowedZ = whiteBaseZ + 0.08;

        whiteBuilder.addExtrudedConvexPrism(footprint, whiteBaseZ, (x, y) =>
          Math.max(minAllowedZ, centerZ + (x - cx3d) * slopeX + (y - cy3d) * slopeY)
        );
      }
    }
  }

  // 2. BLACK QR BLOCKS MESH
  const blackBottomZ = isLayered ? whiteBaseZ : 0;
  const blackMeanTopZ =
    (isLayered ? whiteBaseZ + whiteReliefAllowance : whiteBaseZ) +
    Math.max(0.25, variance.blackBaseHeightMm);

  let maxObservedZ = Math.max(whiteBaseZ, blackMeanTopZ);

  if (!variance.enabled && variance.tileGapMm <= 0.015) {
    // Flat clean merged extrusion matching the 2D SVG contours
    const blackShapes = svgPathTo3DShapes(svgBundle.blackPathD, heightMm, 6);
    for (const shape of blackShapes) {
      blackBuilder.addExtrudedPolygonShape(shape, blackBottomZ, () => blackMeanTopZ);
    }
  } else {
    // Individual faceted sculptural 3D prisms per active QR module!
    const effectiveGap = Math.max(0.01, variance.tileGapMm);
    const halfCell = Math.max(0.08, (moduleSizeMm - effectiveGap) / 2);
    const minBlackZ = blackBottomZ + 0.18;

    for (let r = 0; r < qr.matrixSize; r++) {
      for (let c = 0; c < qr.matrixSize; c++) {
        if (!qr.activeGrid[r][c]) continue;

        const cx3d = qrOriginSvgX + (c + 0.5) * moduleSizeMm;
        const cySvg = qrOriginSvgY + (r + 0.5) * moduleSizeMm;
        const cy3d = heightMm - cySvg;

        const { dh, slopeX, slopeY } = evaluateCellVariance(
          r,
          c,
          qr.matrixSize,
          variance,
          1.0
        );

        const footprint = buildBlockFootprintCCW(
          cx3d,
          cy3d,
          halfCell,
          plate.moduleCornerRoundness,
          plate.squircleExponent ?? 4.0
        );

        const centerZ = Math.max(minBlackZ + 0.08, blackMeanTopZ + dh);

        blackBuilder.addExtrudedConvexPrism(footprint, blackBottomZ, (x, y) => {
          const z = Math.max(
            minBlackZ,
            centerZ + (x - cx3d) * slopeX + (y - cy3d) * slopeY
          );
          if (z > maxObservedZ) maxObservedZ = z;
          return z;
        });
      }
    }
  }

  // 3. CENTER GLYPH PLATE MESH
  if (svgBundle.glyphPathD) {
    const glyphBottomZ = isLayered ? whiteBaseZ : 0;
    const glyphMeanTopZ =
      (isLayered ? whiteBaseZ + whiteReliefAllowance : whiteBaseZ) +
      Math.max(0.3, variance.glyphBaseHeightMm);
    const minGlyphZ = glyphBottomZ + 0.2;

    const glyphShapes = svgPathTo3DShapes(svgBundle.glyphPathD, heightMm, 6);

    glyphShapes.forEach((shape, idx) => {
      if (!variance.enabled) {
        if (glyphMeanTopZ > maxObservedZ) maxObservedZ = glyphMeanTopZ;
        glyphBuilder.addExtrudedPolygonShape(shape, glyphBottomZ, () => glyphMeanTopZ);
      } else {
        // Give each disjoint glyph element its own subtle seeded height & jewel-like top facet tilt!
        const hRand = (hash2D(idx, 77, variance.seed, 4) * 2 - 1) * variance.heightVarianceMm * 0.55;
        const azim = hash2D(idx, 91, variance.seed, 5) * Math.PI * 2;
        const tiltRad =
          ((variance.maxTiltDegrees * 0.55 * Math.PI) / 180) *
          Math.sqrt(hash2D(idx, 113, variance.seed, 6));
        const slopeX = Math.cos(azim) * Math.tan(tiltRad);
        const slopeY = Math.sin(azim) * Math.tan(tiltRad);
        const centerZ = Math.max(minGlyphZ + 0.1, glyphMeanTopZ + hRand);
        const cx = shape.centroid.x;
        const cy = shape.centroid.y;

        glyphBuilder.addExtrudedPolygonShape(shape, glyphBottomZ, (x, y) => {
          const z = Math.max(minGlyphZ, centerZ + (x - cx) * slopeX + (y - cy) * slopeY);
          if (z > maxObservedZ) maxObservedZ = z;
          return z;
        });
      }
    });
  }

  return {
    widthMm,
    heightMm,
    maxZMm: maxObservedZ,
    whiteMesh: whiteBuilder.build('White_Plate'),
    blackMesh: blackBuilder.build('Black_Plate'),
    glyphMesh: glyphBuilder.build('Glyph_Plate'),
  };
}

/**
 * Serializes a Mesh3D into standard Binary STL format (1 unit = 1 mm).
 */
export function serializeMeshToBinaryStl(mesh: Mesh3D): ArrayBuffer {
  const triCount = mesh.triangleCount;
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);

  // 80-byte ASCII header
  const headerText = `QR Forge 3D - ${mesh.name} (units: mm)`;
  for (let i = 0; i < 80; i++) {
    view.setUint8(i, i < headerText.length ? headerText.charCodeAt(i) : 0x20);
  }

  view.setUint32(80, triCount, true);

  const pos = mesh.positions;
  const norm = mesh.normals;
  let offset = 84;

  for (let t = 0; t < triCount; t++) {
    const ni = t * 3;
    const pi = t * 9;

    // Normal
    view.setFloat32(offset, norm[ni], true);
    view.setFloat32(offset + 4, norm[ni + 1], true);
    view.setFloat32(offset + 8, norm[ni + 2], true);

    // Vertex 1, 2, 3
    for (let k = 0; k < 9; k++) {
      view.setFloat32(offset + 12 + k * 4, pos[pi + k], true);
    }

    // Attribute byte count = 0
    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }

  return buffer;
}

/**
 * Concatenates all non-empty plate meshes into a single binary STL file (1 unit = 1 mm).
 * Ideal for single-extruder height-based filament swaps in Bambu Studio / PrusaSlicer.
 */
export function serializeBundleToBinaryStl(model: Full3DModelBundle): ArrayBuffer {
  const meshes = [model.whiteMesh, model.blackMesh, model.glyphMesh].filter(
    (m) => m.triangleCount > 0
  );
  const totalTris = meshes.reduce((sum, m) => sum + m.triangleCount, 0);
  const buffer = new ArrayBuffer(84 + totalTris * 50);
  const view = new DataView(buffer);

  const headerText = `QR Forge 3D - Combined All Plates (units: mm)`;
  for (let i = 0; i < 80; i++) {
    view.setUint8(i, i < headerText.length ? headerText.charCodeAt(i) : 0x20);
  }
  view.setUint32(80, totalTris, true);

  let offset = 84;
  for (const mesh of meshes) {
    const pos = mesh.positions;
    const norm = mesh.normals;
    for (let t = 0; t < mesh.triangleCount; t++) {
      const ni = t * 3;
      const pi = t * 9;
      view.setFloat32(offset, norm[ni], true);
      view.setFloat32(offset + 4, norm[ni + 1], true);
      view.setFloat32(offset + 8, norm[ni + 2], true);
      for (let k = 0; k < 9; k++) {
        view.setFloat32(offset + 12 + k * 4, pos[pi + k], true);
      }
      view.setUint16(offset + 48, 0, true);
      offset += 50;
    }
  }

  return buffer;
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  if (Number.isNaN(num)) return [0.8, 0.8, 0.8];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

/**
 * Serializes all 3 plates into a single multi-object Wavefront `.obj` + `.mtl` pair for 1-click Blender import
 * (preserving separate named objects `White_Plate`, `Black_Plate`, `Glyph_Plate` and filament colors!).
 */
export function serializeBundleToObjMtl(
  model: Full3DModelBundle,
  mtlFilename: string,
  colors: { white: string; black: string; glyph: string }
): { obj: string; mtl: string } {
  const [wr, wg, wb] = hexToRgb01(colors.white);
  const [br, bg, bb] = hexToRgb01(colors.black);
  const [gr, gg, gb] = hexToRgb01(colors.glyph);

  const mtl = [
    `# QR Forge 3D Material Library`,
    `newmtl Mat_White_Plate`,
    `Kd ${wr.toFixed(4)} ${wg.toFixed(4)} ${wb.toFixed(4)}`,
    `Ks 0.1800 0.1800 0.1800`,
    `Ns 45.0`,
    ``,
    `newmtl Mat_Black_Plate`,
    `Kd ${br.toFixed(4)} ${bg.toFixed(4)} ${bb.toFixed(4)}`,
    `Ks 0.2500 0.2500 0.2500`,
    `Ns 65.0`,
    ``,
    `newmtl Mat_Glyph_Plate`,
    `Kd ${gr.toFixed(4)} ${gg.toFixed(4)} ${gb.toFixed(4)}`,
    `Ks 0.3000 0.3000 0.3000`,
    `Ns 80.0`,
    '',
  ].join('\n');

  const lines: string[] = [
    `# QR Forge 3D — Multi-Object Faceted 3D QR Artwork (units: mm)`,
    `mtllib ${mtlFilename}`,
    ``,
  ];

  let vertexCursor = 1;

  const appendObject = (mesh: Mesh3D, matName: string) => {
    if (mesh.triangleCount === 0) return;
    lines.push(`o ${mesh.name}`);
    lines.push(`usemtl ${matName}`);

    // Deduplicate vertices within each object for a compact, welded manifold mesh in Blender!
    const vertMap = new Map<string, number>();
    const faces: [number, number, number][] = [];
    const p = mesh.positions;

    const getVertIdx = (x: number, y: number, z: number): number => {
      const kx = x.toFixed(4);
      const ky = y.toFixed(4);
      const kz = z.toFixed(4);
      const key = `${kx},${ky},${kz}`;
      const existing = vertMap.get(key);
      if (existing !== undefined) return existing;
      const idx = vertexCursor++;
      vertMap.set(key, idx);
      lines.push(`v ${kx} ${ky} ${kz}`);
      return idx;
    };

    for (let t = 0; t < mesh.triangleCount; t++) {
      const base = t * 9;
      const i1 = getVertIdx(p[base], p[base + 1], p[base + 2]);
      const i2 = getVertIdx(p[base + 3], p[base + 4], p[base + 5]);
      const i3 = getVertIdx(p[base + 6], p[base + 7], p[base + 8]);
      if (i1 !== i2 && i2 !== i3 && i1 !== i3) {
        faces.push([i1, i2, i3]);
      }
    }

    for (const [i1, i2, i3] of faces) {
      lines.push(`f ${i1} ${i2} ${i3}`);
    }
    lines.push('');
  };

  appendObject(model.whiteMesh, 'Mat_White_Plate');
  appendObject(model.blackMesh, 'Mat_Black_Plate');
  appendObject(model.glyphMesh, 'Mat_Glyph_Plate');

  return {
    obj: lines.join('\n'),
    mtl,
  };
}
