import QRCode from 'qrcode';
import { isInsideSquircleRegion } from './squircle';
import type {
  BlockDamageInfo,
  CutoutShape,
  ErrorCorrectionLevel,
  GeneratedQrState,
  GlyphSettings,
  QrQuotaReport,
  WifiConfig,
} from '../types';

/**
 * Exact ISO/IEC 18004 Table 9: Number of Reed-Solomon blocks for Versions 1..40 across L, M, Q, H
 */
const EC_BLOCKS_TABLE: readonly number[] = [
  // L  M  Q  H
  1, 1, 1, 1,
  1, 1, 1, 1,
  1, 1, 2, 2,
  1, 2, 2, 4,
  1, 2, 4, 4,
  2, 4, 4, 4,
  2, 4, 6, 5,
  2, 4, 6, 6,
  2, 5, 8, 8,
  4, 5, 8, 8,
  4, 5, 8, 11,
  4, 8, 10, 11,
  4, 9, 12, 16,
  4, 9, 16, 16,
  6, 10, 12, 18,
  6, 10, 17, 16,
  6, 11, 16, 19,
  6, 13, 18, 21,
  7, 14, 21, 25,
  8, 16, 20, 25,
  8, 17, 23, 25,
  9, 17, 23, 34,
  9, 18, 25, 30,
  10, 20, 27, 32,
  12, 21, 29, 35,
  12, 23, 34, 37,
  12, 25, 34, 40,
  13, 26, 35, 42,
  14, 28, 38, 45,
  15, 29, 40, 48,
  16, 31, 43, 51,
  17, 33, 45, 54,
  18, 35, 48, 57,
  19, 37, 51, 60,
  19, 38, 53, 63,
  20, 40, 56, 66,
  21, 43, 59, 70,
  22, 45, 62, 74,
  24, 47, 65, 77,
  25, 49, 68, 81,
];

/**
 * Exact ISO/IEC 18004 Table 9: Total Error Correction Codewords for Versions 1..40 across L, M, Q, H
 */
const EC_CODEWORDS_TABLE: readonly number[] = [
  // L   M    Q     H
  7, 10, 13, 17,
  10, 16, 22, 28,
  15, 26, 36, 44,
  20, 36, 52, 64,
  26, 48, 72, 88,
  36, 64, 96, 112,
  40, 72, 108, 130,
  48, 88, 132, 156,
  60, 110, 160, 192,
  72, 130, 192, 224,
  80, 150, 224, 264,
  96, 176, 260, 308,
  104, 198, 288, 352,
  120, 216, 320, 384,
  132, 240, 360, 432,
  144, 280, 408, 480,
  168, 308, 448, 532,
  180, 338, 504, 588,
  196, 364, 546, 650,
  224, 416, 600, 700,
  224, 442, 644, 750,
  252, 476, 690, 816,
  270, 504, 750, 900,
  300, 560, 810, 960,
  312, 588, 870, 1050,
  336, 644, 952, 1110,
  360, 700, 1020, 1200,
  390, 728, 1050, 1260,
  420, 784, 1140, 1350,
  450, 812, 1200, 1440,
  480, 868, 1290, 1530,
  510, 924, 1350, 1620,
  540, 980, 1440, 1710,
  570, 1036, 1530, 1800,
  570, 1064, 1590, 1890,
  600, 1120, 1680, 1980,
  630, 1204, 1770, 2100,
  660, 1260, 1860, 2220,
  720, 1316, 1950, 2310,
  750, 1372, 2040, 2430,
];

function ecLevelIndex(level: ErrorCorrectionLevel): number {
  switch (level) {
    case 'L':
      return 0;
    case 'M':
      return 1;
    case 'Q':
      return 2;
    case 'H':
      return 3;
  }
}

/**
 * ISO/IEC 18004 Table 9 misdecode protection reserve p (reserved parity codewords on small symbols)
 */
