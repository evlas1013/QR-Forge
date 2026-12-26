import React, { useMemo, useState } from 'react';
import {
  Box,
  Check,
  Copy,
  Cuboid,
  Dices,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  Layers,
  Link2,
  QrCode,
  Shield,
  Sliders,
  Sparkles,
  Wand2,
  Wifi,
} from 'lucide-react';
import type {
  ContentTab,
  CutoutShape,
  ErrorCorrectionLevel,
  GlyphSettings,
  MountingFeature,
  PlateExportMode,
  PlateSettings,
  TextSubMode,
  Variance3DSettings,
  VariancePattern,
  WifiConfig,
  WifiEncryption,
} from './types';
import { buildWifiPayload, generateQrWithQuota } from './lib/qrEngine';
import { buildMonogramPaths, GLYPH_LIBRARY } from './lib/glyphs';
import { buildSvgPlates } from './lib/svgPlates';
import { build3DPlates } from './lib/mesh3dGenerator';
import { verifyPlatesScannable } from './lib/scanVerifier';
import {
  downloadBambuStlZip,
  downloadBlenderZipBundle,
  downloadCombinedObj,
  downloadCombinedStl,
  downloadMeshStl,
  downloadTextFile,
} from './lib/download';
import { PlatePreview, type PreviewViewMode } from './components/PlatePreview';
import { Plate3DPreview } from './components/Plate3DPreview';
import { QuotaMeter } from './components/QuotaMeter';

type InspectorMode = '3d' | '3d-white' | '3d-black' | '3d-glyph' | PreviewViewMode;

