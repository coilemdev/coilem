import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { CountingSurface, Crossing, Vec3 } from './fieldLines';

/**
 * 3D Gaussian counting surface in space (used by Gauss's Law for E and B).
 * Palette matched to the main coilEM motor app:
 * - Charcoal CAD viewport (#0e1015) + subtle floor grid
 * - #ef4444 positive charge / North pole, #3b82f6 negative charge / South pole
 * - #34d399 emerald Gaussian surface (matches Flux Gate)
 * - #fbbf24 amber outbound crossing dots, #60a5fa ice-blue inbound crossing dots
 */

export type SurfaceBody =
  | { kind: 'charge'; position: Vec3; sign: 1 | -1; radius: number }
  | { kind: 'magnet'; length: number; radius: number; centerX?: number };

interface ClosedSurface3DProps {
  lines: readonly Float32Array[];
  lineColor: number;
  /** Thinner, fainter lines for a scene with a great many of them. */
  fine?: boolean;
  bodies: readonly SurfaceBody[];
  surface: CountingSurface | null;
  crossings: readonly Crossing[];
  /** Roughly how far the scene reaches from its center; sets camera and dot sizes. */
  extent: number;
  /** Pulls the initial camera back relative to `extent` without inflating arrowheads or dots. */
  cameraScale?: number;
  label: string;
  onUnavailable?: () => void;
}

const BACKGROUND = 0x0e1015;
const OUT_COLOR = 0xfbbf24;
const IN_COLOR = 0x60a5fa;
const SURFACE_COLOR = 0x34d399;

function makeTextBadge(text: string, color = '#ffffff'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.font = '800 72px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, 64, 68);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  return new THREE.Sprite(material);
}