function getMisdecodeReserveP(version: number, level: ErrorCorrectionLevel): number {
  if (version === 1 && level === 'L') return 3;
  if ((version === 1 && level === 'M') || (version === 2 && level === 'L')) return 2;
  if (
    (version === 1 && level === 'Q') ||
    (version === 1 && level === 'H') ||
    (version === 3 && level === 'L')
  ) {
    return 1;
  }
  return 0;
}

/**
 * Escapes special characters in Wi-Fi QR fields per ZXing / WPA supplicant QR specification.
 */
function escapeWifiField(value: string): string {
  return value.replace(/([\\;,":])/g, '\\$1');
}

export function buildWifiPayload(config: WifiConfig): string {
  const ssid = escapeWifiField(config.ssid.trim() || 'MyNetwork');
  const enc = config.encryption;
  const parts = [`WIFI:T:${enc}`, `S:${ssid}`];
  if (enc !== 'nopass' && config.password.length > 0) {
    parts.push(`P:${escapeWifiField(config.password)}`);
  }
  if (config.hidden) {
    parts.push('H:true');
  }
  return `${parts.join(';')};;`;
}

/**
 * Checks whether module (row, col) is a critical non-recoverable function pattern:
 * - Finder patterns + separators + format info around TL, TR, BL
 * - Timing lines (row 6 or col 6)
 * - Version info blocks (version >= 7)
 */
function isCriticalFunctionModule(row: number, col: number, size: number, version: number): boolean {
  // Top-left finder + separator + format info
  if (row < 9 && col < 9) return true;
  // Top-right finder + separator + format info
  if (row < 9 && col >= size - 8) return true;
  // Bottom-left finder + separator + format info + dark module
  if (row >= size - 8 && col < 9) return true;
  // Timing patterns
  if (row === 6 || col === 6) return true;
  // Version information (V7+)
  if (version >= 7) {
    if (row < 6 && col >= size - 11) return true;
    if (col < 6 && row >= size - 11) return true;
  }
  return false;
}

/**
 * Tests whether a module cell `[col, col+1] x [row, row+1]` intersects the center glyph cutout region.
 * If ANY corner or center of the module overlaps the cutout, we clear it cleanly and count it as occluded.
 */
function isModuleInsideCutout(
  row: number,
  col: number,
  matrixSize: number,
  halfSizeModules: number,
  shape: CutoutShape
): boolean {
  if (halfSizeModules <= 0) return false;

  const cx = matrixSize / 2;
  const cy = matrixSize / 2;

  // Closest point in module square [col, col+1] x [row, row+1] to center (cx, cy)
  const closestX = Math.max(col, Math.min(cx, col + 1));
  const closestY = Math.max(row, Math.min(cy, row + 1));
  const dx = Math.abs(closestX - cx);
  const dy = Math.abs(closestY - cy);

  // Small epsilon so exact integer half-widths snap cleanly to grid lines
  const h = halfSizeModules - 1e-6;
  if (h <= 0) return false;

  if (shape === 'square') {
    return dx < h && dy < h;
  }

  if (shape === 'circle') {
    return dx * dx + dy * dy < h * h;
  }

  // G2 Squircle (continuous-curvature superellipse corner ratio = 0.72)
  return isInsideSquircleRegion(dx, dy, h, 0.72, 4.0);
}

interface CodewordBlockRef {
  blockIndex: number;
  inBlockCodewordIndex: number;
}

/**
 * Builds the exact mapping from each non-reserved module `(row, col)` to its
 * Reed-Solomon block and codeword index per ISO/IEC 18004 bit placement & block interleaving.
 */
function buildModuleToBlockMap(
  size: number,
  version: number,
  ecLevel: ErrorCorrectionLevel,
  isReservedFn: (row: number, col: number) => boolean
): {
  moduleMap: (CodewordBlockRef | null)[][];
  totalCodewords: number;
  totalEcCodewords: number;
  totalBlocks: number;
  blockTotals: number[];
  blockDataCounts: number[];
  ecCountPerBlock: number;
  maxCorrectablePerBlock: number;
} {
  // Count total non-reserved modules to determine exact totalCodewords = floor(nonReserved / 8)
  let nonReservedCount = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isReservedFn(r, c)) nonReservedCount++;
    }
  }

  const totalCodewords = Math.floor(nonReservedCount / 8);
  const tableIdx = (version - 1) * 4 + ecLevelIndex(ecLevel);
  const totalBlocks = EC_BLOCKS_TABLE[tableIdx];
  const totalEcCodewords = EC_CODEWORDS_TABLE[tableIdx];
  const dataTotalCodewords = totalCodewords - totalEcCodewords;

  const blocksInGroup2 = totalCodewords % totalBlocks;
  const blocksInGroup1 = totalBlocks - blocksInGroup2;
  const totalCodewordsInGroup1 = Math.floor(totalCodewords / totalBlocks);
  const dataCodewordsInGroup1 = Math.floor(dataTotalCodewords / totalBlocks);
  const dataCodewordsInGroup2 = dataCodewordsInGroup1 + 1;
  const ecCountPerBlock = totalCodewordsInGroup1 - dataCodewordsInGroup1;

  const reserveP = getMisdecodeReserveP(version, ecLevel);
  const maxCorrectablePerBlock = Math.floor((ecCountPerBlock - reserveP) / 2);

  const blockDataCounts: number[] = [];
  const blockTotals: number[] = [];
  for (let b = 0; b < totalBlocks; b++) {
    const dCount = b < blocksInGroup1 ? dataCodewordsInGroup1 : dataCodewordsInGroup2;
    blockDataCounts.push(dCount);
    blockTotals.push(dCount + ecCountPerBlock);
  }

  // Build interleaved stream byteIndex -> (blockIndex, inBlockCodewordIndex)
  const streamToBlock: CodewordBlockRef[] = new Array(totalCodewords);
  let streamIdx = 0;
  const maxDataSize = blocksInGroup2 > 0 ? dataCodewordsInGroup2 : dataCodewordsInGroup1;

  for (let i = 0; i < maxDataSize; i++) {
    for (let b = 0; b < totalBlocks; b++) {
      if (i < blockDataCounts[b]) {
        streamToBlock[streamIdx++] = { blockIndex: b, inBlockCodewordIndex: i };
      }
    }
  }

  for (let i = 0; i < ecCountPerBlock; i++) {
    for (let b = 0; b < totalBlocks; b++) {
      streamToBlock[streamIdx++] = {
        blockIndex: b,
        inBlockCodewordIndex: blockDataCounts[b] + i,
      };
    }
  }

  // Trace exact ISO 18004 two-column upward/downward zigzag
  const moduleMap: (CodewordBlockRef | null)[][] = Array.from({ length: size }, () =>
    new Array<CodewordBlockRef | null>(size).fill(null)
  );

  let inc = -1;
  let row = size - 1;
  let bitIndex = 7;
  let byteIndex = 0;

  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;

    while (true) {
      for (let c = 0; c < 2; c++) {
        const targetCol = col - c;
        if (!isReservedFn(row, targetCol)) {
          if (byteIndex < totalCodewords) {
            moduleMap[row][targetCol] = streamToBlock[byteIndex];
          }
          bitIndex--;
          if (bitIndex === -1) {
            byteIndex++;
            bitIndex = 7;
          }
        }
      }

      row += inc;
      if (row < 0 || row >= size) {
        row -= inc;
        inc = -inc;
        break;
      }
    }
  }

  return {
    moduleMap,
    totalCodewords,
    totalEcCodewords,
    totalBlocks,
    blockTotals,
    blockDataCounts,
    ecCountPerBlock,
    maxCorrectablePerBlock,
  };
}

