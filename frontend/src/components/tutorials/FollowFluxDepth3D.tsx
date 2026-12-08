import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import {
  selectRenderableFieldLinePolylines,
  stitchFieldLineSegments,
  type FieldLinePathPoint,
  type FieldLinePathSegment,
} from './fieldLineStitching';
import type { FieldLineContourLevel, FollowFluxFieldData, FollowFluxMetrics } from './lessonSolveTypes';
import './follow-flux-three.css';

interface FollowFluxDepth3DProps {
  data: FollowFluxFieldData;
  depthMm: number;
  metrics: FollowFluxMetrics;
  onDepthChange: (depthMm: number) => void;
  onUnavailable?: () => void;
  /**
   * The learner's flux gate, as its two ends in the 2D slice (mm). Here it is
   * drawn as what it really is: a window, the gate's length by the stack depth.
   */
  gate?: readonly [readonly [number, number], readonly [number, number]];
}

const MAGNET_WIDTH_MM = 36;
const MAGNET_HEIGHT_MM = 12;
const BACKGROUND = 0x0e1015;
const STEEL_DIMENSIONS = {
  bar: { widthMm: 8, heightMm: 28 },
  plate: { widthMm: 28, heightMm: 8 },
  puck: { widthMm: 16, heightMm: 16 },
} as const;

interface OrientedContour {
  points: FieldLinePathPoint[];
  closed: boolean;
  lengthMm: number;
  strengthT: number | null;
}

function addEdges(target: THREE.Group, mesh: THREE.Mesh, color: number, opacity = 0.58) {
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry, 24),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
  );
  edges.position.copy(mesh.position);
  edges.rotation.copy(mesh.rotation);
  target.add(edges);
}

function labelPlane(text: string, color: string, textures: THREE.Texture[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 192;
  const context = canvas.getContext('2d');
  if (context) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = color;
    context.font = '800 112px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, canvas.width / 2, canvas.height / 2 + 6);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  textures.push(texture);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), material);
  plane.renderOrder = 8;
  return plane;
}

function addMagnet(
  target: THREE.Group,
  xMm: number,
  yMm: number,
  angleDeg: number,
  depthMm: number,
  textures: THREE.Texture[],
) {
  const magnet = new THREE.Group();
  magnet.position.set(xMm, yMm, 0);
  magnet.rotation.z = angleDeg * Math.PI / 180;
  target.add(magnet);

  const south = new THREE.Mesh(
    new THREE.BoxGeometry(MAGNET_WIDTH_MM / 2, MAGNET_HEIGHT_MM, depthMm),
    new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x1e3a8a,
      emissiveIntensity: 0.14,
      metalness: 0.24,
      roughness: 0.36,
    }),
  );
  south.position.x = -MAGNET_WIDTH_MM / 4;
  south.castShadow = true;
  south.receiveShadow = true;
  magnet.add(south);
  addEdges(magnet, south, 0x93c5fd);

  const north = new THREE.Mesh(
    new THREE.BoxGeometry(MAGNET_WIDTH_MM / 2, MAGNET_HEIGHT_MM, depthMm),
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.14,
      metalness: 0.24,
      roughness: 0.36,
    }),
  );
  north.position.x = MAGNET_WIDTH_MM / 4;
  north.castShadow = true;
  north.receiveShadow = true;
  magnet.add(north);
  addEdges(magnet, north, 0xfca5a5);

  const southFront = labelPlane('S', '#eff6ff', textures);
  southFront.position.set(-MAGNET_WIDTH_MM / 4, 0, depthMm / 2 + 0.08);
  magnet.add(southFront);
  const northFront = labelPlane('N', '#fff7ed', textures);
  northFront.position.set(MAGNET_WIDTH_MM / 4, 0, depthMm / 2 + 0.08);
  magnet.add(northFront);

  const southBack = labelPlane('S', '#eff6ff', textures);
  southBack.position.set(-MAGNET_WIDTH_MM / 4, 0, -depthMm / 2 - 0.08);
  southBack.rotation.y = Math.PI;
  magnet.add(southBack);
  const northBack = labelPlane('N', '#fff7ed', textures);
  northBack.position.set(MAGNET_WIDTH_MM / 4, 0, -depthMm / 2 - 0.08);
  northBack.rotation.y = Math.PI;
  magnet.add(northBack);

  return magnet;
}