function disposeGroup(group: THREE.Group) {
  group.traverse((object) => {
    const mesh = object as THREE.Mesh | THREE.Sprite;
    if ('geometry' in mesh && mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material;
    const disposeMat = (m: THREE.Material) => {
      const spriteMat = m as THREE.SpriteMaterial;
      if (spriteMat.map) spriteMat.map.dispose();
      m.dispose();
    };
    if (Array.isArray(material)) material.forEach(disposeMat);
    else if (material) disposeMat(material);
  });
  group.clear();
}

export const ClosedSurface3D: React.FC<ClosedSurface3DProps> = ({
  lines, lineColor, fine = false, bodies, surface, crossings, extent, cameraScale = 1, label, onUnavailable,
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const sceneRef = React.useRef<{ lines: THREE.Group; bodies: THREE.Group; surface: THREE.Group; resolution: THREE.Vector2 } | null>(null);
  const onUnavailableRef = React.useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      onUnavailableRef.current?.();
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    scene.add(new THREE.AmbientLight(0xffffff, 1.35));
    const key = new THREE.DirectionalLight(0xffffff, 1.65);
    key.position.set(2, 3.5, 4);
    scene.add(key);
    const warmRim = new THREE.DirectionalLight(0xf59e0b, 0.45);
    warmRim.position.set(-3, -1, -2);
    scene.add(warmRim);

    // Subtle CAD floor grid matching MagnetAsCoil3D / FollowFluxDepth3D
    const framedExtent = extent * cameraScale;
    const grid = new THREE.GridHelper(framedExtent * 3.2, 16, 0x262936, 0x181b24);
    grid.position.y = -framedExtent * 0.92;
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.45;
    scene.add(grid);

    const camera = new THREE.PerspectiveCamera(34, 1, extent / 200, framedExtent * 40);
    camera.position.set(framedExtent * 1.05, framedExtent * 0.9, framedExtent * 2.5);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = extent * 0.8;
    controls.maxDistance = framedExtent * 7;

    const groups = {
      lines: new THREE.Group(),
      bodies: new THREE.Group(),
      surface: new THREE.Group(),
      resolution: new THREE.Vector2(1, 1),
    };
    scene.add(groups.lines, groups.bodies, groups.surface);
    sceneRef.current = groups;
    setReady(true);

    const resize = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      renderer.setSize(width, height, false);
      groups.resolution.set(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    let frameId = 0;
    const render = () => {
      controls.update();
      renderer.render(scene, camera);
      frameId = window.requestAnimationFrame(render);
    };
    frameId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      disposeGroup(groups.lines);
      disposeGroup(groups.bodies);
      disposeGroup(groups.surface);
      sceneRef.current = null;
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [extent, cameraScale]);

  // Field lines with directional arrowheads
  React.useEffect(() => {
    const groups = sceneRef.current;
    if (!groups) return;
    disposeGroup(groups.lines);
    const pairs: number[] = [];
    const arrowGeometry = new THREE.ConeGeometry(extent * (fine ? 0.009 : 0.015), extent * (fine ? 0.032 : 0.052), 8);
    const arrowMaterial = new THREE.MeshBasicMaterial({ color: lineColor });
    const up = new THREE.Vector3(0, 1, 0);
    for (const line of lines) {
      const visible: number[] = [];
      for (let index = 3; index < line.length; index += 3) {
        if (Math.hypot(line[index], line[index + 1], line[index + 2]) > extent * 2.2) continue;
        pairs.push(line[index - 3], line[index - 2], line[index - 1], line[index], line[index + 1], line[index + 2]);
        visible.push(index);
      }
      const at = visible[Math.floor(visible.length * 0.32)];
      if (at === undefined) continue;
      const arrow = new THREE.Mesh(arrowGeometry, arrowMaterial);
      arrow.position.set(line[at], line[at + 1], line[at + 2]);
      arrow.quaternion.setFromUnitVectors(
        up,
        new THREE.Vector3(line[at] - line[at - 3], line[at + 1] - line[at - 2], line[at + 2] - line[at - 1]).normalize(),
      );
      groups.lines.add(arrow);
    }
    if (pairs.length > 0) {
      const geometry = new LineSegmentsGeometry();
      geometry.setPositions(pairs);
      const material = new LineMaterial({
        color: lineColor,
        linewidth: fine ? 1.05 : 1.7,
        transparent: true,
        opacity: fine ? 0.48 : 0.84,
      });
      material.resolution = groups.resolution;
      groups.lines.add(new LineSegments2(geometry, material));
    }
  }, [ready, lines, lineColor, fine, extent]);

  // Charges or translucent N/S magnets (matching PUBLIC_MOTOR_COLORS)
  React.useEffect(() => {
    const groups = sceneRef.current;
    if (!groups) return;
    disposeGroup(groups.bodies);
    for (const body of bodies) {
      if (body.kind === 'charge') {
        const ball = new THREE.Mesh(
          new THREE.SphereGeometry(body.radius, 28, 18),
          new THREE.MeshStandardMaterial({
            color: body.sign > 0 ? 0xef4444 : 0x3b82f6,
            emissive: body.sign > 0 ? 0x7f1d1d : 0x1e3a8a,
            emissiveIntensity: 0.3,
            roughness: 0.35,
            metalness: 0.15,
          }),
        );
        ball.position.set(...body.position);
        groups.bodies.add(ball);

        const badge = makeTextBadge(body.sign > 0 ? '+' : '−');
        badge.scale.setScalar(body.radius * 1.45);
        badge.position.set(body.position[0], body.position[1], body.position[2]);
        groups.bodies.add(badge);
      } else {
        for (const [sign, color, poleLabel] of [[1, 0xef4444, 'N'], [-1, 0x3b82f6, 'S']] as const) {
          const half = new THREE.Mesh(
            new THREE.CylinderGeometry(body.radius, body.radius, body.length / 2, 32),
            new THREE.MeshStandardMaterial({
              color,
              roughness: 0.45,
              metalness: 0.18,
              transparent: true,
              opacity: 0.62,
            }),
          );
          half.rotation.z = Math.PI / 2;
          const x = (body.centerX ?? 0) + (sign * body.length) / 4;
          half.position.set(x, 0, 0);
          groups.bodies.add(half);

          const badge = makeTextBadge(poleLabel);
          badge.scale.setScalar(body.radius * 1.35);
          badge.position.set(x, 0, body.radius * 0.4);
          groups.bodies.add(badge);
        }
      }
    }
  }, [ready, bodies]);

  // Emerald Gaussian counting surface + Amber (OUT) / Blue (IN) crossing dots
  React.useEffect(() => {
    const groups = sceneRef.current;
    if (!groups) return;
    disposeGroup(groups.surface);
    if (!surface) return;
    const skin = new THREE.MeshBasicMaterial({
      color: SURFACE_COLOR,
      transparent: true,
      opacity: surface.kind === 'disc' ? 0.24 : 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const wire = new THREE.LineBasicMaterial({ color: SURFACE_COLOR, transparent: true, opacity: 0.48 });
    if (surface.kind === 'sphere') {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(surface.radius, 36, 22), skin);
      const grid = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(surface.radius, 14, 8)), wire);
      ball.position.set(...surface.center);
      grid.position.set(...surface.center);
      groups.surface.add(ball, grid);
    } else {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(surface.radius, 48), skin);
      const rim = new THREE.LineLoop(new THREE.EdgesGeometry(new THREE.CircleGeometry(surface.radius, 48)), wire);
      for (const part of [disc, rim]) {
        part.rotation.y = Math.PI / 2;
        part.position.set(surface.x, 0, 0);
      }
      groups.surface.add(disc, rim);
    }
    const dot = new THREE.SphereGeometry(extent * 0.024, 12, 8);
    for (const out of [true, false]) {
      const points = crossings.filter((crossing) => crossing.out === out);
      if (points.length === 0) continue;
      const dots = new THREE.InstancedMesh(dot, new THREE.MeshBasicMaterial({ color: out ? OUT_COLOR : IN_COLOR }), points.length);
      const matrix = new THREE.Matrix4();
      points.forEach((crossing, index) => dots.setMatrixAt(index, matrix.makeTranslation(...crossing.point)));
      groups.surface.add(dots);
    }
  }, [ready, surface, crossings, extent]);

  return (
    <div className="units-primer-three closed-surface-three">
      <div className="units-primer-three-hint">Drag to orbit · Scroll to zoom</div>
      <div ref={containerRef} className="units-primer-three-canvas" role="img" aria-label={label} />
    </div>
  );
};
