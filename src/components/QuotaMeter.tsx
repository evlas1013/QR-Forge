import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { QrQuotaReport } from '../types';
import type { ScanVerificationResult } from '../lib/scanVerifier';

interface QuotaMeterProps {
  quota: QrQuotaReport;
  safetyFactor: number;
  glyphEnabled: boolean;
  scanResult: ScanVerificationResult;
}

export const QuotaMeter: React.FC<QuotaMeterProps> = ({
  quota,
  safetyFactor,
  glyphEnabled,
  scanResult,
}) => {
  const pctOfMax = Math.min(100, Math.round(quota.theoreticalUsageRatio * 100));
  const safeMarkerPct = Math.round(safetyFactor * 100);

  let barColor = '#10b981';
  if (!quota.isWithinTheoreticalLimit) {
    barColor = '#ef4444';
  } else if (!quota.isWithinSafeLimit) {
    barColor = '#f59e0b';
  }

  return (
    <div className="quota-box">
      <div className="field-label-row">
        <span
          className="field-label"
          style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#e2e8f0' }}
        >
          {quota.isWithinSafeLimit ? (
            <ShieldCheck size={16} color="#10b981" />
          ) : (
            <ShieldAlert size={16} color={quota.isWithinTheoreticalLimit ? '#f59e0b' : '#ef4444'} />
          )}
          Reed-Solomon Error Correction Quota
        </span>
        <span className="field-value">
          {quota.worstBlockOccludedCodewords} / {quota.maxCorrectablePerBlock} bytes per block ({pctOfMax}%)
        </span>
      </div>

      <div className="quota-bar-track" title={`White marker = ${safeMarkerPct}% recommended safe print budget`}>
        <div
          className="quota-bar-fill"
          style={{
            width: `${Math.min(100, quota.theoreticalUsageRatio * 100)}%`,
            backgroundColor: barColor,
          }}
        />
        <div
          className="quota-safe-marker"
          style={{ left: `${safeMarkerPct}%` }}
        />
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.73rem',
          color: 'var(--text-muted)',
        }}
      >
        <span>0% occluded</span>
        <span>Safe print ceiling ({safeMarkerPct}%)</span>
        <span>100% RS hard max</span>
      </div>

      {quota.touchesCriticalFunctionPattern && (
        <div
          style={{
            marginTop: 10,
            padding: '8px 10px',
            borderRadius: 8,
            background: 'var(--danger-soft)',
            color: '#fca5a5',
            fontSize: '0.76rem',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <AlertTriangle size={15} />
          Center glyph overlaps non-recoverable Finder, Timing, or Format patterns! Enable Auto-Clamp or increase Min Version.
        </div>
      )}

      <div className="quota-stats-grid">
        <div className="stat-cell">
          <div className="stat-label">Symbol Grid</div>
          <div className="stat-val">
            V{quota.version} ({quota.matrixSize}×{quota.matrixSize})
          </div>
        </div>
        <div className="stat-cell">
          <div className="stat-label">RS Blocks (EC-{quota.ecLevel})</div>
          <div className="stat-val">
            {quota.totalBlocks} × {quota.maxCorrectablePerBlock}B max
          </div>
        </div>
        <div className="stat-cell">
          <div className="stat-label">Live Decoder Check</div>
          <div
            className="stat-val"
            style={{
              color: scanResult.passesAll
                ? '#34d399'
                : scanResult.passesLightGlyph
                  ? '#fbbf24'
                  : '#f87171',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: '0.8rem',
            }}
          >
            {scanResult.passesAll ? (
              <>
                <CheckCircle2 size={14} /> Pass (All Colors)
              </>
            ) : scanResult.passesLightGlyph ? (
              <>
                <AlertTriangle size={14} /> Light/Accent Only
              </>
            ) : (
              <>
                <AlertTriangle size={14} /> Reduce Glyph
              </>
            )}
          </div>
        </div>
      </div>

      {glyphEnabled && quota.totalBlocks > 1 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
            Per-block interleaved damage ({quota.totalBlocks} Reed-Solomon blocks):
          </div>
          <div className="rs-blocks-strip">
            {quota.blocks.map((blk) => {
              const hPct = Math.min(100, Math.round(blk.usageRatio * 100));
              const col =
                blk.usageRatio > 1
                  ? '#ef4444'
                  : blk.usageRatio > safetyFactor
                    ? '#f59e0b'
                    : '#3b82f6';
              return (
                <div
                  key={blk.blockIndex}
                  className="rs-block-col"
                  title={`Block #${blk.blockIndex + 1}: ${blk.occludedCodewords}/${blk.maxCorrectableErrors} correctable bytes occluded (${hPct}%)`}
                >
                  <div
                    className="rs-block-fill"
                    style={{ height: `${hPct}%`, backgroundColor: col }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
