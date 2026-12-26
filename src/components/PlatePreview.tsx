import React from 'react';
import type { PlateSvgBundle } from '../lib/svgPlates';

export type PreviewViewMode = 'composite' | 'exploded' | 'white' | 'black' | 'glyph';

interface PlatePreviewProps {
  bundle: PlateSvgBundle;
  viewMode: PreviewViewMode;
  whiteColor: string;
  blackColor: string;
  glyphColor: string;
}

export const PlatePreview: React.FC<PlatePreviewProps> = ({
  bundle,
  viewMode,
  whiteColor,
  blackColor,
  glyphColor,
}) => {
  const viewBox = `0 0 ${bundle.widthMm} ${bundle.heightMm}`;

  if (viewMode === 'exploded') {
    return (
      <div className="preview-stage">
        <div className="exploded-scene">
          <div className="iso-layer white-layer">
            <svg viewBox={viewBox}>
              {bundle.whitePathD && (
                <path
                  d={bundle.whitePathD}
                  fill={whiteColor}
                  fillRule="evenodd"
                  stroke="rgba(148,163,184,0.35)"
                  strokeWidth={0.35}
                />
              )}
            </svg>
          </div>

          <div className="iso-layer black-layer">
            <svg viewBox={viewBox}>
              {bundle.blackPathD && (
                <path
                  d={bundle.blackPathD}
                  fill={blackColor}
                  fillRule="evenodd"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth={0.2}
                />
              )}
            </svg>
          </div>

          {bundle.glyphPathD && (
            <div className="iso-layer glyph-layer">
              <svg viewBox={viewBox}>
                <path
                  d={bundle.glyphPathD}
                  fill={glyphColor}
                  fillRule="evenodd"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth={0.25}
                />
              </svg>
            </div>
          )}
        </div>

        <div className="exploded-labels">
          <div className="exploded-tag" style={{ borderLeft: `3px solid ${glyphColor}` }}>
            3. Glyph Plate {bundle.glyphPathD ? '' : '(Off)'}
          </div>
          <div className="exploded-tag" style={{ borderLeft: `3px solid ${blackColor}` }}>
            2. Black QR Plate
          </div>
          <div className="exploded-tag" style={{ borderLeft: `3px solid ${whiteColor}` }}>
            1. White Base Plate
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="preview-stage">
      <div className="flat-svg-wrap">
        <svg viewBox={viewBox} xmlns="http://www.w3.org/2000/svg">
          {(viewMode === 'composite' || viewMode === 'white') && bundle.whitePathD && (
            <path d={bundle.whitePathD} fill={whiteColor} fillRule="evenodd" />
          )}
          {(viewMode === 'composite' || viewMode === 'black') && bundle.blackPathD && (
            <path d={bundle.blackPathD} fill={blackColor} fillRule="evenodd" />
          )}
          {(viewMode === 'composite' || viewMode === 'glyph') && bundle.glyphPathD && (
            <path d={bundle.glyphPathD} fill={glyphColor} fillRule="evenodd" />
          )}
        </svg>
      </div>
    </div>
  );
};