function addSteel(target: THREE.Group, data: FollowFluxFieldData, depthMm: number) {
  const steel = new THREE.Group();
  steel.position.set(data.steel_center_x_mm, data.steel_center_y_mm, 0);
  steel.rotation.z = data.steel_angle_deg * Math.PI / 180;
  target.add(steel);
  const dimensions = STEEL_DIMENSIONS[data.steel_shape];
  const material = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    emissive: 0x111827,
    emissiveIntensity: 0.08,
    metalness: 0.48,
    roughness: 0.4,
  });
  const geometry = data.steel_shape === 'puck'
    ? new THREE.CylinderGeometry(dimensions.widthMm / 2, dimensions.widthMm / 2, depthMm, 48)
    : new THREE.BoxGeometry(dimensions.widthMm, dimensions.heightMm, depthMm);
  const body = new THREE.Mesh(geometry, material);
  if (data.steel_shape === 'puck') body.rotation.x = Math.PI / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  steel.add(body);
  addEdges(steel, body, 0x94a3b8, 0.72);
}

function addFluxSurface(target: THREE.Group, data: FollowFluxFieldData, depthMm: number) {
  const surfaceGroup = new THREE.Group();
  surfaceGroup.position.set(data.magnet_center_x_mm, data.magnet_center_y_mm, 0);
  surfaceGroup.rotation.z = data.magnet_angle_deg * Math.PI / 180;
  target.add(surfaceGroup);
  const geometry = new THREE.PlaneGeometry(depthMm, MAGNET_HEIGHT_MM);
  const surface = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  surface.rotation.y = Math.PI / 2;
  surface.position.x = MAGNET_WIDTH_MM / 2 + 0.12;
  surface.renderOrder = 5;
  surfaceGroup.add(surface);
  const border = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.95 }),
  );
  border.rotation.copy(surface.rotation);
  border.position.copy(surface.position);
  border.renderOrder = 6;
  surfaceGroup.add(border);
}

/** The flux gate as a window: its length in the slice, by the depth of the stack. */
function addGateWindow(
  target: THREE.Group,
  gate: readonly [readonly [number, number], readonly [number, number]],
  depthMm: number,
) {
  const [[ax, ay], [bx, by]] = gate;
  const length = Math.hypot(bx - ax, by - ay);
  if (length <= 0) return;
  const group = new THREE.Group();
  group.position.set((ax + bx) / 2, (ay + by) / 2, 0);
  group.rotation.z = Math.atan2(by - ay, bx - ax);
  target.add(group);
  const geometry = new THREE.PlaneGeometry(length, depthMm);
  const window3d = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }),
  );
  // PlaneGeometry lies in x-y; stand it up so its second side runs into the stack (z).
  window3d.rotation.x = Math.PI / 2;
  window3d.renderOrder = 7;
  group.add(window3d);
  const border = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: 0xa7f3d0 }),
  );
  border.rotation.copy(window3d.rotation);
  border.renderOrder = 8;
  group.add(border);
}

