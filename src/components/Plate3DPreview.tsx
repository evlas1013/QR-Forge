import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, Sun } from 'lucide-react';
import type { Full3DModelBundle, Mesh3D } from '../lib/mesh3dGenerator';

interface Plate3DPreviewProps {
  model: Full3DModelBundle;
  whiteColor: string;
  blackColor: string;
  glyphColor: string;
  visiblePlates: 'all' | 'white' | 'black' | 'glyph';
}

const VERT_SRC = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
attribute float aPlateId;

uniform mat4 uProj;
uniform mat4 uView;
uniform vec3 uCenter;
uniform float uExplodeMm;

varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vColor;

void main() {
  float zLift = aPlateId * uExplodeMm;
  vec3 centered = vec3(aPos.x - uCenter.x, aPos.y - uCenter.y, aPos.z - uCenter.z + zLift);
  vWorldPos = centered;
  vNormal = aNormal;
  vColor = aColor;
  gl_Position = uProj * uView * vec4(centered, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;

varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vColor;

uniform vec3 uEyePos;
uniform vec3 uKeyLightDir;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uEyePos - vWorldPos);
  vec3 L1 = normalize(uKeyLightDir);
  vec3 L2 = normalize(vec3(-0.55, -0.45, 0.70));

  // Key directional light + Blinn-Phong specular glint on angled top facets
  float diff1 = max(dot(N, L1), 0.0);
  vec3 H1 = normalize(L1 + V);
  float spec1 = pow(max(dot(N, H1), 0.0), 38.0);

  // Cool secondary rim/fill light so dark black facets show crisp 3D relief
  float diff2 = max(dot(N, L2), 0.0);
  vec3 H2 = normalize(L2 + V);
  float spec2 = pow(max(dot(N, H2), 0.0), 22.0);

  // Hemisphere ambient
  float hemi = 0.5 + 0.5 * N.z;
  vec3 ambient = vColor * mix(0.22, 0.42, hemi);

  vec3 diffuse = vColor * (diff1 * 0.68 + diff2 * 0.24);

  // Specular highlights remain visible even on deep black PLA/PETG/Silk filament!
  vec3 specular = vec3(1.0, 0.98, 0.95) * (spec1 * 0.46) + vec3(0.55, 0.72, 1.0) * (spec2 * 0.16);

  vec3 col = ambient + diffuse + specular;
  // Mild tone-map + gamma polish
  col = col / (col + vec3(0.18)) * 1.15;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0.85, 0.85, 0.85];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function perspectiveMatrix(fovRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function lookAtMatrix(
  ex: number,
  ey: number,
  ez: number,
  tx: number,
  ty: number,
  tz: number,
  ux: number,
  uy: number,
  uz: number
): Float32Array {
  let zx = ex - tx;
  let zy = ey - ty;
  let zz = ez - tz;
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;

  let xx = uy * zz - uz * zy;
  let xy = uz * zx - ux * zz;
  let xz = ux * zy - uy * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len;
  xy /= len;
  xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * ex + xy * ey + xz * ez),
    -(yx * ex + yy * ey + yz * ez),
    -(zx * ex + zy * ey + zz * ez),
    1,
  ]);
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('Unable to create WebGL shader');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${info ?? 'unknown'}`);
  }
  return sh;
}

export const Plate3DPreview: React.FC<Plate3DPreviewProps> = ({
  model,
  whiteColor,
  blackColor,
  glyphColor,
  visiblePlates,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Camera spherical coordinates: azimuth (yaw around Z), elevation (angle above XY plane, 90deg = top-down)
  const [yawDeg, setYawDeg] = useState<number>(-36);
  const [elevationDeg, setElevationDeg] = useState<number>(46);
  const [zoomFactor, setZoomFactor] = useState<number>(1.08);
  const [lightAzimuthDeg, setLightAzimuthDeg] = useState<number>(42);
  const [explodeMm, setExplodeMm] = useState<number>(0);

  const dragState = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  const glStateRef = useRef<{
    gl: WebGLRenderingContext;
    program: WebGLProgram;
    vbo: WebGLBuffer;
    vertexCount: number;
  } | null>(null);

  // Initialize WebGL context once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl =
      canvas.getContext('webgl2', { antialias: true, alpha: true }) ??
      canvas.getContext('webgl', { antialias: true, alpha: true });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const program = gl.createProgram();
    if (!program) return;

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    const vbo = gl.createBuffer();
    if (!vbo) return;

    glStateRef.current = { gl, program, vbo, vertexCount: 0 };

    return () => {
      gl.deleteBuffer(vbo);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      glStateRef.current = null;
    };
  }, []);

  // Pack meshes into interleaved VBO whenever geometry, colors, or visibility changes
  useEffect(() => {
    const st = glStateRef.current;
    if (!st) return;
    const { gl, vbo } = st;

    const entries: { mesh: Mesh3D; rgb: [number, number, number]; plateId: number }[] = [];
    if (visiblePlates === 'all' || visiblePlates === 'white') {
      entries.push({ mesh: model.whiteMesh, rgb: hexToRgb(whiteColor), plateId: 0 });
    }
    if (visiblePlates === 'all' || visiblePlates === 'black') {
      entries.push({ mesh: model.blackMesh, rgb: hexToRgb(blackColor), plateId: 1 });
    }
    if (
      (visiblePlates === 'all' || visiblePlates === 'glyph') &&
      model.glyphMesh.triangleCount > 0
    ) {
      entries.push({ mesh: model.glyphMesh, rgb: hexToRgb(glyphColor), plateId: 2 });
    }

    let totalTris = 0;
    for (const e of entries) totalTris += e.mesh.triangleCount;

    // 10 floats per vertex: px, py, pz, nx, ny, nz, r, g, b, plateId
    const strideFloats = 10;
    const packed = new Float32Array(totalTris * 3 * strideFloats);
    let ptr = 0;

    for (const { mesh, rgb, plateId } of entries) {
      const pos = mesh.positions;
      const norm = mesh.normals;
      const [r, g, b] = rgb;
      for (let t = 0; t < mesh.triangleCount; t++) {
        const nx = norm[t * 3];
        const ny = norm[t * 3 + 1];
        const nz = norm[t * 3 + 2];
        const pBase = t * 9;
        for (let v = 0; v < 3; v++) {
          packed[ptr++] = pos[pBase + v * 3];
          packed[ptr++] = pos[pBase + v * 3 + 1];
          packed[ptr++] = pos[pBase + v * 3 + 2];
          packed[ptr++] = nx;
          packed[ptr++] = ny;
          packed[ptr++] = nz;
          packed[ptr++] = r;
          packed[ptr++] = g;
          packed[ptr++] = b;
          packed[ptr++] = plateId;
        }
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
    st.vertexCount = totalTris * 3;
  }, [model, whiteColor, blackColor, glyphColor, visiblePlates]);

  // Render frame whenever camera, light, explosion, or mesh updates
  useEffect(() => {
    const st = glStateRef.current;
    const canvas = canvasRef.current;
    if (!st || !canvas) return;

    const { gl, program, vbo, vertexCount } = st;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const displayW = canvas.clientWidth || 460;
    const displayH = canvas.clientHeight || 410;
    if (canvas.width !== Math.round(displayW * dpr) || canvas.height !== Math.round(displayH * dpr)) {
      canvas.width = Math.round(displayW * dpr);
      canvas.height = Math.round(displayH * dpr);
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (vertexCount === 0) return;

    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);

    const strideBytes = 10 * 4;
    const bindAttr = (name: string, size: number, offsetFloats: number) => {
      const loc = gl.getAttribLocation(program, name);
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, strideBytes, offsetFloats * 4);
      }
    };

    bindAttr('aPos', 3, 0);
    bindAttr('aNormal', 3, 3);
    bindAttr('aColor', 3, 6);
    bindAttr('aPlateId', 1, 9);

    const span = Math.max(model.widthMm, model.heightMm);
    const radius = (span * 1.28) / zoomFactor;
    const elevRad = (Math.max(6, Math.min(89.5, elevationDeg)) * Math.PI) / 180;
    const yawRad = (yawDeg * Math.PI) / 180;

    const eyeX = radius * Math.cos(elevRad) * Math.sin(yawRad);
    const eyeY = -radius * Math.cos(elevRad) * Math.cos(yawRad);
    const eyeZ = radius * Math.sin(elevRad);

    const aspect = canvas.width / Math.max(1, canvas.height);
    const proj = perspectiveMatrix((38 * Math.PI) / 180, aspect, 1.0, span * 10);
    const view = lookAtMatrix(eyeX, eyeY, eyeZ, 0, 0, explodeMm * 0.65, 0, 0, 1);

    const lightRad = (lightAzimuthDeg * Math.PI) / 180;
    const lx = Math.cos(lightRad) * 0.76;
    const ly = Math.sin(lightRad) * 0.76;
    const lz = 0.65;

    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'uProj'), false, proj);
    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'uView'), false, view);
    gl.uniform3f(
      gl.getUniformLocation(program, 'uCenter'),
      model.widthMm * 0.5,
      model.heightMm * 0.5,
      model.maxZMm * 0.35
    );
    gl.uniform1f(gl.getUniformLocation(program, 'uExplodeMm'), explodeMm);
    gl.uniform3f(gl.getUniformLocation(program, 'uEyePos'), eyeX, eyeY, eyeZ);
    gl.uniform3f(gl.getUniformLocation(program, 'uKeyLightDir'), lx, ly, lz);

    gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
  }, [
    model,
    whiteColor,
    blackColor,
    glyphColor,
    visiblePlates,
    yawDeg,
    elevationDeg,
    zoomFactor,
    lightAzimuthDeg,
    explodeMm,
  ]);

  const totalTriangles =
    model.whiteMesh.triangleCount +
    model.blackMesh.triangleCount +
    model.glyphMesh.triangleCount;

  return (
    <div className="preview-stage" style={{ flexDirection: 'column', padding: 0 }}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: 380,
          cursor: 'grab',
          touchAction: 'none',
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragState.current = { active: true, lastX: e.clientX, lastY: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!dragState.current.active) return;
          const dx = e.clientX - dragState.current.lastX;
          const dy = e.clientY - dragState.current.lastY;
          dragState.current.lastX = e.clientX;
          dragState.current.lastY = e.clientY;
          setYawDeg((y) => y + dx * 0.55);
          setElevationDeg((el) => Math.max(8, Math.min(89.5, el + dy * 0.45)));
        }}
        onPointerUp={() => {
          dragState.current.active = false;
        }}
        onWheel={(e) => {
          e.preventDefault();
          setZoomFactor((z) => Math.max(0.55, Math.min(2.6, z * (e.deltaY < 0 ? 1.09 : 0.92))));
        }}
      >
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', display: 'block' }}
        />

        {/* Top-left camera presets */}
        <div
          style={{
            position: 'absolute',
            top: 10,
            left: 10,
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className="chip-btn"
            onClick={() => {
              setYawDeg(-36);
              setElevationDeg(46);
              setZoomFactor(1.08);
            }}
          >
            Sculptural Angle
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() => {
              setYawDeg(-22);
              setElevationDeg(22);
              setZoomFactor(1.25);
            }}
          >
            Low Grazing Light
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() => {
              setYawDeg(0);
              setElevationDeg(89.4);
              setZoomFactor(1.05);
              setExplodeMm(0);
            }}
          >
            Top Scan View
          </button>
        </div>

        {/* Top-right mesh telemetry badge */}
        <div
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            fontSize: '0.7rem',
            padding: '4px 8px',
            borderRadius: 6,
            background: 'rgba(11, 15, 23, 0.8)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
            pointerEvents: 'none',
          }}
        >
          {totalTriangles.toLocaleString()} tris • Peak Z {model.maxZMm.toFixed(2)} mm
        </div>
      </div>

      {/* Bottom 3D Lighting & Explode Toolbar */}
      <div
        style={{
          width: '100%',
          padding: '10px 14px',
          background: 'rgba(15, 23, 42, 0.92)',
          borderTop: '1px solid var(--border-subtle)',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr auto',
          gap: 12,
          alignItems: 'center',
        }}
      >
        <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
          <Sun size={14} color="#fbbf24" />
          <span style={{ whiteSpace: 'nowrap' }}>Sun Glint</span>
          <input
            type="range"
            className="range-input"
            min={0}
            max={360}
            value={lightAzimuthDeg}
            onChange={(e) => setLightAzimuthDeg(Number(e.target.value))}
          />
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
          <span style={{ whiteSpace: 'nowrap' }}>Explode Z ({explodeMm.toFixed(0)}mm)</span>
          <input
            type="range"
            className="range-input"
            min={0}
            max={18}
            step={0.5}
            value={explodeMm}
            onChange={(e) => setExplodeMm(Number(e.target.value))}
          />
        </label>

        <button
          type="button"
          className="chip-btn"
          title="Reset 3D camera"
          onClick={() => {
            setYawDeg(-36);
            setElevationDeg(46);
            setZoomFactor(1.08);
            setExplodeMm(0);
          }}
        >
          <RotateCcw size={13} />
        </button>
      </div>
    </div>
  );
};