function evaluateCutoutQuota(
  size: number,
  version: number,
  ecLevel: ErrorCorrectionLevel,
  halfSizeModules: number,
  shape: CutoutShape,
  safetyFactor: number,
  reservedGrid: boolean[][],
  mapping: ReturnType<typeof buildModuleToBlockMap>
): { quota: QrQuotaReport; cutoutGrid: boolean[][] } {
  const cutoutGrid: boolean[][] = Array.from({ length: size }, () =>
    new Array<boolean>(size).fill(false)
  );

  const damagedSets: Set<number>[] = Array.from(
    { length: mapping.totalBlocks },
    () => new Set<number>()
  );

  let functionModules = 0;
  let occludedDataModules = 0;
  let occludedAlignmentModules = 0;
  let touchesCriticalFunctionPattern = false;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const isRes = reservedGrid[r][c];
      if (isRes) functionModules++;

      const inCutout = isModuleInsideCutout(r, c, size, halfSizeModules, shape);
      if (!inCutout) continue;

      cutoutGrid[r][c] = true;

      if (isRes) {
        if (isCriticalFunctionModule(r, c, size, version)) {
          touchesCriticalFunctionPattern = true;
        } else {
          occludedAlignmentModules++;
        }
      } else {
        occludedDataModules++;
        const ref = mapping.moduleMap[r][c];
        if (ref) {
          damagedSets[ref.blockIndex].add(ref.inBlockCodewordIndex);
        }
      }
    }
  }

  const blocks: BlockDamageInfo[] = [];
  let worstBlockOccludedCodewords = 0;
  let totalOccludedCodewords = 0;

  for (let b = 0; b < mapping.totalBlocks; b++) {
    const occluded = damagedSets[b].size;
    totalOccludedCodewords += occluded;
    if (occluded > worstBlockOccludedCodewords) {
      worstBlockOccludedCodewords = occluded;
    }
    const maxCorr = mapping.maxCorrectablePerBlock;
    blocks.push({
      blockIndex: b,
      totalCodewords: mapping.blockTotals[b],
      dataCodewords: mapping.blockDataCounts[b],
      ecCodewords: mapping.ecCountPerBlock,
      maxCorrectableErrors: maxCorr,
      occludedCodewords: occluded,
      usageRatio: maxCorr > 0 ? occluded / maxCorr : occluded > 0 ? Infinity : 0,
    });
  }

  const maxCorr = mapping.maxCorrectablePerBlock;
  const theoreticalUsageRatio =
    maxCorr > 0
      ? worstBlockOccludedCodewords / maxCorr
      : worstBlockOccludedCodewords > 0
        ? 1.5
        : 0;

  const allowedSafeErrors = Math.max(1, Math.floor(maxCorr * safetyFactor));
  const safeBudgetUsageRatio =
    maxCorr > 0 ? worstBlockOccludedCodewords / allowedSafeErrors : theoreticalUsageRatio;

  const isWithinTheoreticalLimit =
    !touchesCriticalFunctionPattern && worstBlockOccludedCodewords <= maxCorr;
  const isWithinSafeLimit =
    !touchesCriticalFunctionPattern && worstBlockOccludedCodewords <= allowedSafeErrors;

  const totalModules = size * size;
  const quota: QrQuotaReport = {
    version,
    matrixSize: size,
    ecLevel,
    totalModules,
    functionModules,
    dataAndEcModules: totalModules - functionModules,
    occludedDataModules,
    occludedAlignmentModules,
    touchesCriticalFunctionPattern,
    totalCodewords: mapping.totalCodewords,
    totalEcCodewords: mapping.totalEcCodewords,
    totalBlocks: mapping.totalBlocks,
    maxCorrectablePerBlock: maxCorr,
    worstBlockOccludedCodewords,
    totalOccludedCodewords,
    theoreticalUsageRatio,
    safeBudgetUsageRatio,
    isWithinTheoreticalLimit,
    isWithinSafeLimit,
    blocks,
  };

  return { quota, cutoutGrid };
}