/** Orient a stitched polyline so its vertex order runs strictly along the solved B direction. */
function orientPolylineAlongField(
  points: FieldLinePathPoint[],
  level: FieldLineContourLevel,
): FieldLinePathPoint[] {
  const bxArr = level.segment_bx_t;
  const byArr = level.segment_by_t;
  if (!bxArr || !byArr || points.length < 2 || level.segments_mm.length === 0) return points;

  const sampleCount = Math.min(12, points.length - 1);
  const stride = Math.max(1, Math.floor((points.length - 1) / sampleCount));
  let alignmentSum = 0;

  for (let i = 0; i < points.length - 1; i += stride) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const tx = x2 - x1;
    const ty = y2 - y1;
    const segLen = Math.hypot(tx, ty);
    if (segLen < 1e-6) continue;
    const mx = (x1 + x2) * 0.5;
    const my = (y1 + y2) * 0.5;

    let bestDistSq = 16; // within 4 mm
    let bestIndex = -1;
    for (let s = 0; s < level.segments_mm.length; s += 1) {
      const [sx1, sy1, sx2, sy2] = level.segments_mm[s];
      const smx = (sx1 + sx2) * 0.5;
      const smy = (sy1 + sy2) * 0.5;
      const dSq = (smx - mx) ** 2 + (smy - my) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIndex = s;
      }
    }
    if (bestIndex >= 0) {
      const bx = bxArr[bestIndex];
      const by = byArr[bestIndex];
      const bMag = Math.hypot(bx, by);
      if (Number.isFinite(bMag) && bMag > 1e-9) {
        alignmentSum += (tx * bx + ty * by) / (segLen * bMag);
      }
    }
  }

  return alignmentSum < 0 ? [...points].reverse() : points;
}

/** Test whether a 2D point sits inside a rotated box (with small padding). */
function insideRotatedRect(
  px: number,
  py: number,
  cx: number,
  cy: number,
  angleDeg: number,
  halfW: number,
  halfH: number,
): boolean {
  const rad = (-angleDeg * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  return Math.abs(lx) <= halfW && Math.abs(ly) <= halfH;
}

function insideSolidBody(px: number, py: number, data: FollowFluxFieldData): boolean {
  const pad = 0.9;
  if (insideRotatedRect(
    px, py,
    data.magnet_center_x_mm, data.magnet_center_y_mm, data.magnet_angle_deg,
    MAGNET_WIDTH_MM / 2 + pad, MAGNET_HEIGHT_MM / 2 + pad,
  )) {
    return true;
  }
  if (data.magnet2_enabled && insideRotatedRect(
    px, py,
    data.magnet2_center_x_mm ?? 20, data.magnet2_center_y_mm ?? 0, data.magnet2_angle_deg ?? 0,
    MAGNET_WIDTH_MM / 2 + pad, MAGNET_HEIGHT_MM / 2 + pad,
  )) {
    return true;
  }
  if (data.steel_return) {
    const dims = STEEL_DIMENSIONS[data.steel_shape];
    if (data.steel_shape === 'puck') {
      const r = dims.widthMm / 2 + pad;
      if ((px - data.steel_center_x_mm) ** 2 + (py - data.steel_center_y_mm) ** 2 <= r * r) {
        return true;
      }
    } else if (insideRotatedRect(
      px, py,
      data.steel_center_x_mm, data.steel_center_y_mm, data.steel_angle_deg,
      dims.widthMm / 2 + pad, dims.heightMm / 2 + pad,
    )) {
      return true;
    }
  }
  return false;
}

/** Sample a point and unit tangent along a polyline at normalized arc-length fraction [0, 1]. */
function samplePolylineAtFraction(
  points: readonly FieldLinePathPoint[],
  fraction: number,
): { x: number; y: number; dx: number; dy: number } | null {
  if (points.length < 2) return null;
  let total = 0;
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    cum.push(total);
  }
  if (total < 1e-6) return null;
  const target = Math.max(0, Math.min(1, fraction)) * total;
  let idx = 1;
  while (idx < cum.length - 1 && cum[idx] < target) idx += 1;
  const segLen = cum[idx] - cum[idx - 1];
  const t = segLen > 1e-9 ? (target - cum[idx - 1]) / segLen : 0;
  const [x1, y1] = points[idx - 1];
  const [x2, y2] = points[idx];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return null;
  return {
    x: x1 + dx * t,
    y: y1 + dy * t,
    dx: dx / len,
    dy: dy / len,
  };
}

