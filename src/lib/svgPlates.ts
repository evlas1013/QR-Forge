import type {
  CutoutShape,
  GeneratedQrState,
  GlyphSettings,
  PlateSettings,
} from '../types';
import {
  buildVectorLabelPaths,
  circlePath,
  resolveGlyphPaths,
  roundedRectPath,
} from './glyphs';
import { booleanGridToSvgPath } from './polygonUnion';
import { squircleCornerSvg } from './squircle';

export interface PlateSvgBundle {
  /** Exact physical outer dimensions in millimeters */
  widthMm: number;
  heightMm: number;
  /** Pure path data strings in world millimeter space (0..widthMm, 0..heightMm) */
  whitePathD: string;
  blackPathD: string;
  glyphPathD: string;
  /** Individual standalone SVG files ready for Blender `Import -> Scalable Vector Graphics (.svg)` */
  whiteSvg: string;
  blackSvg: string;
  glyphSvg: string;
  /** Combined multi-object SVG with named paths (`White_Plate`, `Black_Plate`, `Glyph_Plate`) */
  combinedLayeredSvg: string;
  /** Optional ready-to-paste Blender Python script that sets extrusion heights & materials automatically */
  blenderHelperPy: string;
}

function fmt(n: number): string {
  return Number(n.toFixed(4)).toString();
}

/**
 * Transforms an SVG path `d` string from normalized `0..100` space into target `[tx, ty]` with uniform `scale`.
 * Supports all standard SVG path commands (`M, m, L, l, H, h, V, v, C, c, S, s, Q, q, T, t, A, a, Z, z`)
 * so exported plates contain zero `<g transform>` wrappers and can be concatenated for Flush Inlay cutouts.
 */
export function transformSvgPath(
  d: string,
  scale: number,
  tx: number,
  ty: number
): string {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return '';

  const out: string[] = [];
  let i = 0;
  let cmd = '';

  const nextNum = (): number => parseFloat(tokens[i++]);
  const isCmd = (tok: string): boolean => /^[a-zA-Z]$/.test(tok);

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
      if (cmd === 'Z' || cmd === 'z') {
        out.push('Z');
        continue;
      }
    }

    const upper = cmd.toUpperCase();
    const isRel = cmd !== upper;

    const mapX = (x: number): string => fmt(isRel ? x * scale : x * scale + tx);
    const mapY = (y: number): string => fmt(isRel ? y * scale : y * scale + ty);
    const mapLen = (v: number): string => fmt(v * scale);

    switch (upper) {
      case 'M':
      case 'L':
      case 'T': {
        const x = nextNum();
        const y = nextNum();
        out.push(`${cmd} ${mapX(x)} ${mapY(y)}`);
        // Subsequent coordinate pairs after M/m are implicit L/l
        if (cmd === 'M') cmd = 'L';
        if (cmd === 'm') cmd = 'l';
        break;
      }
      case 'H': {
        const x = nextNum();
        out.push(`${cmd} ${mapX(x)}`);
        break;
      }
      case 'V': {
        const y = nextNum();
        out.push(`${cmd} ${mapY(y)}`);
        break;
      }
      case 'C': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x2 = nextNum();
        const y2 = nextNum();
        const x = nextNum();
        const y = nextNum();
        out.push(
          `${cmd} ${mapX(x1)} ${mapY(y1)} ${mapX(x2)} ${mapY(y2)} ${mapX(x)} ${mapY(y)}`
        );
        break;
      }
      case 'S':
      case 'Q': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x = nextNum();
        const y = nextNum();
        out.push(`${cmd} ${mapX(x1)} ${mapY(y1)} ${mapX(x)} ${mapY(y)}`);
        break;
      }
      case 'A': {
        const rx = nextNum();
        const ry = nextNum();
        const rot = nextNum();
        const largeArc = nextNum();
        const sweep = nextNum();
        const x = nextNum();
        const y = nextNum();
        out.push(
          `${cmd} ${mapLen(rx)} ${mapLen(ry)} ${fmt(rot)} ${largeArc} ${sweep} ${mapX(x)} ${mapY(y)}`
        );
        break;
      }
      default:
        i++;
        break;
    }
  }

  return out.join(' ');
}

