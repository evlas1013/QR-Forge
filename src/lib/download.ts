import JSZip from 'jszip';
import {
  serializeBundleToBinaryStl,
  serializeBundleToObjMtl,
  serializeMeshToBinaryStl,
  type Full3DModelBundle,
  type Mesh3D,
} from './mesh3dGenerator';
import type { PlateSvgBundle } from './svgPlates';

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  downloadBlob(filename, blob);
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadMeshStl(filename: string, mesh: Mesh3D): void {
  const buffer = serializeMeshToBinaryStl(mesh);
  downloadBlob(filename, new Blob([buffer], { type: 'model/stl' }));
}

export function downloadCombinedStl(filename: string, model: Full3DModelBundle): void {
  const buffer = serializeBundleToBinaryStl(model);
  downloadBlob(filename, new Blob([buffer], { type: 'model/stl' }));
}

export async function downloadBambuStlZip(
  baseName: string,
  model: Full3DModelBundle
): Promise<void> {
  const zip = new JSZip();
  zip.file(`${baseName}-white-plate.stl`, serializeMeshToBinaryStl(model.whiteMesh));
  zip.file(`${baseName}-black-plate.stl`, serializeMeshToBinaryStl(model.blackMesh));
  if (model.glyphMesh.triangleCount > 0) {
    zip.file(`${baseName}-glyph-plate.stl`, serializeMeshToBinaryStl(model.glyphMesh));
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(`${baseName}-bambu-stls.zip`, blob);
}

export function downloadCombinedObj(
  baseName: string,
  model: Full3DModelBundle,
  colors: { white: string; black: string; glyph: string }
): void {
  const mtlName = `${baseName}-all-plates-3d.mtl`;
  const { obj } = serializeBundleToObjMtl(model, mtlName, colors);
  downloadTextFile(`${baseName}-all-plates-3d.obj`, obj, 'model/obj');
}

export async function downloadBlenderZipBundle(
  baseName: string,
  svgBundle: PlateSvgBundle,
  model3D: Full3DModelBundle,
  colors: { white: string; black: string; glyph: string },
  includeScript: boolean,
  exportMode: 'layered' | 'inlay',
  varianceEnabled: boolean
): Promise<void> {
  const zip = new JSZip();

  // 1. 3D Sculpted Meshes (STL + Multi-object OBJ/MTL with height variance & angled top faces)
  const folder3d = zip.folder('3d-meshes-stl-obj');
  if (folder3d) {
    folder3d.file(
      `${baseName}-white-plate.stl`,
      serializeMeshToBinaryStl(model3D.whiteMesh)
    );
    folder3d.file(
      `${baseName}-black-plate.stl`,
      serializeMeshToBinaryStl(model3D.blackMesh)
    );
    if (model3D.glyphMesh.triangleCount > 0) {
      folder3d.file(
        `${baseName}-glyph-plate.stl`,
        serializeMeshToBinaryStl(model3D.glyphMesh)
      );
    }

    const mtlName = `${baseName}-all-plates-3d.mtl`;
    const { obj, mtl } = serializeBundleToObjMtl(model3D, mtlName, colors);
    folder3d.file(`${baseName}-all-plates-3d.obj`, obj);
    folder3d.file(mtlName, mtl);
  }

  // 2. 2D Vector Curves (SVG plates)
  const folderSvg = zip.folder('2d-vector-plates-svg');
  if (folderSvg) {
    folderSvg.file(`${baseName}-white-plate.svg`, svgBundle.whiteSvg);
    folderSvg.file(`${baseName}-black-plate.svg`, svgBundle.blackSvg);
    if (svgBundle.glyphPathD.length > 0) {
      folderSvg.file(`${baseName}-glyph-plate.svg`, svgBundle.glyphSvg);
    }
    folderSvg.file(`${baseName}-all-plates-layered.svg`, svgBundle.combinedLayeredSvg);
  }

  if (includeScript) {
    zip.file('extrude_plates_blender.py', svgBundle.blenderHelperPy);
  }

  const readme = [
    `QR FORGE 3D — SCULPTURAL 3D MESH & BLENDER VECTOR GUIDE`,
    `========================================================`,
    `Physical Footprint : ${svgBundle.widthMm.toFixed(1)} mm x ${svgBundle.heightMm.toFixed(1)} mm`,
    `Peak 3D Z-Height   : ${model3D.maxZMm.toFixed(2)} mm`,
    `3D Art Variance    : ${
      varianceEnabled
        ? 'ENABLED (Varied block heights + randomly angled planar top facets)'
        : 'Flat standard extrusion'
    }`,
    `Plate Architecture : ${
      exportMode === 'layered'
        ? 'Layered Stack (Solid white base + raised black & glyph blocks — supports single-extruder filament swap OR multi-color AMS/MMU)'
        : 'Flush Inlay (White base has exact cutouts; black & glyph columns anchor at Z=0 and rise into 3D relief)'
    }`,
    ``,
    `FOLDER 1: 3d-meshes-stl-obj/  (RECOMMENDED FOR 3D TEXTURE & TILTED FACETS)`,
    `--------------------------------------------------------------------------`,
    `- ${baseName}-all-plates-3d.obj (+ .mtl) : Import into Blender (File -> Import -> Wavefront .obj with Forward=Y, Up=Z)`,
    `  -> Creates 3 separate pre-aligned, pre-colored 3D Mesh objects: White_Plate, Black_Plate, Glyph_Plate!`,
    `- ${baseName}-white-plate.stl            : Watertight binary STL in millimeters (White filament)`,
    `- ${baseName}-black-plate.stl            : Watertight binary STL with faceted block heights & tilted top faces (Black filament)`,
    model3D.glyphMesh.triangleCount > 0
      ? `- ${baseName}-glyph-plate.stl            : Watertight binary STL for center glyph (Accent or Black filament)`
      : `- (Center glyph disabled)`,
    `  -> Tip for Bambu Studio / PrusaSlicer / OrcaSlicer: Select all 3 .stl files at once, drag onto build plate,`,
    `     and click "Yes" when asked "Load these files as a single object with multiple parts?" — alignment is 100% automatic!`,
    ``,
    `FOLDER 2: 2d-vector-plates-svg/  (FLAT 2D MANIFOLD CURVES FOR BLENDER)`,
    `----------------------------------------------------------------------`,
    `- Individual & combined 1:1 millimeter SVG curves (zero strokes, merged manifold paths).`,
    '',
  ].join('\n');

  zip.file('README-BLENDER.txt', readme);

  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(`${baseName}-3d-art-bundle.zip`, blob);
}