/** Stitch all solved contour levels into smooth, connected, B-oriented 2D polylines. */
function buildOrientedContours(
  data: FollowFluxFieldData,
  domainBounds: { xMin: number; xMax: number; yMin: number; yMax: number },
): OrientedContour[] {
  const levels = data.contour_levels ?? [];
  if (levels.length === 0) return [];
  const levelStep = Math.max(1, Math.ceil(levels.length / 22));
  const selectedLevels = levels.filter((_, index) => index % levelStep === 0);
  const wallMargin = 2.5;
  const contours: OrientedContour[] = [];
  const wallClippedFallback: OrientedContour[] = [];

  for (const level of selectedLevels) {
    if (!level.segments_mm.length) continue;
    const segments: FieldLinePathSegment[] = level.segments_mm.map(([x1, y1, x2, y2], idx) => ({
      x1,
      y1,
      x2,
      y2,
      bMagT: level.segment_b_mag_t?.[idx],
    }));
    const stitched = stitchFieldLineSegments(segments, {
      coreLoopKeepPerLevel: 4,
      suppressClosedLoopsInsideRadiusMm: 0,
      smoothPasses: 2,
    });
    const polylines = selectRenderableFieldLinePolylines(stitched, 4);
    for (const polyline of polylines) {
      if (polyline.points.length < 3 || polyline.lengthMm < 4) continue;
      let touchesWall = false;
      let nearWallCount = 0;
      for (const [px, py] of polyline.points) {
        if (
          px <= domainBounds.xMin + wallMargin
          || px >= domainBounds.xMax - wallMargin
          || py <= domainBounds.yMin + wallMargin
          || py >= domainBounds.yMax - wallMargin
        ) {
          touchesWall = true;
          nearWallCount += 1;
        }
      }
      if (nearWallCount > polyline.points.length * 0.35) continue;

      const oriented = orientPolylineAlongField(polyline.points, level);
      const entry: OrientedContour = {
        points: oriented,
        closed: polyline.closed,
        lengthMm: polyline.lengthMm,
        strengthT: polyline.strengthT,
      };
      if (touchesWall) {
        wallClippedFallback.push(entry);
      } else {
        contours.push(entry);
      }
    }
  }

  return contours.length >= 6 ? contours : [...contours, ...wallClippedFallback];
}