function buildShapeRingPath(
  cxMm: number,
  cyMm: number,
  outerHalfMm: number,
  ringThicknessMm: number,
  shape: CutoutShape,
  squircleExponent: number
): string {
  const innerHalfMm = Math.max(0.2, outerHalfMm - ringThicknessMm);
  if (shape === 'circle') {
    return `${circlePath(cxMm, cyMm, outerHalfMm)} ${circlePath(cxMm, cyMm, innerHalfMm)}`;
  }
  const outerCorner = shape === 'rounded' ? outerHalfMm * 0.72 : 0;
  const innerCorner = shape === 'rounded' ? innerHalfMm * 0.72 : 0;
  const outer = roundedRectPath(
    cxMm - outerHalfMm,
    cyMm - outerHalfMm,
    outerHalfMm * 2,
    outerHalfMm * 2,
    outerCorner,
    squircleExponent
  );
  const inner = roundedRectPath(
    cxMm - innerHalfMm,
    cyMm - innerHalfMm,
    innerHalfMm * 2,
    innerHalfMm * 2,
    innerCorner,
    squircleExponent
  );
  return `${outer} ${inner}`;
}

function wrapSinglePlateSvg(
  id: string,
  widthMm: number,
  heightMm: number,
  pathD: string,
  fillColor: string
): string {
  const w = fmt(widthMm);
  const h = fmt(heightMm);
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!-- Generated by QR Forge 3D — Millimeter-scaled manifold 2D curve for Blender SVG Import -->`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`,
    pathD
      ? `  <path id="${id}" fill="${fillColor}" fill-rule="evenodd" d="${pathD}" />`
      : `  <!-- Empty plate -->`,
    `</svg>`,
    '',
  ].join('\n');
}

/**
 * Generates separate White, Black, and Glyph vector plates in physical millimeter coordinates,
 * engineered specifically for clean extrusion in Blender and multi-plate 3D printing.
 */