export const App: React.FC = () => {
  // Primary tabs: Text/Links vs Wi-Fi Network
  const [activeTab, setActiveTab] = useState<ContentTab>('text');
  const [textSubMode, setTextSubMode] = useState<TextSubMode>('url');
  const [urlInput, setUrlInput] = useState<string>('https://nicksalve.com');
  const [plainTextInput, setPlainTextInput] = useState<string>(
    'Scan to visit Nick Salve — 3D printed QR plaque'
  );

  const [wifiConfig, setWifiConfig] = useState<WifiConfig>({
    ssid: 'Studio_5GHz',
    encryption: 'WPA',
    password: 'correct-horse-battery',
    hidden: false,
  });
  const [showWifiPassword, setShowWifiPassword] = useState<boolean>(false);

  // QR Encoding settings
  const [ecLevel, setEcLevel] = useState<ErrorCorrectionLevel>('H');
  const [minVersion, setMinVersion] = useState<number>(0);

  // Center Glyph settings
  const [glyphSettings, setGlyphSettings] = useState<GlyphSettings>({
    enabled: true,
    glyphId: 'link',
    monogramText: 'NS',
    customSvgPath: '',
    sizeRatio: 0.26,
    shape: 'rounded',
    innerPadding: 0.14,
    showFrameRing: true,
    autoClampToQuota: true,
    safetyFactor: 0.75,
    showNetworkLabel: true,
    customLabelText: '',
  });

  // Sculptural 3D Texture & Variance settings
  const [variance3D, setVariance3D] = useState<Variance3DSettings>({
    enabled: true,
    pattern: 'noise',
    seed: 4219,
    whiteBaseHeightMm: 2.0,
    blackBaseHeightMm: 1.0,
    glyphBaseHeightMm: 1.2,
    heightVarianceMm: 0.45,
    maxTiltDegrees: 11,
    patternScale: 1.0,
    tileGapMm: 0.08,
    textureWhiteBlocks: false,
    keepFindersFlat: false,
  });

  // Physical 3D Printing & Blender Plate settings
  const [plateSettings, setPlateSettings] = useState<PlateSettings>({
    plateSizeMm: 85,
    quietZoneModules: 3,
    cornerRadiusMm: 10,
    moduleCornerRoundness: 0.22,
    squircleExponent: 4.0,
    exportMode: 'layered',
    mounting: 'none',
    includeBlenderScript: true,
  });

  // Live Filament Preview & View Controls
  const [inspectorMode, setInspectorMode] = useState<InspectorMode>('3d');
  const [whiteFilament, setWhiteFilament] = useState<string>('#f1f5f9');
  const [blackFilament, setBlackFilament] = useState<string>('#111827');
  const [glyphFilament, setGlyphFilament] = useState<string>('#3b82f6');
  const [copiedPy, setCopiedPy] = useState<boolean>(false);

  const handleSwitchTab = (tab: ContentTab) => {
    setActiveTab(tab);
    if (tab === 'wifi' && glyphSettings.glyphId === 'link') {
      setGlyphSettings((prev) => ({ ...prev, glyphId: 'wifi' }));
    } else if (tab === 'text' && glyphSettings.glyphId === 'wifi') {
      setGlyphSettings((prev) => ({ ...prev, glyphId: 'link' }));
    }
  };

  const payload = useMemo<string>(() => {
    if (activeTab === 'wifi') {
      return buildWifiPayload(wifiConfig);
    }
    if (textSubMode === 'url') {
      return urlInput.trim() || 'https://nicksalve.com';
    }
    return plainTextInput || 'Hello World';
  }, [activeTab, textSubMode, urlInput, plainTextInput, wifiConfig]);

  const qrResult = useMemo(() => {
    try {
      return {
        state: generateQrWithQuota(payload, ecLevel, minVersion, glyphSettings),
        error: null as string | null,
      };
    } catch (err) {
      return {
        state: generateQrWithQuota('https://example.com', 'H', 3, glyphSettings),
        error: err instanceof Error ? err.message : 'Unable to encode QR payload',
      };
    }
  }, [payload, ecLevel, minVersion, glyphSettings]);

  const qrState = qrResult.state;

  const effectiveLabel = useMemo<string>(() => {
    if (!glyphSettings.showNetworkLabel) return '';
    const custom = glyphSettings.customLabelText.trim();
    if (custom.length > 0) return custom;
    if (activeTab === 'wifi') return wifiConfig.ssid.trim();
    return '';
  }, [glyphSettings.showNetworkLabel, glyphSettings.customLabelText, activeTab, wifiConfig.ssid]);

  const svgBundle = useMemo(
    () => buildSvgPlates(qrState, glyphSettings, plateSettings, effectiveLabel),
    [qrState, glyphSettings, plateSettings, effectiveLabel]
  );

  const model3D = useMemo(
    () => build3DPlates(qrState, svgBundle, plateSettings, variance3D),
    [qrState, svgBundle, plateSettings, variance3D]
  );

  const scanVerification = useMemo(
    () => verifyPlatesScannable(svgBundle, qrState.payload),
    [svgBundle, qrState.payload]
  );

  const moduleWidthMm = useMemo(() => {
    const totalMods = qrState.matrixSize + plateSettings.quietZoneModules * 2;
    return plateSettings.plateSizeMm / totalMods;
  }, [qrState.matrixSize, plateSettings.quietZoneModules, plateSettings.plateSizeMm]);

  // Optical shadow check: peak tower height above surrounding white surface vs module width
  const peakReliefAspect = useMemo(() => {
    const peakAboveWhite =
      variance3D.blackBaseHeightMm + (variance3D.enabled ? variance3D.heightVarianceMm : 0);
    return peakAboveWhite / Math.max(0.1, moduleWidthMm);
  }, [variance3D.blackBaseHeightMm, variance3D.enabled, variance3D.heightVarianceMm, moduleWidthMm]);

  const exportSlug = useMemo(() => {
    if (activeTab === 'wifi') {
      const cleanSsid = wifiConfig.ssid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24) || 'wifi';
      return `qr-wifi-${cleanSsid}`;
    }
    const base = (textSubMode === 'url' ? urlInput : plainTextInput)
      .replace(/^https?:\/\//i, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 24);
    return `qr-${base || 'code'}`;
  }, [activeTab, wifiConfig.ssid, textSubMode, urlInput, plainTextInput]);

  const monogramPreviewPaths = useMemo(
    () => buildMonogramPaths(glyphSettings.monogramText),
    [glyphSettings.monogramText]
  );

  const handleCopyPython = async () => {
    await navigator.clipboard.writeText(svgBundle.blenderHelperPy);
    setCopiedPy(true);
    setTimeout(() => setCopiedPy(false), 2000);
  };

  const shuffleSeed = () => {
    setVariance3D((prev) => ({
      ...prev,
      seed: Math.floor(1000 + Math.random() * 90000),
    }));
  };

  const is3DView =
    inspectorMode === '3d' ||
    inspectorMode === '3d-white' ||
    inspectorMode === '3d-black' ||
    inspectorMode === '3d-glyph';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-group">
          <div className="brand-badge">
            <QrCode size={24} />
          </div>
          <div>
            <h1 className="brand-title">QR Forge 3D</h1>
            <p className="brand-subtitle">
              Sculptural Faceted 3D QR Generator • Quota-Safe Center Glyphs • Blender STL / OBJ / SVG Plates
            </p>
          </div>
        </div>

        <div className="header-pills">
          <span className="pill">
            <Box size={14} /> {svgBundle.widthMm.toFixed(0)}×{svgBundle.heightMm.toFixed(0)}×
            {model3D.maxZMm.toFixed(1)} mm
          </span>
          <span
            className={`pill ${
              qrState.quota.isWithinSafeLimit
                ? 'ok'
                : qrState.quota.isWithinTheoreticalLimit
                  ? 'warn'
                  : 'bad'
            }`}
          >
            <Shield size={14} /> RS Budget:{' '}
            {Math.round(qrState.quota.theoreticalUsageRatio * 100)}%
          </span>
          <span className={`pill ${scanVerification.passesAll && peakReliefAspect <= 1.15 ? 'ok' : 'warn'}`}>
            <Sparkles size={14} />{' '}
            {scanVerification.passesAll
              ? peakReliefAspect <= 1.15
                ? 'Scan-Safe 3D Art'
                : 'High Shadow Relief'
              : 'Check Glyph Size'}
          </span>
        </div>
      </header>

      <div className="main-grid">
        {/* LEFT CONFIGURATION COLUMN */}
        <div className="stack">
          {/* 1. CONTENT TABS: TEXT/LINKS vs WI-FI */}
          <section className="card">
            <div className="primary-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'text'}
                className={`tab-btn ${activeTab === 'text' ? 'active' : ''}`}
                onClick={() => handleSwitchTab('text')}
              >
                <Link2 size={17} /> Text &amp; Links
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'wifi'}
                className={`tab-btn ${activeTab === 'wifi' ? 'active' : ''}`}
                onClick={() => handleSwitchTab('wifi')}
              >
                <Wifi size={17} /> Wi-Fi Connection
              </button>
            </div>

            {activeTab === 'text' ? (
              <div>
                <div className="field-label-row" style={{ marginBottom: 12 }}>
                  <div className="segmented">
                    <button
                      type="button"
                      className={`seg-btn ${textSubMode === 'url' ? 'active' : ''}`}
                      onClick={() => setTextSubMode('url')}
                    >
                      Website / Link
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${textSubMode === 'plain' ? 'active' : ''}`}
                      onClick={() => setTextSubMode('plain')}
                    >
                      Plain Text
                    </button>
                  </div>
                  <span className="field-value">{payload.length} chars</span>
                </div>

                {textSubMode === 'url' ? (
                  <div className="field">
                    <label className="field-label" htmlFor="url-input">
                      Destination URL
                    </label>
                    <input
                      id="url-input"
                      type="url"
                      className="text-input"
                      placeholder="https://example.com"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                    />
                    <div className="chip-row">
                      {!/^https?:\/\//i.test(urlInput) && urlInput.trim().length > 0 && (
                        <button
                          type="button"
                          className="chip-btn"
                          onClick={() => setUrlInput(`https://${urlInput.trim()}`)}
                        >
                          + Prepend https://
                        </button>
                      )}
                      <button
                        type="button"
                        className="chip-btn"
                        onClick={() => setUrlInput('https://nicksalve.com')}
                      >
                        nicksalve.com
                      </button>
                      <button
                        type="button"
                        className="chip-btn"
                        onClick={() => setUrlInput('https://github.com')}
                      >
                        GitHub
                      </button>
                      <button
                        type="button"
                        className="chip-btn"
                        onClick={() => setUrlInput('mailto:hello@nicksalve.com')}
                      >
                        Email Link
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="field">
                    <label className="field-label" htmlFor="plain-input">
                      Text Payload
                    </label>
                    <textarea
                      id="plain-input"
                      className="textarea-input"
                      placeholder="Enter any message, contact info, or serial tag..."
                      value={plainTextInput}
                      onChange={(e) => setPlainTextInput(e.target.value)}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div className="row-2">
                  <div className="field">
                    <label className="field-label" htmlFor="wifi-ssid">
                      Network Name (SSID)
                    </label>
                    <input
                      id="wifi-ssid"
                      type="text"
                      className="text-input"
                      placeholder="MyHomeWiFi"
                      value={wifiConfig.ssid}
                      onChange={(e) =>
                        setWifiConfig((prev) => ({ ...prev, ssid: e.target.value }))
                      }
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="wifi-enc">
                      Security Protocol
                    </label>
                    <select
                      id="wifi-enc"
                      className="select-input"
                      value={wifiConfig.encryption}
                      onChange={(e) =>
                        setWifiConfig((prev) => ({
                          ...prev,
                          encryption: e.target.value as WifiEncryption,
                        }))
                      }
                    >
                      <option value="WPA">WPA / WPA2 / WPA3</option>
                      <option value="WEP">WEP (Legacy)</option>
                      <option value="nopass">Open (No Password)</option>
                    </select>
                  </div>
                </div>

                {wifiConfig.encryption !== 'nopass' && (
                  <div className="field">
                    <label className="field-label" htmlFor="wifi-pass">
                      Wi-Fi Password
                    </label>
                    <div style={{ position: 'relative' }}>
                      <input
                        id="wifi-pass"
                        type={showWifiPassword ? 'text' : 'password'}
                        className="text-input"
                        style={{ paddingRight: 42 }}
                        placeholder="Enter network password"
                        value={wifiConfig.password}
                        onChange={(e) =>
                          setWifiConfig((prev) => ({ ...prev, password: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        onClick={() => setShowWifiPassword((s) => !s)}
                        title={showWifiPassword ? 'Hide password' : 'Show password'}
                        style={{
                          position: 'absolute',
                          right: 10,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          color: 'var(--text-secondary)',
                          cursor: 'pointer',
                          padding: 4,
                          display: 'flex',
                        }}
                      >
                        {showWifiPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                )}

                <div className="toggle-row" style={{ marginTop: 8 }}>
                  <div className="toggle-info">
                    <span className="toggle-title">Hidden Network (Non-broadcast SSID)</span>
                    <span className="toggle-desc">Sets H:true in the Wi-Fi connection payload</span>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={wifiConfig.hidden}
                      onChange={(e) =>
                        setWifiConfig((prev) => ({ ...prev, hidden: e.target.checked }))
                      }
                    />
                    <span className="switch-slider" />
                  </label>
                </div>

                <div className="toggle-row" style={{ marginTop: 8 }}>
                  <div className="toggle-info">
                    <span className="toggle-title">Show Network Name Under Glyph</span>
                    <span className="toggle-desc">
                      Renders &ldquo;{wifiConfig.ssid.trim() || 'SSID'}&rdquo; as 3D-printable vector paths on the glyph plate
                    </span>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={glyphSettings.showNetworkLabel}
                      onChange={(e) =>
                        setGlyphSettings((prev) => ({
                          ...prev,
                          showNetworkLabel: e.target.checked,
                        }))
                      }
                    />
                    <span className="switch-slider" />
                  </label>
                </div>

                <div className="payload-preview" title="Encoded ZXing Wi-Fi String">
                  {showWifiPassword || wifiConfig.encryption === 'nopass'
                    ? payload
                    : buildWifiPayload({
                        ...wifiConfig,
                        password: '•'.repeat(wifiConfig.password.length),
                      })}
                </div>
              </div>
            )}

            {qrResult.error && (
              <div
                style={{
                  marginTop: 10,
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: 'var(--danger-soft)',
                  color: '#fca5a5',
                  fontSize: '0.8rem',
                }}
              >
                {qrResult.error}
              </div>
            )}
          </section>

          {/* 2. SCULPTURAL 3D TEXTURE & FACET VARIANCE */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Wand2 size={18} color="#a855f7" /> Sculptural 3D Texture &amp; Facet Variance
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {variance3D.enabled && (
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={shuffleSeed}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    title="Randomize block heights & facet angles seed"
                  >
                    <Dices size={13} /> Seed #{variance3D.seed}
                  </button>
                )}
                <label className="switch" title="Enable 3D height variance and angled top faces">
                  <input
                    type="checkbox"
                    checked={variance3D.enabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setVariance3D((prev) => ({ ...prev, enabled: next }));
                      if (next && !is3DView) setInspectorMode('3d');
                    }}
                  />
                  <span className="switch-slider" />
                </label>
              </div>
            </div>

            {variance3D.enabled ? (
              <>
                <div className="field">
                  <span className="field-label">Height Topography Style</span>
                  <div className="segmented" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)' }}>
                    {(
                      [
                        { id: 'noise', label: 'Smooth Dunes' },
                        { id: 'random', label: 'Skyline Mosaic' },
                        { id: 'radial', label: 'Center Ripple' },
                        { id: 'diagonal', label: 'Diagonal Wave' },
                      ] as { id: VariancePattern; label: string }[]
                    ).map((pat) => (
                      <button
                        key={pat.id}
                        type="button"
                        className={`seg-btn ${variance3D.pattern === pat.id ? 'active' : ''}`}
                        onClick={() =>
                          setVariance3D((prev) => ({ ...prev, pattern: pat.id }))
                        }
                      >
                        {pat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="row-2">
                  <div className="field">
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="height-var">
                        Block Height Variance
                      </label>
                      <span className="field-value">±{variance3D.heightVarianceMm.toFixed(2)} mm</span>
                    </div>
                    <input
                      id="height-var"
                      type="range"
                      className="range-input"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={variance3D.heightVarianceMm}
                      onChange={(e) =>
                        setVariance3D((prev) => ({
                          ...prev,
                          heightVarianceMm: Number(e.target.value),
                        }))
                      }
                    />
                  </div>

                  <div className="field">
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="tilt-deg">
                        Random Top-Face Tilt
                      </label>
                      <span className="field-value">0° – {variance3D.maxTiltDegrees}°</span>
                    </div>
                    <input
                      id="tilt-deg"
                      type="range"
                      className="range-input"
                      min={0}
                      max={22}
                      step={1}
                      value={variance3D.maxTiltDegrees}
                      onChange={(e) =>
                        setVariance3D((prev) => ({
                          ...prev,
                          maxTiltDegrees: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="row-2">
                  <div className="field">
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="tile-gap">
                        Mosaic Block Groove Gap
                      </label>
                      <span className="field-value">{variance3D.tileGapMm.toFixed(2)} mm</span>
                    </div>
                    <input
                      id="tile-gap"
                      type="range"
                      className="range-input"
                      min={0.01}
                      max={0.3}
                      step={0.01}
                      value={variance3D.tileGapMm}
                      onChange={(e) =>
                        setVariance3D((prev) => ({
                          ...prev,
                          tileGapMm: Number(e.target.value),
                        }))
                      }
                    />
                  </div>

                  {variance3D.pattern !== 'random' ? (
                    <div className="field">
                      <div className="field-label-row">
                        <label className="field-label" htmlFor="pat-scale">
                          Wave / Noise Frequency
                        </label>
                        <span className="field-value">{variance3D.patternScale.toFixed(1)}×</span>
                      </div>
                      <input
                        id="pat-scale"
                        type="range"
                        className="range-input"
                        min={0.4}
                        max={2.6}
                        step={0.1}
                        value={variance3D.patternScale}
                        onChange={(e) =>
                          setVariance3D((prev) => ({
                            ...prev,
                            patternScale: Number(e.target.value),
                          }))
                        }
                      />
                    </div>
                  ) : (
                    <div className="field">
                      <div className="field-label-row">
                        <label className="field-label" htmlFor="black-mean-h">
                          Mean Black Block Height
                        </label>
                        <span className="field-value">{variance3D.blackBaseHeightMm.toFixed(2)} mm</span>
                      </div>
                      <input
                        id="black-mean-h"
                        type="range"
                        className="range-input"
                        min={0.4}
                        max={2.4}
                        step={0.1}
                        value={variance3D.blackBaseHeightMm}
                        onChange={(e) =>
                          setVariance3D((prev) => ({
                            ...prev,
                            blackBaseHeightMm: Number(e.target.value),
                          }))
                        }
                      />
                    </div>
                  )}
                </div>

                <div className="row-2" style={{ marginBottom: 12 }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="white-base-h">
                        White Base Thickness
                      </label>
                      <span className="field-value">{variance3D.whiteBaseHeightMm.toFixed(1)} mm</span>
                    </div>
                    <input
                      id="white-base-h"
                      type="range"
                      className="range-input"
                      min={1.0}
                      max={5.0}
                      step={0.2}
                      value={variance3D.whiteBaseHeightMm}
                      onChange={(e) =>
                        setVariance3D((prev) => ({
                          ...prev,
                          whiteBaseHeightMm: Number(e.target.value),
                        }))
                      }
                    />
                  </div>

                  <div className="field" style={{ marginBottom: 0 }}>
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="glyph-mean-h">
                        Mean Glyph Relief Height
                      </label>
                      <span className="field-value">{variance3D.glyphBaseHeightMm.toFixed(1)} mm</span>
                    </div>
                    <input
                      id="glyph-mean-h"
                      type="range"
                      className="range-input"
                      min={0.5}
                      max={2.8}
                      step={0.1}
                      value={variance3D.glyphBaseHeightMm}
                      onChange={(e) =>
                        setVariance3D((prev) => ({
                          ...prev,
                          glyphBaseHeightMm: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="row-2">
                  <div className="toggle-row">
                    <div className="toggle-info">
                      <span className="toggle-title">Facet White Tiles Too</span>
                      <span className="toggle-desc">Sculpt white QR background blocks</span>
                    </div>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={variance3D.textureWhiteBlocks}
                        disabled={plateSettings.exportMode === 'inlay'}
                        onChange={(e) =>
                          setVariance3D((prev) => ({
                            ...prev,
                            textureWhiteBlocks: e.target.checked,
                          }))
                        }
                      />
                      <span className="switch-slider" />
                    </label>
                  </div>

                  <div className="toggle-row">
                    <div className="toggle-info">
                      <span className="toggle-title">Flat Corner Finders</span>
                      <span className="toggle-desc">Keep three 7×7 corners crisp &amp; level</span>
                    </div>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={variance3D.keepFindersFlat}
                        onChange={(e) =>
                          setVariance3D((prev) => ({
                            ...prev,
                            keepFindersFlat: e.target.checked,
                          }))
                        }
                      />
                      <span className="switch-slider" />
                    </label>
                  </div>
                </div>

                {peakReliefAspect > 1.15 && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--warning-soft)',
                      color: '#fcd34d',
                      fontSize: '0.75rem',
                    }}
                  >
                    Note: Peak block height ({(variance3D.blackBaseHeightMm + variance3D.heightVarianceMm).toFixed(2)} mm) exceeds 1.15× module width ({moduleWidthMm.toFixed(2)} mm), which can cast oblique shadows onto adjacent white squares under harsh side lighting.
                  </div>
                )}
              </>
            ) : (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Enable 3D Texture &amp; Facet Variance to give individual color blocks organic height variation and light-catching angled top faces.
              </div>
            )}
          </section>

          {/* 3. CENTER GLYPH & ERROR CORRECTION QUOTA */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Sparkles size={18} color="#3b82f6" /> Center Glyph &amp; Error-Correction Quota
              </h2>
              <label className="switch" title="Enable center glyph plate">
                <input
                  type="checkbox"
                  checked={glyphSettings.enabled}
                  onChange={(e) =>
                    setGlyphSettings((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                />
                <span className="switch-slider" />
              </label>
            </div>

            <div className="row-2" style={{ marginBottom: 14 }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label className="field-label" htmlFor="ec-select">
                  Error Correction Level
                </label>
                <select
                  id="ec-select"
                  className="select-input"
                  value={ecLevel}
                  onChange={(e) => setEcLevel(e.target.value as ErrorCorrectionLevel)}
                >
                  <option value="H">Level H (~30% recovery — Best for Glyphs)</option>
                  <option value="Q">Level Q (~25% recovery)</option>
                  <option value="M">Level M (~15% recovery)</option>
                  <option value="L">Level L (~7% recovery)</option>
                </select>
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <label className="field-label" htmlFor="ver-select">
                  Minimum QR Grid Version
                </label>
                <select
                  id="ver-select"
                  className="select-input"
                  value={minVersion}
                  onChange={(e) => setMinVersion(Number(e.target.value))}
                >
                  <option value={0}>Auto (V3+ when glyph active)</option>
                  <option value={1}>Version 1 (21×21)</option>
                  <option value={2}>Version 2 (25×25)</option>
                  <option value={3}>Version 3 (29×29)</option>
                  <option value={4}>Version 4 (33×33)</option>
                  <option value={5}>Version 5 (37×37)</option>
                  <option value={6}>Version 6 (41×41)</option>
                  <option value={8}>Version 8 (49×49)</option>
                </select>
              </div>
            </div>

            {glyphSettings.enabled && (
              <>
                <div className="field">
                  <span className="field-label">
                    3D-Printable Manifold Glyph (Closed Vector Curves)
                  </span>
                  <div className="glyph-grid">
                    {GLYPH_LIBRARY.map((g) => {
                      const previewPaths =
                        g.id === 'monogram' ? monogramPreviewPaths : g.paths;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          className={`glyph-tile ${
                            glyphSettings.glyphId === g.id ? 'selected' : ''
                          }`}
                          onClick={() =>
                            setGlyphSettings((prev) => ({ ...prev, glyphId: g.id }))
                          }
                        >
                          <svg width="28" height="28" viewBox="0 0 100 100">
                            {previewPaths.map((d, idx) => (
                              <path
                                key={idx}
                                d={d}
                                fill="currentColor"
                                fillRule="evenodd"
                              />
                            ))}
                          </svg>
                          <span className="glyph-tile-name">{g.name}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className={`glyph-tile ${
                        glyphSettings.glyphId === 'custom' ? 'selected' : ''
                      }`}
                      onClick={() =>
                        setGlyphSettings((prev) => ({ ...prev, glyphId: 'custom' }))
                      }
                    >
                      <svg width="28" height="28" viewBox="0 0 100 100">
                        <path
                          d="M 20 20 L 80 20 L 80 80 L 20 80 Z M 35 35 L 35 65 L 65 65 L 65 35 Z"
                          fill="currentColor"
                          fillRule="evenodd"
                        />
                      </svg>
                      <span className="glyph-tile-name">Custom Path</span>
                    </button>
                  </div>
                </div>

                {glyphSettings.glyphId === 'monogram' && (
                  <div className="field">
                    <label className="field-label" htmlFor="monogram-input">
                      Monogram Characters (1–3 chars: A-Z, 0-9, #, &amp;, +, !, ?)
                    </label>
                    <input
                      id="monogram-input"
                      type="text"
                      maxLength={3}
                      className="text-input"
                      value={glyphSettings.monogramText}
                      onChange={(e) =>
                        setGlyphSettings((prev) => ({
                          ...prev,
                          monogramText: e.target.value.toUpperCase(),
                        }))
                      }
                    />
                  </div>
                )}

                {glyphSettings.glyphId === 'custom' && (
                  <div className="field">
                    <label className="field-label" htmlFor="custom-svg-path">
                      Custom Closed SVG Path `d` (0..100 coordinate box)
                    </label>
                    <textarea
                      id="custom-svg-path"
                      className="textarea-input"
                      placeholder="M 50 10 L 90 85 L 10 85 Z"
                      value={glyphSettings.customSvgPath}
                      onChange={(e) =>
                        setGlyphSettings((prev) => ({
                          ...prev,
                          customSvgPath: e.target.value,
                        }))
                      }
                    />
                  </div>
                )}

                <div className="row-2">
                  <div className="field">
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="glyph-size">
                        Target Cutout Span
                      </label>
                      <span className="field-value">
                        {Math.round(qrState.cutoutBounds.halfSizeModules * 2)}×
                        {Math.round(qrState.cutoutBounds.halfSizeModules * 2)} mods (
                        {Math.round(glyphSettings.sizeRatio * 100)}%)
                      </span>
                    </div>
                    <input
                      id="glyph-size"
                      type="range"
                      className="range-input"
                      min={0.12}
                      max={0.4}
                      step={0.01}
                      value={glyphSettings.sizeRatio}
                      onChange={(e) =>
                        setGlyphSettings((prev) => ({
                          ...prev,
                          sizeRatio: Number(e.target.value),
                        }))
                      }
                    />
                  </div>

                  <div className="field">
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="safety-factor">
                        RS Quota Safety Ceiling
                      </label>
                      <span className="field-value">
                        {Math.round(glyphSettings.safetyFactor * 100)}% of max EC
                      </span>
                    </div>
                    <input
                      id="safety-factor"
                      type="range"
                      className="range-input"
                      min={0.5}
                      max={0.95}
                      step={0.05}
                      value={glyphSettings.safetyFactor}
                      onChange={(e) =>
                        setGlyphSettings((prev) => ({
                          ...prev,
                          safetyFactor: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="row-2" style={{ marginBottom: 12 }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <span className="field-label">Cutout &amp; Frame Shape</span>
                    <div className="segmented">
                      {(['rounded', 'square', 'circle'] as CutoutShape[]).map((sh) => (
                        <button
                          key={sh}
                          type="button"
                          className={`seg-btn ${glyphSettings.shape === sh ? 'active' : ''}`}
                          onClick={() =>
                            setGlyphSettings((prev) => ({ ...prev, shape: sh }))
                          }
                        >
                          {sh === 'rounded' ? 'Squircle' : sh === 'square' ? 'Square' : 'Circle'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field" style={{ marginBottom: 0 }}>
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="glyph-pad">
                        Glyph Inner Margin
                      </label>
                      <span className="field-value">
                        {Math.round(glyphSettings.innerPadding * 100)}%
                      </span>
                    </div>
                    <input
                      id="glyph-pad"
                      type="range"
                      className="range-input"
                      min={0.04}
                      max={0.34}
                      step={0.02}
                      value={glyphSettings.innerPadding}
                      onChange={(e) =>
                        setGlyphSettings((prev) => ({
                          ...prev,
                          innerPadding: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="row-2">
                  <div className="toggle-row">
                    <div className="toggle-info">
                      <span className="toggle-title">Auto-Clamp to EC Quota</span>
                      <span className="toggle-desc">Never exceed safe RS block limit</span>
                    </div>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={glyphSettings.autoClampToQuota}
                        onChange={(e) =>
                          setGlyphSettings((prev) => ({
                            ...prev,
                            autoClampToQuota: e.target.checked,
                          }))
                        }
                      />
                      <span className="switch-slider" />
                    </label>
                  </div>

                  <div className="toggle-row">
                    <div className="toggle-info">
                      <span className="toggle-title">Glyph Border Ring</span>
                      <span className="toggle-desc">Add raised frame around icon</span>
                    </div>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={glyphSettings.showFrameRing}
                        onChange={(e) =>
                          setGlyphSettings((prev) => ({
                            ...prev,
                            showFrameRing: e.target.checked,
                          }))
                        }
                      />
                      <span className="switch-slider" />
                    </label>
                  </div>
                </div>

                <div className="field" style={{ marginTop: 12 }}>
                  <div className="field-label-row">
                    <label className="field-label" htmlFor="label-under-glyph">
                      Label Under Glyph (Optional)
                    </label>
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={glyphSettings.showNetworkLabel}
                        onChange={(e) =>
                          setGlyphSettings((prev) => ({
                            ...prev,
                            showNetworkLabel: e.target.checked,
                          }))
                        }
                      />
                      Enabled
                    </label>
                  </div>
                  <input
                    id="label-under-glyph"
                    type="text"
                    maxLength={20}
                    className="text-input"
                    disabled={!glyphSettings.showNetworkLabel}
                    placeholder={
                      activeTab === 'wifi'
                        ? `Defaults to SSID (${wifiConfig.ssid || 'MyNetwork'})`
                        : 'Optional caption under icon'
                    }
                    value={glyphSettings.customLabelText}
                    onChange={(e) =>
                      setGlyphSettings((prev) => ({
                        ...prev,
                        customLabelText: e.target.value,
                      }))
                    }
                  />
                </div>
              </>
            )}

            <QuotaMeter
              quota={qrState.quota}
              safetyFactor={glyphSettings.safetyFactor}
              glyphEnabled={glyphSettings.enabled}
              scanResult={scanVerification}
            />
          </section>

          {/* 4. PHYSICAL 3D PRINT & PLATE GEOMETRY */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Sliders size={18} color="#10b981" /> Plaque Footprint &amp; Plate Architecture
              </h2>
            </div>

            <div className="field">
              <span className="field-label">Multi-Color Plate Architecture</span>
              <div className="row-2">
                {(
                  [
                    {
                      mode: 'layered' as PlateExportMode,
                      title: 'Layered Stack (Solid Base)',
                      desc: 'Solid white base + raised faceted blocks on top (works with 1-extruder filament swap OR AMS)',
                    },
                    {
                      mode: 'inlay' as PlateExportMode,
                      title: 'Through-Inlay (Cutout Base)',
                      desc: 'White plate has cutouts; black & glyph columns anchor at Z=0 and rise into 3D relief',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.mode}
                    type="button"
                    className="plate-dl-btn"
                    style={{
                      borderColor:
                        plateSettings.exportMode === item.mode
                          ? 'var(--accent)'
                          : 'var(--border-subtle)',
                      background:
                        plateSettings.exportMode === item.mode
                          ? 'var(--accent-soft)'
                          : 'var(--bg-input)',
                    }}
                    onClick={() =>
                      setPlateSettings((prev) => ({ ...prev, exportMode: item.mode }))
                    }
                  >
                    <span className="plate-dl-title">{item.title}</span>
                    <span className="plate-dl-meta">{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="row-2">
              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="plate-size">
                    Plaque Width / Height
                  </label>
                  <span className="field-value">
                    {plateSettings.plateSizeMm} mm ({moduleWidthMm.toFixed(2)} mm/mod)
                  </span>
                </div>
                <input
                  id="plate-size"
                  type="range"
                  className="range-input"
                  min={35}
                  max={180}
                  step={5}
                  value={plateSettings.plateSizeMm}
                  onChange={(e) =>
                    setPlateSettings((prev) => ({
                      ...prev,
                      plateSizeMm: Number(e.target.value),
                    }))
                  }
                />
                {moduleWidthMm < 0.85 && (
                  <span style={{ fontSize: '0.73rem', color: '#fbbf24' }}>
                    Tip: Module width is under 0.85mm (~2 walls on a 0.4mm nozzle). Consider increasing plaque size.
                  </span>
                )}
              </div>

              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="mod-round">
                    Block Squircle Fillet (G²)
                  </label>
                  <span className="field-value">
                    {Math.round(plateSettings.moduleCornerRoundness * 100)}%
                    {plateSettings.moduleCornerRoundness >= 0.49 ? ' (Full Squircle)' : ''}
                  </span>
                </div>
                <input
                  id="mod-round"
                  type="range"
                  className="range-input"
                  min={0}
                  max={0.5}
                  step={0.02}
                  value={plateSettings.moduleCornerRoundness}
                  onChange={(e) =>
                    setPlateSettings((prev) => ({
                      ...prev,
                      moduleCornerRoundness: Number(e.target.value),
                    }))
                  }
                />
              </div>
            </div>

            <div className="row-2">
              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="corner-rad">
                    Plaque Squircle Shoulder
                  </label>
                  <span className="field-value">{plateSettings.cornerRadiusMm} mm</span>
                </div>
                <input
                  id="corner-rad"
                  type="range"
                  className="range-input"
                  min={0}
                  max={28}
                  step={1}
                  value={plateSettings.cornerRadiusMm}
                  onChange={(e) =>
                    setPlateSettings((prev) => ({
                      ...prev,
                      cornerRadiusMm: Number(e.target.value),
                    }))
                  }
                />
              </div>

              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="squircle-exp">
                    G² Squircle Exponent (n)
                  </label>
                  <span className="field-value">
                    n = {plateSettings.squircleExponent.toFixed(1)}
                    {Math.abs(plateSettings.squircleExponent - 4) < 0.15
                      ? ' (Lamé)'
                      : Math.abs(plateSettings.squircleExponent - 5) < 0.2
                        ? ' (Apple G²)'
                        : ''}
                  </span>
                </div>
                <input
                  id="squircle-exp"
                  type="range"
                  className="range-input"
                  min={2.5}
                  max={6.5}
                  step={0.1}
                  value={plateSettings.squircleExponent}
                  onChange={(e) =>
                    setPlateSettings((prev) => ({
                      ...prev,
                      squircleExponent: Number(e.target.value),
                    }))
                  }
                />
              </div>
            </div>

            <div className="row-2">
              <div className="field" style={{ marginBottom: 0 }}>
                <div className="field-label-row">
                  <label className="field-label" htmlFor="quiet-zone">
                    Quiet Zone Margin
                  </label>
                  <span className="field-value">{plateSettings.quietZoneModules} modules</span>
                </div>
                <input
                  id="quiet-zone"
                  type="range"
                  className="range-input"
                  min={2}
                  max={6}
                  step={1}
                  value={plateSettings.quietZoneModules}
                  onChange={(e) =>
                    setPlateSettings((prev) => ({
                      ...prev,
                      quietZoneModules: Number(e.target.value),
                    }))
                  }
                />
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <span className="field-label">Curvature Profile Presets</span>
                <div className="chip-row" style={{ marginTop: 2 }}>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() =>
                      setPlateSettings((prev) => ({ ...prev, squircleExponent: 3.0 }))
                    }
                  >
                    n=3 Pillow
                  </button>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() =>
                      setPlateSettings((prev) => ({ ...prev, squircleExponent: 4.0 }))
                    }
                  >
                    n=4 Squircle
                  </button>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() =>
                      setPlateSettings((prev) => ({ ...prev, squircleExponent: 5.0 }))
                    }
                  >
                    n=5 Apple G²
                  </button>
                </div>
              </div>
            </div>

            <div className="field" style={{ marginTop: 14 }}>
              <label className="field-label" htmlFor="mounting-select">
                Hardware / Keychain Cutout (White Base Plate)
              </label>
              <select
                id="mounting-select"
                className="select-input"
                value={plateSettings.mounting}
                onChange={(e) =>
                  setPlateSettings((prev) => ({
                    ...prev,
                    mounting: e.target.value as MountingFeature,
                  }))
                }
              >
                <option value="none">Clean Plaque (No Hole)</option>
                <option value="top-tab">Top Hanging Lug + 4.8mm Hole</option>
                <option value="keychain-tl">Top-Left Corner Keychain Hole</option>
                <option value="two-holes">Dual Top Mounting Screw Holes</option>
              </select>
            </div>
          </section>
        </div>

        {/* RIGHT PREVIEW & BLENDER / 3D PRINT EXPORT COLUMN */}
        <div className="stack sticky-col">
          <section className="card">
            <div className="card-header" style={{ flexWrap: 'wrap' }}>
              <h2 className="card-title">
                <Cuboid size={18} color="#3b82f6" /> 3D &amp; Vector Plate Studio
              </h2>
              <div className="segmented" style={{ flexWrap: 'wrap' }}>
                {(
                  [
                    { id: '3d', label: '3D Lit Art' },
                    { id: '3d-white', label: '3D White' },
                    { id: '3d-black', label: '3D Black' },
                    { id: '3d-glyph', label: '3D Glyph' },
                    { id: 'composite', label: '2D Flat' },
                    { id: 'exploded', label: '2D Iso' },
                  ] as { id: InspectorMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`seg-btn ${inspectorMode === m.id ? 'active' : ''}`}
                    onClick={() => setInspectorMode(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {is3DView ? (
              <Plate3DPreview
                model={model3D}
                whiteColor={whiteFilament}
                blackColor={blackFilament}
                glyphColor={glyphFilament}
                visiblePlates={
                  inspectorMode === '3d-white'
                    ? 'white'
                    : inspectorMode === '3d-black'
                      ? 'black'
                      : inspectorMode === '3d-glyph'
                        ? 'glyph'
                        : 'all'
                }
              />
            ) : (
              <PlatePreview
                bundle={svgBundle}
                viewMode={inspectorMode as PreviewViewMode}
                whiteColor={whiteFilament}
                blackColor={blackFilament}
                glyphColor={glyphFilament}
              />
            )}

            <div className="filament-swatches">
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                Filament Preview:
              </span>
              <label className="swatch-item">
                <input
                  type="color"
                  className="color-picker"
                  value={whiteFilament}
                  onChange={(e) => setWhiteFilament(e.target.value)}
                />
                White
              </label>
              <label className="swatch-item">
                <input
                  type="color"
                  className="color-picker"
                  value={blackFilament}
                  onChange={(e) => setBlackFilament(e.target.value)}
                />
                Black
              </label>
              <label className="swatch-item">
                <input
                  type="color"
                  className="color-picker"
                  value={glyphFilament}
                  onChange={(e) => setGlyphFilament(e.target.value)}
                />
                Glyph
              </label>
            </div>
          </section>

          {/* BLENDER & 3D SLICER EXPORT PANEL */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Box size={18} color="#3b82f6" /> Export 3D Sculpted Plates &amp; Vectors
              </h2>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Watertight 1:1 mm
              </span>
            </div>

            {/* 3D MESH EXPORTS (Preserves Height Variance & Tilted Top Faces!) */}
            <div style={{ marginBottom: 14 }}>
              <div
                style={{
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  color: '#c084fc',
                  marginBottom: 7,
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>3D Sculpted Meshes (Includes Height Variance &amp; Angled Top Faces)</span>
                <span>.STL / .OBJ</span>
              </div>
              <div className="export-grid-3">
                <button
                  type="button"
                  className="plate-dl-btn"
                  onClick={() =>
                    downloadMeshStl(`${exportSlug}-white-plate.stl`, model3D.whiteMesh)
                  }
                >
                  <span className="plate-dl-title">
                    <Cuboid size={14} color="#cbd5e1" /> White .STL
                  </span>
                  <span className="plate-dl-meta">
                    {model3D.whiteMesh.triangleCount.toLocaleString()} tris
                  </span>
                </button>

                <button
                  type="button"
                  className="plate-dl-btn"
                  onClick={() =>
                    downloadMeshStl(`${exportSlug}-black-plate.stl`, model3D.blackMesh)
                  }
                >
                  <span className="plate-dl-title">
                    <Cuboid size={14} color="#60a5fa" /> Black .STL
                  </span>
                  <span className="plate-dl-meta">
                    {model3D.blackMesh.triangleCount.toLocaleString()} faceted tris
                  </span>
                </button>

                <button
                  type="button"
                  className="plate-dl-btn"
                  disabled={model3D.glyphMesh.triangleCount === 0}
                  onClick={() =>
                    downloadMeshStl(`${exportSlug}-glyph-plate.stl`, model3D.glyphMesh)
                  }
                >
                  <span className="plate-dl-title">
                    <Cuboid size={14} color="#34d399" /> Glyph .STL
                  </span>
                  <span className="plate-dl-meta">
                    {model3D.glyphMesh.triangleCount > 0
                      ? `${model3D.glyphMesh.triangleCount.toLocaleString()} tris`
                      : 'Disabled'}
                  </span>
                </button>
              </div>

              <div className="primary-export-row" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ width: '100%' }}
                  title="Download a clean ZIP with just the aligned .STL files to drag together into Bambu Studio"
                  onClick={() => downloadBambuStlZip(exportSlug, model3D)}
                >
                  <FileArchive size={16} /> Bambu Studio .STL Set (.zip)
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  style={{ width: '100%' }}
                  title="Download all plates merged into one single binary .STL (for single-extruder filament swaps)"
                  onClick={() =>
                    downloadCombinedStl(`${exportSlug}-all-plates.stl`, model3D)
                  }
                >
                  <Cuboid size={16} /> Single Merged .STL
                </button>
              </div>
            </div>

            {/* 2D VECTOR EXPORTS */}
            <div style={{ marginBottom: 14 }}>
              <div
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  marginBottom: 7,
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>2D Manifold Vector Curves (Flat Blender Curve Profiles)</span>
                <span>.SVG</span>
              </div>
              <div className="export-grid-3">
                <button
                  type="button"
                  className="plate-dl-btn"
                  onClick={() =>
                    downloadTextFile(
                      `${exportSlug}-white-plate.svg`,
                      svgBundle.whiteSvg,
                      'image/svg+xml'
                    )
                  }
                >
                  <span className="plate-dl-title">
                    <Download size={14} color="#cbd5e1" /> White .SVG
                  </span>
                  <span className="plate-dl-meta">2D base curve</span>
                </button>

                <button
                  type="button"
                  className="plate-dl-btn"
                  onClick={() =>
                    downloadTextFile(
                      `${exportSlug}-black-plate.svg`,
                      svgBundle.blackSvg,
                      'image/svg+xml'
                    )
                  }
                >
                  <span className="plate-dl-title">
                    <Download size={14} color="#60a5fa" /> Black .SVG
                  </span>
                  <span className="plate-dl-meta">Merged 2D QR</span>
                </button>

                <button
                  type="button"
                  className="plate-dl-btn"
                  disabled={!svgBundle.glyphPathD}
                  onClick={() =>
                    downloadTextFile(
                      `${exportSlug}-glyph-plate.svg`,
                      svgBundle.glyphSvg,
                      'image/svg+xml'
                    )
                  }
                >
                  <span className="plate-dl-title">
                    <Download size={14} color="#34d399" /> Glyph .SVG
                  </span>
                  <span className="plate-dl-meta">
                    {svgBundle.glyphPathD ? '2D icon curve' : 'Disabled'}
                  </span>
                </button>
              </div>
            </div>

            <div className="primary-export-row">
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  downloadBlenderZipBundle(
                    exportSlug,
                    svgBundle,
                    model3D,
                    {
                      white: whiteFilament,
                      black: blackFilament,
                      glyph: glyphFilament,
                    },
                    plateSettings.includeBlenderScript,
                    plateSettings.exportMode,
                    variance3D.enabled
                  )
                }
              >
                <FileArchive size={17} /> Full 3D + Vector Bundle (.zip)
              </button>

              <button
                type="button"
                className="btn-secondary"
                title="Imports all 3 sculpted 3D plates into Blender as separate named Mesh objects"
                onClick={() =>
                  downloadCombinedObj(exportSlug, model3D, {
                    white: whiteFilament,
                    black: blackFilament,
                    glyph: glyphFilament,
                  })
                }
              >
                <Layers size={16} /> Combined 3-Object .OBJ
              </button>
            </div>

            <details className="guide-details">
              <summary>Blender &amp; Multi-Color Slicer Workflow Guide</summary>
              <ol className="guide-steps">
                <li>
                  <strong>For Sculpted Height Variance &amp; Angled Top Faces in Blender:</strong> Import <code>{exportSlug}-all-plates-3d.obj</code> (or the 3 separate <code>.stl</code> plates) via <strong>File → Import → Wavefront (.obj) / Stl (.stl)</strong> (set Forward = <code>Y</code>, Up = <code>Z</code>). You immediately get <code>White_Plate</code>, <code>Black_Plate</code>, and <code>Glyph_Plate</code> as separate watertight 3D meshes!
                </li>
                <li>
                  <strong>Direct to Bambu Studio / PrusaSlicer / OrcaSlicer:</strong> Drag all 3 <code>.stl</code> files onto the build plate together and click <em>Yes</em> to load as a multi-part assembly — all 3 plates align to the micron automatically.
                </li>
                <li>
                  <strong>Single-Extruder Printer Tip:</strong> Use <em>Layered Stack</em> mode — print White from <code>0 – {variance3D.whiteBaseHeightMm.toFixed(1)} mm</code>, add a filament pause at <code>{(variance3D.whiteBaseHeightMm + 0.05).toFixed(2)} mm</code>, swap to Black, and watch the varied-height angled facets print right on top!
                </li>
              </ol>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 10,
                }}
              >
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  2D SVG Curve Helper (if importing flat <code>.svg</code> plates instead):
                </span>
                <button type="button" className="chip-btn" onClick={handleCopyPython}>
                  {copiedPy ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Check size={12} /> Copied!
                    </span>
                  ) : (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Copy size={12} /> Copy Python
                    </span>
                  )}
                </button>
              </div>
              <pre className="code-block">{svgBundle.blenderHelperPy}</pre>
            </details>
          </section>
        </div>
      </div>
    </div>
  );
};

export default App;