function addSolvedField(
  target: THREE.Group,
  data: FollowFluxFieldData,
  depthMm: number,
  domainBounds: { xMin: number; xMax: number; yMin: number; yMax: number },
  resolution: THREE.Vector2,
  animatedMaterials: Array<{ material: LineMaterial; baseOpacity: number }>,
) {
  const contours = buildOrientedContours(data, domainBounds);
  if (contours.length === 0) return;

  const halfDepth = depthMm / 2;

  // 1. Translucent 3D extruded flux-sheet ribbons spanning [-depthMm/2, +depthMm/2].
  //    In 2D-extruded FEA, each iso-Az contour is literally a 3D flux sheet running through Z.
  const ribbonPositions: number[] = [];
  const ribbonColors: number[] = [];
  const strengths = contours
    .map((c) => c.strengthT)
    .filter((v): v is number => v !== null && Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  const lowB = strengths.length ? strengths[Math.floor((strengths.length - 1) * 0.15)] : 0;
  const highB = strengths.length ? strengths[Math.floor((strengths.length - 1) * 0.92)] : 1;
  const lowColor = new THREE.Color(0x94a3b8);
  const highColor = new THREE.Color(0xe0f2fe);
  const scratchColor = new THREE.Color();

  for (const contour of contours) {
    const pts = contour.points;
    const norm = contour.strengthT !== null && highB > lowB
      ? Math.max(0, Math.min(1, (contour.strengthT - lowB) / (highB - lowB)))
      : 0.45;
    scratchColor.copy(lowColor).lerp(highColor, norm);
    // Stride vertices slightly for ribbon smoothness without excessive triangle count.
    const step = pts.length > 140 ? 2 : 1;
    const ribbonPts: FieldLinePathPoint[] = [];
    for (let i = 0; i < pts.length; i += step) ribbonPts.push(pts[i]);
    const lastPt = pts[pts.length - 1];
    if (ribbonPts[ribbonPts.length - 1] !== lastPt) ribbonPts.push(lastPt);

    for (let i = 0; i < ribbonPts.length - 1; i += 1) {
      const [x1, y1] = ribbonPts[i];
      const [x2, y2] = ribbonPts[i + 1];
      // Two triangles forming one quad across [-halfDepth, +halfDepth]
      ribbonPositions.push(
        x1, y1, -halfDepth,
        x2, y2, -halfDepth,
        x2, y2, halfDepth,
        x1, y1, -halfDepth,
        x2, y2, halfDepth,
        x1, y1, halfDepth,
      );
      for (let v = 0; v < 6; v += 1) {
        ribbonColors.push(scratchColor.r, scratchColor.g, scratchColor.b);
      }
    }
  }

  if (ribbonPositions.length > 0) {
    const ribbonGeometry = new THREE.BufferGeometry();
    ribbonGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ribbonPositions, 3));
    ribbonGeometry.setAttribute('color', new THREE.Float32BufferAttribute(ribbonColors, 3));
    const ribbonMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.075,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ribbons = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
    ribbons.renderOrder = 2;
    target.add(ribbons);
  }

  // 2. Crisp connected white field lines on stacked 3D Z-planes across the full stack depth.
  //    Mid-plane leads with bright white contours; front/back edges frame each 3D flux sheet.
  const zLayers: Array<{ z: number; opacity: number; width: number; color: number; order: number }> =
    depthMm >= 14
      ? [
          { z: -halfDepth + 0.12, opacity: 0.38, width: 1.0, color: 0xcbd5e1, order: 3 },
          { z: -halfDepth * 0.5, opacity: 0.24, width: 0.9, color: 0xcbd5e1, order: 3 },
          { z: 0, opacity: 0.92, width: 1.55, color: 0xffffff, order: 4 },
          { z: halfDepth * 0.5, opacity: 0.24, width: 0.9, color: 0xcbd5e1, order: 3 },
          { z: halfDepth - 0.12, opacity: 0.54, width: 1.12, color: 0xe2e8f0, order: 4 },
        ]
      : [
          { z: -halfDepth + 0.12, opacity: 0.38, width: 1.0, color: 0xcbd5e1, order: 3 },
          { z: 0, opacity: 0.92, width: 1.55, color: 0xffffff, order: 4 },
          { z: halfDepth - 0.12, opacity: 0.54, width: 1.12, color: 0xe2e8f0, order: 4 },
        ];

  for (const layer of zLayers) {
    const pairs: number[] = [];
    for (const contour of contours) {
      const pts = contour.points;
      for (let i = 1; i < pts.length; i += 1) {
        pairs.push(
          pts[i - 1][0], pts[i - 1][1], layer.z,
          pts[i][0], pts[i][1], layer.z,
        );
      }
    }
    if (pairs.length === 0) continue;
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(pairs);
    const material = new LineMaterial({
      color: layer.color,
      linewidth: layer.width,
      transparent: true,
      opacity: layer.opacity,
      depthWrite: false,
    });
    material.resolution = resolution;
    const lines = new LineSegments2(geometry, material);
    lines.renderOrder = layer.order;
    target.add(lines);
    animatedMaterials.push({ material, baseOpacity: layer.opacity });
  }

  // 3. Crisp white 3D cone arrowheads riding directly ON the connected field lines
  //    (clean density: 2 on the mid-plane + staggered front/back cones to reinforce 3D depth).
  const arrowSpecs: Array<{ x: number; y: number; z: number; dx: number; dy: number }> = [];
  const pushArrow = (contour: OrientedContour, frac: number, z: number) => {
    const sample = samplePolylineAtFraction(contour.points, frac);
    if (!sample) return;
    if (insideSolidBody(sample.x, sample.y, data)) return;
    arrowSpecs.push({
      x: sample.x,
      y: sample.y,
      z,
      dx: sample.dx,
      dy: sample.dy,
    });
  };

  contours.forEach((contour, contourIndex) => {
    const offset = ((contourIndex % 4) * 0.06);
    pushArrow(contour, (0.28 + offset) % 1, 0);
    pushArrow(contour, (0.76 + offset) % 1, 0);
    if (depthMm >= 7 && contourIndex % 2 === 0) {
      pushArrow(contour, (0.52 + offset) % 1, halfDepth - 0.12);
      pushArrow(contour, (0.08 + offset) % 1, -halfDepth + 0.12);
    }
  });

  if (arrowSpecs.length > 0) {
    const coneGeometry = new THREE.ConeGeometry(0.54, 1.9, 10);
    const coneMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const arrows = new THREE.InstancedMesh(coneGeometry, coneMaterial, arrowSpecs.length);
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    const mat = new THREE.Matrix4();

    arrowSpecs.forEach((spec, index) => {
      pos.set(spec.x, spec.y, spec.z);
      dir.set(spec.dx, spec.dy, 0).normalize();
      quat.setFromUnitVectors(up, dir);
      mat.compose(pos, quat, scale);
      arrows.setMatrixAt(index, mat);
    });
    arrows.instanceMatrix.needsUpdate = true;
    arrows.renderOrder = 7;
    target.add(arrows);
  }
}