/**
 * Generates the QR matrix, applies center glyph cutout (auto-clamping to error-correction
 * redundancy quota if enabled), and returns full per-block Reed-Solomon redundancy telemetry.
 */
export function generateQrWithQuota(
  payload: string,
  ecLevel: ErrorCorrectionLevel,
  minVersion: number,
  glyph: GlyphSettings
): GeneratedQrState {
  const effectivePayload = payload.length > 0 ? payload : 'https://example.com';

  // First pass to discover minimum version required for payload
  const baseQr = QRCode.create(effectivePayload, {
    errorCorrectionLevel: ecLevel,
  });

  // When a center glyph is enabled and minVersion is 0 (Auto), ensure at least Version 3 (29x29)
  // so there is a wide, scan-friendly corridor between the three corner finder patterns.
  const autoMin = glyph.enabled ? 3 : 1;
  const targetVersion = Math.min(
    40,
    Math.max(baseQr.version, minVersion > 0 ? minVersion : autoMin)
  );

  const qr =
    targetVersion === baseQr.version
      ? baseQr
      : QRCode.create(effectivePayload, {
          errorCorrectionLevel: ecLevel,
          version: targetVersion,
        });

  const size = qr.modules.size;
  const version = qr.version;

  const rawGrid: boolean[][] = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (__, c) => qr.modules.get(r, c) === 1)
  );

  const reservedGrid: boolean[][] = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (__, c) => qr.modules.isReserved(r, c) === 1)
  );

  const mapping = buildModuleToBlockMap(
    size,
    version,
    ecLevel,
    (r, c) => reservedGrid[r][c]
  );

  let requestedHalfModules = glyph.enabled ? (glyph.sizeRatio * size) / 2 : 0;

  // Snap half-size to clean 0.5-module steps aligned with matrix parity so center cutout sits symmetrically on module grid!
  const snapHalfToGrid = (halfVal: number): number => {
    if (halfVal <= 0) return 0;
    // Full width in integer modules with same parity as `size` keeps left & right margins strictly equal!
    const rawDiameter = Math.round(halfVal * 2);
    const parityAdjusted =
      rawDiameter % 2 === size % 2
        ? rawDiameter
        : rawDiameter > 1
          ? rawDiameter - 1
          : rawDiameter + 1;
    return Math.max(0, parityAdjusted / 2);
  };

  requestedHalfModules = snapHalfToGrid(requestedHalfModules);

  let evalResult = evaluateCutoutQuota(
    size,
    version,
    ecLevel,
    requestedHalfModules,
    glyph.shape,
    glyph.safetyFactor,
    reservedGrid,
    mapping
  );

  // If autoClampToQuota is enabled, step down by 1 module on each side (2 modules diameter)
  // until strictly within the safe Reed-Solomon redundancy quota and clear of critical patterns.
  if (glyph.enabled && glyph.autoClampToQuota && !evalResult.quota.isWithinSafeLimit) {
    let candidateHalf = requestedHalfModules;
    while (candidateHalf > 0) {
      candidateHalf = Math.max(0, candidateHalf - 1);
      const attempt = evaluateCutoutQuota(
        size,
        version,
        ecLevel,
        candidateHalf,
        glyph.shape,
        glyph.safetyFactor,
        reservedGrid,
        mapping
      );
      evalResult = attempt;
      if (attempt.quota.isWithinSafeLimit) {
        requestedHalfModules = candidateHalf;
        break;
      }
      requestedHalfModules = candidateHalf;
    }
  }

  const activeGrid: boolean[][] = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (__, c) => rawGrid[r][c] && !evalResult.cutoutGrid[r][c])
  );

  return {
    payload: effectivePayload,
    version,
    matrixSize: size,
    activeGrid,
    rawGrid,
    reservedGrid,
    cutoutGrid: evalResult.cutoutGrid,
    cutoutBounds: {
      cx: size / 2,
      cy: size / 2,
      halfSizeModules: requestedHalfModules,
      shape: glyph.shape,
    },
    quota: evalResult.quota,
  };
}