export function buildSvgPlates(
  qr: GeneratedQrState,
  glyph: GlyphSettings,
  plate: PlateSettings,
  labelText = ''
): PlateSvgBundle {
  const baseSizeMm = plate.plateSizeMm;
  const topTabExtraMm = plate.mounting === 'top-tab' ? baseSizeMm * 0.12 : 0;
  const widthMm = baseSizeMm;
  const heightMm = baseSizeMm + topTabExtraMm;

  // QR square region sits inside [0..baseSizeMm] x [topTabExtraMm..topTabExtraMm + baseSizeMm]
  const plaqueTopY = topTabExtraMm;
  const totalModulesWithMargin = qr.matrixSize + plate.quietZoneModules * 2;
  const moduleSizeMm = baseSizeMm / totalModulesWithMargin;
  const qrOriginX = plate.quietZoneModules * moduleSizeMm;
  const qrOriginY = plaqueTopY + plate.quietZoneModules * moduleSizeMm;

  const sqExp = plate.squircleExponent ?? 4.0;

  // 1. White Base Plaque Outer + Optional Mounting Hole
  const whiteBaseSubpaths: string[] = [];
  if (plate.mounting === 'top-tab') {
    const tabW = baseSizeMm * 0.34;
    const tabX = (baseSizeMm - tabW) / 2;
    const tabR = tabW / 2;
    const cr = Math.min(plate.cornerRadiusMm, baseSizeMm * 0.32, tabX * 0.85);
    const y0 = plaqueTopY;
    const y1 = heightMm;
    const x1 = widthMm;
    // Unified outer boundary with top semi-circular lug and G2 squircle plaque corners
    whiteBaseSubpaths.push(
      [
        `M ${fmt(cr)} ${fmt(y0)}`,
        `L ${fmt(tabX)} ${fmt(y0)}`,
        `L ${fmt(tabX)} ${fmt(tabR * 0.65)}`,
        `Q ${fmt(tabX)} 0 ${fmt(baseSizeMm / 2)} 0`,
        `Q ${fmt(tabX + tabW)} 0 ${fmt(tabX + tabW)} ${fmt(tabR * 0.65)}`,
        `L ${fmt(tabX + tabW)} ${fmt(y0)}`,
        cr > 1e-4
          ? squircleCornerSvg(x1, y0, 1, 0, 0, 1, cr, sqExp, false)
          : `L ${fmt(x1)} ${fmt(y0)}`,
        cr > 1e-4
          ? squircleCornerSvg(x1, y1, 0, 1, -1, 0, cr, sqExp, false)
          : `L ${fmt(x1)} ${fmt(y1)}`,
        cr > 1e-4
          ? squircleCornerSvg(0, y1, -1, 0, 0, -1, cr, sqExp, false)
          : `L 0 ${fmt(y1)}`,
        cr > 1e-4
          ? squircleCornerSvg(0, y0, 0, -1, 1, 0, cr, sqExp, false)
          : `L 0 ${fmt(y0)}`,
        'Z',
      ].join(' ')
    );
    // 4.8mm hanging hole centered in the top lug
    whiteBaseSubpaths.push(circlePath(baseSizeMm / 2, topTabExtraMm * 0.58, 2.4));
  } else {
    whiteBaseSubpaths.push(
      roundedRectPath(
        0,
        plaqueTopY,
        baseSizeMm,
        baseSizeMm,
        plate.cornerRadiusMm,
        sqExp
      )
    );

    if (plate.mounting === 'keychain-tl') {
      // Place hole safely in the top-left quiet zone corner
      const holeInset = Math.max(
        plate.cornerRadiusMm * 0.72,
        (plate.quietZoneModules * moduleSizeMm) * 0.5
      );
      const holeRadius = Math.min(2.2, (plate.quietZoneModules * moduleSizeMm) * 0.34);
      if (holeRadius >= 0.8) {
        whiteBaseSubpaths.push(circlePath(holeInset, plaqueTopY + holeInset, holeRadius));
      }
    } else if (plate.mounting === 'two-holes') {
      // Left & right mounting holes in the top-left and bottom-right quiet corners? Or top-left & top-right quiet corners!
      const holeInset = Math.max(
        plate.cornerRadiusMm * 0.72,
        (plate.quietZoneModules * moduleSizeMm) * 0.5
      );
      const holeRadius = Math.min(2.0, (plate.quietZoneModules * moduleSizeMm) * 0.32);
      if (holeRadius >= 0.8) {
        whiteBaseSubpaths.push(circlePath(holeInset, plaqueTopY + holeInset, holeRadius));
        whiteBaseSubpaths.push(
          circlePath(baseSizeMm - holeInset, plaqueTopY + holeInset, holeRadius)
        );
      }
    }
  }

  // 2. Black QR Plate (Unified manifold contours from activeGrid with G2 squircle fillets)
  const blackPathD = booleanGridToSvgPath(
    qr.activeGrid,
    qrOriginX,
    qrOriginY,
    moduleSizeMm,
    plate.moduleCornerRoundness,
    sqExp
  );

  // 3. Center Glyph Plate
  let glyphPathD = '';
  if (glyph.enabled && qr.cutoutBounds.halfSizeModules > 0) {
    const cxMm = qrOriginX + qr.cutoutBounds.cx * moduleSizeMm;
    const cyMm = qrOriginY + qr.cutoutBounds.cy * moduleSizeMm;
    const cutoutHalfMm = qr.cutoutBounds.halfSizeModules * moduleSizeMm;

    // Leave at least 0.6 module quiet breathing room around glyph plate inside cleared cutout
    const plateOuterHalfMm = Math.max(0.5, cutoutHalfMm - moduleSizeMm * 0.55);

    const glyphSubpaths: string[] = [];

    let iconZoneHalfMm = plateOuterHalfMm * (1 - glyph.innerPadding);

    if (glyph.showFrameRing) {
      const ringThickness = Math.max(0.8, plateOuterHalfMm * 0.13);
      glyphSubpaths.push(
        buildShapeRingPath(
          cxMm,
          cyMm,
          plateOuterHalfMm,
          ringThickness,
          qr.cutoutBounds.shape,
          sqExp
        )
      );
      // Keep inner icon strictly inside the inner edge of the frame ring so paths never overlap!
      const maxInnerHalf = plateOuterHalfMm - ringThickness - Math.max(0.5, plateOuterHalfMm * 0.1);
      iconZoneHalfMm = Math.max(0.5, Math.min(iconZoneHalfMm, maxInnerHalf));
    }

    const rawGlyphPaths = resolveGlyphPaths(
      glyph.glyphId,
      glyph.monogramText,
      glyph.customSvgPath
    );

    const iconSizeMm = iconZoneHalfMm * 2;
    const baseScale = iconSizeMm / 100;
    const baseTx = cxMm - iconZoneHalfMm;
    const baseTy = cyMm - iconZoneHalfMm;

    const trimmedLabel = labelText.trim();
    if (trimmedLabel.length > 0) {
      // Split inner box vertically: upper 62% for the centered glyph, lower 28% for the network name label
      const glyphScaleFactor = 0.62;
      const gScale = baseScale * glyphScaleFactor;
      const gWidthMm = iconSizeMm * glyphScaleFactor;
      const gTx = cxMm - gWidthMm / 2;
      const gTy = baseTy + iconSizeMm * 0.02;

      for (const rawD of rawGlyphPaths) {
        const transformed = transformSvgPath(rawD, gScale, gTx, gTy);
        if (transformed) {
          glyphSubpaths.push(transformed);
        }
      }

      const labelRawPaths = buildVectorLabelPaths(trimmedLabel, 2, 70, 96, 28);
      for (const rawD of labelRawPaths) {
        const transformed = transformSvgPath(rawD, baseScale, baseTx, baseTy);
        if (transformed) {
          glyphSubpaths.push(transformed);
        }
      }
    } else {
      for (const rawD of rawGlyphPaths) {
        const transformed = transformSvgPath(rawD, baseScale, baseTx, baseTy);
        if (transformed) {
          glyphSubpaths.push(transformed);
        }
      }
    }

    glyphPathD = glyphSubpaths.join(' ');
  }

  // 4. White Plate: either Solid Backing ('layered') or Flush Cutout Inlay ('inlay')
  let whitePathD = whiteBaseSubpaths.join(' ');
  if (plate.exportMode === 'inlay') {
    const inlayParts = [whitePathD];
    if (blackPathD) inlayParts.push(blackPathD);
    if (glyphPathD) inlayParts.push(glyphPathD);
    whitePathD = inlayParts.join(' ');
  }

  const whiteSvg = wrapSinglePlateSvg('White_Plate', widthMm, heightMm, whitePathD, '#f8fafc');
  const blackSvg = wrapSinglePlateSvg('Black_Plate', widthMm, heightMm, blackPathD, '#0f172a');
  const glyphSvg = wrapSinglePlateSvg('Glyph_Plate', widthMm, heightMm, glyphPathD, '#2563eb');

  const w = fmt(widthMm);
  const h = fmt(heightMm);
  const combinedLayeredSvg = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!-- Combined Multi-Object SVG for Blender: Imports as 3 aligned Curve objects (White_Plate, Black_Plate, Glyph_Plate) -->`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`,
    whitePathD
      ? `  <path id="White_Plate" fill="#f8fafc" fill-rule="evenodd" d="${whitePathD}" />`
      : '',
    blackPathD
      ? `  <path id="Black_Plate" fill="#0f172a" fill-rule="evenodd" d="${blackPathD}" />`
      : '',
    glyphPathD
      ? `  <path id="Glyph_Plate" fill="#2563eb" fill-rule="evenodd" d="${glyphPathD}" />`
      : '',
    `</svg>`,
    '',
  ]
    .filter(Boolean)
    .join('\n');

  const isLayered = plate.exportMode === 'layered';
  const blenderHelperPy = [
    `# Blender 4.x Python Helper — Paste into Blender's Scripting tab after importing qr-all-plates-layered.svg`,
    `# Extrudes White_Plate, Black_Plate, and Glyph_Plate into 3D printable solid plates (in meters / mm).`,
    `import bpy`,
    ``,
    `# Plate heights in millimeters:`,
    `WHITE_HEIGHT_MM = 2.0`,
    `BLACK_HEIGHT_MM = ${isLayered ? '0.6' : '2.0'}`,
    `GLYPH_HEIGHT_MM = ${isLayered ? '0.8' : '2.0'}`,
    `LAYERED_STACK = ${isLayered ? 'True' : 'False'}`,
    ``,
    `def setup_plate(prefix: str, height_mm: float, z_offset_mm: float):`,
    `    for obj in bpy.context.scene.objects:`,
    `        if obj.type == 'CURVE' and obj.name.startswith(prefix):`,
    `            curve = obj.data`,
    `            curve.dimensions = '2D'`,
    `            curve.fill_mode = 'BOTH'`,
    `            # Blender Curve extrude extends symmetrically (+h/2 and -h/2), so extrude = height / 2`,
    `            ext_m = (height_mm / 1000.0) / 2.0`,
    `            curve.extrude = ext_m`,
    `            obj.location.z = (z_offset_mm / 1000.0) + ext_m`,
    ``,
    `setup_plate("White_Plate", WHITE_HEIGHT_MM, 0.0)`,
    `setup_plate("Black_Plate", BLACK_HEIGHT_MM, WHITE_HEIGHT_MM if LAYERED_STACK else 0.0)`,
    `setup_plate("Glyph_Plate", GLYPH_HEIGHT_MM, WHITE_HEIGHT_MM if LAYERED_STACK else 0.0)`,
    `print("QR 3D plates extruded successfully!")`,
    '',
  ].join('\n');

  return {
    widthMm,
    heightMm,
    whitePathD,
    blackPathD,
    glyphPathD,
    whiteSvg,
    blackSvg,
    glyphSvg,
    combinedLayeredSvg,
    blenderHelperPy,
  };
}