function formatMicroWebers(value?: number) {
  return value === undefined ? '—' : `${(value * 1e6).toFixed(1)} µWb`;
}

export const FollowFluxDepth3D: React.FC<FollowFluxDepth3DProps> = ({
  data,
  depthMm,
  metrics,
  onDepthChange,
  onUnavailable,
  gate,
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const resetViewRef = React.useRef<() => void>(() => undefined);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    let xMin = Number.POSITIVE_INFINITY;
    let xMax = Number.NEGATIVE_INFINITY;
    let yMin = Number.POSITIVE_INFINITY;
    let yMax = Number.NEGATIVE_INFINITY;
    data.nodes_mm.forEach(([x, y]) => {
      xMin = Math.min(xMin, x);
      xMax = Math.max(xMax, x);
      yMin = Math.min(yMin, y);
      yMax = Math.max(yMax, y);
    });
    if (!Number.isFinite(xMin)) {
      xMin = -60;
      xMax = 60;
      yMin = -45;
      yMax = 45;
    }
    const domainBounds = { xMin, xMax, yMin, yMax };
    const center = new THREE.Vector3((xMin + xMax) / 2, (yMin + yMax) / 2, 0);
    const span = Math.max(xMax - xMin, yMax - yMin, 80);
    scene.fog = new THREE.Fog(BACKGROUND, span * 1.85, span * 3.6);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, span * 8);
    const initialCameraPosition = new THREE.Vector3(
      center.x + span * 0.76,
      center.y + span * 0.54,
      span * 1.04,
    );
    camera.position.copy(initialCameraPosition);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      onUnavailable?.();
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const environmentTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = 0.42;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(center);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = span * 0.42;
    controls.maxDistance = span * 2.9;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI - 0.12;
    controls.update();
    resetViewRef.current = () => {
      camera.position.copy(initialCameraPosition);
      controls.target.copy(center);
      controls.update();
    };

    scene.add(new THREE.HemisphereLight(0xf3f5f7, 0x15161b, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 1.85);
    key.position.set(center.x + span, center.y + span, span * 1.3);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xf59e0b, 0.65);
    rim.position.set(center.x - span, center.y, -span);
    scene.add(rim);

    const resolution = new THREE.Vector2(
      Math.max(container.clientWidth, 1),
      Math.max(container.clientHeight, 1),
    );

    const model = new THREE.Group();
    scene.add(model);
    const labelTextures: THREE.Texture[] = [];
    const animatedMaterials: Array<{ material: LineMaterial; baseOpacity: number }> = [];
    addSolvedField(model, data, depthMm, domainBounds, resolution, animatedMaterials);
    addMagnet(
      model,
      data.magnet_center_x_mm,
      data.magnet_center_y_mm,
      data.magnet_angle_deg,
      depthMm,
      labelTextures,
    );
    if (data.magnet2_enabled) {
      addMagnet(
        model,
        data.magnet2_center_x_mm ?? 20,
        data.magnet2_center_y_mm ?? 0,
        data.magnet2_angle_deg ?? 0,
        depthMm,
        labelTextures,
      );
    }
    if (data.steel_return) addSteel(model, data, depthMm);
    if (metrics.north_face_flux_wb !== undefined) addFluxSurface(model, data, depthMm);
    if (gate) addGateWindow(model, gate, depthMm);

    const grid = new THREE.GridHelper(span * 1.35, 24, 0x262a33, 0x1a1c22);
    grid.rotation.x = Math.PI / 2;
    grid.position.set(center.x, center.y, -depthMm / 2 - 2.5);
    const gridMaterial = grid.material as THREE.Material;
    gridMaterial.transparent = true;
    gridMaterial.opacity = 0.24;
    scene.add(grid);

    const axes = new THREE.AxesHelper(Math.min(18, span * 0.14));
    axes.position.set(xMin + span * 0.1, yMin + span * 0.08, -depthMm / 2);
    scene.add(axes);

    const resize = () => {
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);
      renderer.setSize(width, height, false);
      resolution.set(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    let animationFrame = 0;
    const startedAt = performance.now();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const render = () => {
      const pulse = reduceMotion
        ? 1
        : 0.92 + Math.sin((performance.now() - startedAt) * 0.0022) * 0.08;
      animatedMaterials.forEach(({ material, baseOpacity }) => {
        material.opacity = baseOpacity * pulse;
      });
      controls.update();
      renderer.render(scene, camera);
      animationFrame = window.requestAnimationFrame(render);
    };
    render();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      resetViewRef.current = () => undefined;
      controls.dispose();
      scene.traverse((object) => {
        if (
          object instanceof THREE.Mesh
          || object instanceof THREE.Line
          || object instanceof THREE.LineSegments
          || object instanceof THREE.GridHelper
          || object instanceof THREE.AxesHelper
        ) {
          object.geometry?.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      labelTextures.forEach((texture) => texture.dispose());
      environmentTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [data, depthMm, gate, metrics.north_face_flux_wb, onUnavailable]);

  const fixtureLabel = data.magnet2_enabled
    ? 'Two magnets'
    : data.steel_return ? 'Magnet + steel' : 'Open air';

  return (
    <section id="follow-flux-depth-inset" className="follow-flux-depth-three" aria-label="Interactive three-dimensional field depth view">
      <div className="follow-flux-depth-three-legend" aria-hidden="true">
        <strong>{fixtureLabel}</strong>
        <span className="is-magnet">N / S magnet</span>
        {data.steel_return ? <span className="is-steel">M350-50A steel</span> : null}
        <span className="is-field">Solved field</span>
        <span className="is-surface">Flux surface</span>
        {gate ? (
          <span className="is-gate">
            Your flux gate · {Math.hypot(gate[1][0] - gate[0][0], gate[1][1] - gate[0][1]).toFixed(0)} × {depthMm} mm window
          </span>
        ) : null}
      </div>
      <button type="button" className="follow-flux-depth-three-reset" onClick={() => resetViewRef.current()}>
        Reset view
      </button>
      <div
        ref={containerRef}
        className="follow-flux-depth-three-canvas"
        role="img"
        aria-label={`Interactive three-dimensional ${fixtureLabel.toLowerCase()} view with ${depthMm} millimeters of physical depth, connected solved field sheets extruded through the stack, and a north-face flux surface`}
      />
      <div className="follow-flux-depth-three-hint">Drag to orbit · Scroll to zoom · 2D FEA extruded through Z</div>
      <div className="follow-flux-depth-three-controls">
        <label>
          <span><strong>Stack depth</strong><em>{depthMm} mm</em></span>
          <input
            type="range"
            min={5}
            max={20}
            step={1}
            value={depthMm}
            onChange={(event) => onDepthChange(Number(event.currentTarget.value))}
            aria-label={`Physical stack depth ${depthMm} millimeters`}
          />
        </label>
        <div className="follow-flux-depth-three-readout" aria-live="polite">
          <span><b>|B|</b> solved in 2D</span>
          <span><b>Area</b> {metrics.north_face_area_mm2?.toFixed(0) ?? '—'} mm²</span>
          <span><b>&Phi;</b> {formatMicroWebers(metrics.north_face_flux_wb)}</span>
        </div>
      </div>
    </section>
  );
};
