export type ContentTab = 'text' | 'wifi';

export type TextSubMode = 'url' | 'plain';

export type WifiEncryption = 'WPA' | 'WEP' | 'nopass';

export interface WifiConfig {
  ssid: string;
  encryption: WifiEncryption;
  password: string;
  hidden: boolean;
}

export type ErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

export type CutoutShape = 'rounded' | 'square' | 'circle';

export type PlateExportMode = 'layered' | 'inlay';

export type MountingFeature = 'none' | 'keychain-tl' | 'top-tab' | 'two-holes';

export type VariancePattern = 'random' | 'noise' | 'radial' | 'diagonal';

export interface Variance3DSettings {
  enabled: boolean;
  pattern: VariancePattern;
  seed: number;
  /** Solid white base thickness in mm */
  whiteBaseHeightMm: number;
  /** Mean extrusion height of black QR blocks above base in mm */
  blackBaseHeightMm: number;
  /** Mean extrusion height of center glyph plate above base in mm */
  glyphBaseHeightMm: number;
  /** Peak-to-center height variation (+/- mm) across individual blocks */
  heightVarianceMm: number;
  /** Maximum random top-face tilt angle in degrees (0..22 deg) */
  maxTiltDegrees: number;
  /** Spatial frequency / scale for noise, radial, and diagonal wave patterns */
  patternScale: number;
  /** Subtle groove gap between adjacent 3D blocks in mm (0.01 = seamless manifold, 0.2 = visible mosaic grout line) */
  tileGapMm: number;
  /** Also tessellate white QR background modules into textured mosaic blocks on top of the white base */
  textureWhiteBlocks: boolean;
  /** Keep the three 7x7 corner finder patterns flat & uniform for crisp framing */
  keepFindersFlat: boolean;
}

export interface GlyphDefinition {
  id: string;
  name: string;
  category: 'connectivity' | 'web' | 'places' | 'symbols' | 'monogram';
  /** Normalized 0..100 coordinate space. All paths are closed filled contours (no strokes) for Blender 2D curve compatibility. */
  paths: string[];
}

export interface GlyphSettings {
  enabled: boolean;
  glyphId: string;
  monogramText: string;
  customSvgPath: string;
  /** Diameter / width of center glyph cutout expressed as fraction of QR matrix width (0.08 .. 0.42) */
  sizeRatio: number;
  shape: CutoutShape;
  /** Extra padding around glyph graphic inside the cleared zone (0.05 .. 0.35) */
  innerPadding: number;
  /** Optional raised border ring on the glyph plate */
  showFrameRing: boolean;
  /** Automatically clamp glyph size so Reed-Solomon safety quota is never exceeded */
  autoClampToQuota: boolean;
  /** Target max fraction of Reed-Solomon capacity allowed (e.g. 0.75 = 75% max RS usage, leaving 25% real-world scan margin) */
  safetyFactor: number;
  /** Display the Wi-Fi network name (SSID) as closed 3D-printable vector paths beneath the center glyph */
  showNetworkLabel: boolean;
  /** Optional custom label text beneath the glyph (defaults to Wi-Fi SSID on the Wi-Fi tab) */
  customLabelText: string;
}

export interface PlateSettings {
  /** Total outer physical width/height of the white base plate in millimeters */
  plateSizeMm: number;
  /** Quiet zone border around the QR grid in module units (ISO recommends >= 4; 3D prints often use 3-4) */
  quietZoneModules: number;
  /** Outer plaque corner radius / squircle shoulder in millimeters */
  cornerRadiusMm: number;
  /** Module corner fillet fraction (0 = sharp orthogonal, up to 0.50 = full squircle module) */
  moduleCornerRoundness: number;
  /** Continuous-curvature Lamé superellipse / squircle exponent n (e.g. 4.0 = classic squircle, 5.0 = Apple G2 continuity) */
  squircleExponent: number;
  /** Layered (solid white backing plate) vs Flush Inlay (white plate has cutouts for black & glyph plates) */
  exportMode: PlateExportMode;
  /** Optional keychain / mounting hole cut through the white base plate */
  mounting: MountingFeature;
  /** Include ready-to-run Blender Python script in ZIP bundle */
  includeBlenderScript: boolean;
}

export interface BlockDamageInfo {
  blockIndex: number;
  totalCodewords: number;
  dataCodewords: number;
  ecCodewords: number;
  maxCorrectableErrors: number;
  occludedCodewords: number;
  usageRatio: number;
}

export interface QrQuotaReport {
  version: number;
  matrixSize: number;
  ecLevel: ErrorCorrectionLevel;
  totalModules: number;
  functionModules: number;
  dataAndEcModules: number;
  occludedDataModules: number;
  occludedAlignmentModules: number;
  touchesCriticalFunctionPattern: boolean;
  totalCodewords: number;
  totalEcCodewords: number;
  totalBlocks: number;
  maxCorrectablePerBlock: number;
  /** Worst-case occluded codewords in any single Reed-Solomon block */
  worstBlockOccludedCodewords: number;
  /** Total occluded codewords across all blocks */
  totalOccludedCodewords: number;
  /** Exact mathematical RS usage ratio (1.0 = 100% of max theoretical RS capacity in worst block) */
  theoreticalUsageRatio: number;
  /** Usage ratio relative to user's configured safety budget (1.0 = at safe limit) */
  safeBudgetUsageRatio: number;
  isWithinTheoreticalLimit: boolean;
  isWithinSafeLimit: boolean;
  blocks: BlockDamageInfo[];
}

export interface GeneratedQrState {
  payload: string;
  version: number;
  matrixSize: number;
  /** Active dark QR modules AFTER removing center glyph cutout */
  activeGrid: boolean[][];
  /** Original dark QR modules before cutout */
  rawGrid: boolean[][];
  /** Function pattern mask */
  reservedGrid: boolean[][];
  /** Cutout mask (true where module is cleared for center glyph) */
  cutoutGrid: boolean[][];
  /** Exact cutout bounding parameters in module units relative to QR grid (0..matrixSize) */
  cutoutBounds: {
    cx: number;
    cy: number;
    halfSizeModules: number;
    shape: CutoutShape;
  };
  quota: QrQuotaReport;
}
