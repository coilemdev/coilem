import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LESSON_ONE_OPEN_AIR_FIELD } from './lessonOneOpenAirField';
import './magnet-as-coil.css';

/**
 * Lesson 1's "Source" picture: a bar magnet and the coil of wire that makes
 * the same field.
 *
 * A uniformly magnetized bar is equivalent to a sheet of current running
 * round its sides (K = M x n). Wound as a coil of the same size, that is
 * about 36,000 ampere-turns for the lesson's 36 mm N42 magnet
 * (Br 1.315 T, mu_r 1.05: Br / (mu0 mu_r) = 997 kA/m, times 0.036 m).
 *
 * The field lines are the lesson's own solved open-air field
 * (lessonOneOpenAirField.ts), drawn in the mid-plane. They are contours at a
 * fixed spacing of flux, and in air the field scales with the current, so a
 * coil at half the current shows every second line and at a quarter every
 * fourth: nothing is solved again and nothing is invented.
 */

export type MagnetCoilView = 'magnet' | 'coil';
/** Coil current as a fraction of the current that matches the magnet. */
export type CoilCurrentFraction = 0 | 0.25 | 0.5 | 1;

export const MAGNET_EQUIVALENT_AMPERE_TURNS = 36_000;

interface MagnetAsCoil3DProps {
  view: MagnetCoilView;
  currentFraction: CoilCurrentFraction;
  onUnavailable?: () => void;
}

const BACKGROUND = 0x0e1015;
const HALF_LENGTH = 18;
const HALF_HEIGHT = 6;
const HALF_DEPTH = 5;
const TURNS = 16;
const WIRE_CLEARANCE = 1.1;
const LEVEL_SPACING = 0.0004837;

function poleLabelPlane(text: string, color: string, textures: THREE.Texture[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    ctx.font = '800 96px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 80, 84);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  textures.push(texture);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 5.8), material);
  mesh.renderOrder = 6;
  return mesh;
}

/** One closed turn of the winding, hugging the bar: a rounded rectangle in the y-z plane. */
function turnPoint(angle: number): [number, number] {
  // Superellipse: close to the bar's rectangle, with soft corners a wire can follow.
  const a = HALF_HEIGHT + WIRE_CLEARANCE;
  const b = HALF_DEPTH + WIRE_CLEARANCE;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const power = 2 / 5;
  // With magnetization along +x the surface current runs +y -> +z -> -y -> -z.
  return [Math.sign(c) * a * Math.abs(c) ** power, Math.sign(s) * b * Math.abs(s) ** power];
}

function coilPoint(t: number): THREE.Vector3 {
  const [y, z] = turnPoint(t * TURNS * Math.PI * 2);
  return new THREE.Vector3(-HALF_LENGTH + t * 2 * HALF_LENGTH, y, z);
}

class CoilCurve extends THREE.Curve<THREE.Vector3> {
  constructor() {
    super();
  }

  getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(coilPoint(t));
  }
}

/** How many of the solved lines a coil at this fraction of the current draws. */
export function fieldLinesShown(fraction: CoilCurrentFraction): number {
  if (fraction === 0) return 0;
  const every = Math.round(1 / fraction);
  return LESSON_ONE_OPEN_AIR_FIELD.filter((level) => Math.round(Math.abs(level.level) / LEVEL_SPACING) % every === 0).length;
}

