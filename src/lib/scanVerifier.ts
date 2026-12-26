import jsQR from 'jsqr';
import type { PlateSvgBundle } from './svgPlates';

export interface ScanVerificationResult {
  passesDarkGlyph: boolean;
  passesLightGlyph: boolean;
  passesAll: boolean;
  decodedText: string | null;
}

function renderAndDecode(
  bundle: PlateSvgBundle,
  glyphFillColor: string
): string | null {
  if (typeof document === 'undefined' || typeof Path2D === 'undefined') {
    return null;
  }

  const canvasSize = 420;
  const paddingPx = 24;
  const canvas = document.createElement('canvas');
  canvas.width = canvasSize;
  canvas.height = canvasSize;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // High-contrast backdrop around plaque so scanner sees realistic background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasSize, canvasSize);

  const maxDim = Math.max(bundle.widthMm, bundle.heightMm);
  const scale = (canvasSize - paddingPx * 2) / maxDim;
  const offsetX = (canvasSize - bundle.widthMm * scale) / 2;
  const offsetY = (canvasSize - bundle.heightMm * scale) / 2;

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  if (bundle.whitePathD) {
    ctx.fillStyle = '#ffffff';
    ctx.fill(new Path2D(bundle.whitePathD), 'evenodd');
  }

  if (bundle.blackPathD) {
    ctx.fillStyle = '#000000';
    ctx.fill(new Path2D(bundle.blackPathD), 'evenodd');
  }

  if (bundle.glyphPathD) {
    ctx.fillStyle = glyphFillColor;
    ctx.fill(new Path2D(bundle.glyphPathD), 'evenodd');
  }

  ctx.restore();

  const imageData = ctx.getImageData(0, 0, canvasSize, canvasSize);
  const result = jsQR(imageData.data, canvasSize, canvasSize, {
    inversionAttempts: 'dontInvert',
  });

  return result ? result.data : null;
}

/**
 * Empirically verifies that the generated vector plates decode back to `expectedPayload`
 * whether the center glyph plate is printed in dark filament or light/colored filament.
 */
export function verifyPlatesScannable(
  bundle: PlateSvgBundle,
  expectedPayload: string
): ScanVerificationResult {
  const darkDecoded = renderAndDecode(bundle, '#000000');
  const lightDecoded = renderAndDecode(bundle, '#ffffff');

  const passesDarkGlyph = darkDecoded === expectedPayload;
  const passesLightGlyph = lightDecoded === expectedPayload;

  return {
    passesDarkGlyph,
    passesLightGlyph,
    passesAll: passesDarkGlyph && passesLightGlyph,
    decodedText: darkDecoded ?? lightDecoded,
  };
}