export const MagnetAsCoil3D: React.FC<MagnetAsCoil3DProps> = ({ view, currentFraction, onUnavailable }) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const stateRef = React.useRef({ view, currentFraction });
  const applyRef = React.useRef<() => void>(() => undefined);
  const onUnavailableRef = React.useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;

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
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 800);
    camera.position.set(38, 46, 128);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 60;
    controls.maxDistance = 260;

    scene.add(new THREE.HemisphereLight(0xf3f5f7, 0x15161b, 1.45));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(60, 90, 110);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xf59e0b, 0.65);
    rim.position.set(-80, 10, -90);
    scene.add(rim);

    // Subtle CAD ground grid matching coilEM's motor viewport.
    const grid = new THREE.GridHelper(130, 18, 0x262a33, 0x1a1c22);
    grid.position.y = -22;
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.42;
    scene.add(grid);

    // The magnet: south half blue (#3b82f6), north half red (#ef4444), matching PUBLIC_MOTOR_COLORS.
    const labelTextures: THREE.Texture[] = [];
    const magnet = new THREE.Group();
    const halfGeometry = new THREE.BoxGeometry(HALF_LENGTH, HALF_HEIGHT * 2, HALF_DEPTH * 2);
    const southMaterial = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.42, metalness: 0.16, transparent: true });
    const northMaterial = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.42, metalness: 0.16, transparent: true });
    const south = new THREE.Mesh(halfGeometry, southMaterial);
    south.position.x = -HALF_LENGTH / 2;
    const north = new THREE.Mesh(halfGeometry, northMaterial);
    north.position.x = HALF_LENGTH / 2;
    const outlineMaterial = new THREE.LineBasicMaterial({ color: 0xd1d5db, transparent: true, opacity: 0.6 });
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(HALF_LENGTH * 2, HALF_HEIGHT * 2, HALF_DEPTH * 2)),
      outlineMaterial,
    );
    const southLabel = poleLabelPlane('S', '#eff6ff', labelTextures);
    southLabel.position.set(-HALF_LENGTH / 2, 0, HALF_DEPTH + 0.15);
    const northLabel = poleLabelPlane('N', '#fff7ed', labelTextures);
    northLabel.position.set(HALF_LENGTH / 2, 0, HALF_DEPTH + 0.15);
    magnet.add(south, north, outline, southLabel, northLabel);
    scene.add(magnet);

    // The coil: copper (#c77b30) wound round the same volume, with amber beads showing current flow.
    const coil = new THREE.Group();
    const wireMaterial = new THREE.MeshStandardMaterial({ color: 0xc77b30, roughness: 0.3, metalness: 0.72 });
    coil.add(new THREE.Mesh(new THREE.TubeGeometry(new CoilCurve(), TURNS * 40, 0.55, 8, false), wireMaterial));
    const beadMaterial = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const beadGeometry = new THREE.SphereGeometry(0.85, 10, 10);
    const beads = Array.from({ length: TURNS * 3 + 7 }, () => {
      const bead = new THREE.Mesh(beadGeometry, beadMaterial);
      coil.add(bead);
      return bead;
    });
    scene.add(coil);

    // The solved field, one line object per flux level, in the mid-plane.
    const lineMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.86 });
    const arrowMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const arrowGeometry = new THREE.ConeGeometry(0.55, 1.9, 10);
    const levels = LESSON_ONE_OPEN_AIR_FIELD.map((level) => {
      const group = new THREE.Group();
      level.paths.forEach((path) => {
        const points: THREE.Vector3[] = [];
        for (let index = 0; index + 1 < path.length; index += 2) points.push(new THREE.Vector3(path[index], path[index + 1], 0));
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), lineMaterial));
      });
      level.arrows.forEach(([x, y, dx, dy]) => {
        const arrow = new THREE.Mesh(arrowGeometry, arrowMaterial);
        arrow.position.set(x, y, 0);
        arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, 0).normalize());
        group.add(arrow);
      });
      scene.add(group);
      return { group, order: Math.round(Math.abs(level.level) / LEVEL_SPACING) };
    });

    const apply = () => {
      const { view: nowView, currentFraction: nowFraction } = stateRef.current;
      const asCoil = nowView === 'coil';
      coil.visible = asCoil;
      // As a coil the bar is a ghost: the wire is what is left once the magnet is taken away.
      southMaterial.opacity = asCoil ? 0.1 : 1;
      northMaterial.opacity = asCoil ? 0.1 : 1;
      southMaterial.depthWrite = !asCoil;
      northMaterial.depthWrite = !asCoil;
      southLabel.visible = !asCoil;
      northLabel.visible = !asCoil;
      outlineMaterial.opacity = asCoil ? 0.22 : 0.6;
      const fraction = asCoil ? nowFraction : 1;
      const every = fraction === 0 ? 0 : Math.round(1 / fraction);
      levels.forEach(({ group, order }) => { group.visible = every !== 0 && order % every === 0; });
      beads.forEach((bead) => { bead.visible = asCoil && nowFraction > 0; });
    };
    applyRef.current = apply;
    apply();

    const resize = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let phase = 0;
    let last = performance.now();
    let frame = 0;
    const render = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // The beads run faster the more current the coil carries.
      if (!still) phase = (phase + dt * 0.012 * (0.4 + 2.2 * stateRef.current.currentFraction)) % 1;
      beads.forEach((bead, index) => {
        bead.position.copy(coilPoint((index / beads.length + phase) % 1));
      });
      controls.update();
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(render);
    };
    frame = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments) {
          object.geometry?.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      labelTextures.forEach((texture) => texture.dispose());
      renderer.dispose();
      renderer.domElement.remove();
      applyRef.current = () => undefined;
    };
  }, []);

  React.useEffect(() => {
    stateRef.current = { view, currentFraction };
    applyRef.current();
  }, [view, currentFraction]);

  const ampereTurns = Math.round(MAGNET_EQUIVALENT_AMPERE_TURNS * currentFraction);
  return (
    <div className="magnet-as-coil">
      <div className="magnet-as-coil-legend" aria-hidden="true">
        {view === 'magnet' ? (
          <>
            <span className="is-magnet">Permanent magnet · 36 × 12 mm</span>
            <span className="is-field">its solved field in open air</span>
          </>
        ) : (
          <>
            <span className="is-copper">Coil of wire, same size · {ampereTurns.toLocaleString()} ampere-turns</span>
            <span className="is-field">{currentFraction === 0 ? 'no current, no field' : currentFraction === 1 ? 'the same field as the magnet' : 'a weaker field, the same shape'}</span>
          </>
        )}
      </div>
      <div className="magnet-as-coil-hint">Drag to orbit · Scroll to zoom</div>
      <div
        ref={containerRef}
        className="magnet-as-coil-canvas"
        role="img"
        aria-label={view === 'magnet'
          ? 'Three-dimensional bar magnet with its field lines looping from the north end to the south end'
          : `Three-dimensional coil of wire wound to the magnet's size, carrying ${ampereTurns.toLocaleString()} ampere-turns, with ${currentFraction === 1 ? 'the same field lines as the magnet' : currentFraction === 0 ? 'no field lines' : 'fewer field lines of the same shape'}`}
      />
    </div>
  );
};
