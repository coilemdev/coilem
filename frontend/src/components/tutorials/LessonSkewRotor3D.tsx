import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type SkewCameraPreset = 'angle' | 'end' | 'side';

interface LessonSkewRotor3DProps {
  slots: number;
  poles: number;
  /** The share of its pole pitch each magnet covers, in percent. */
  arcPct: number;
  /** How far the far end of each magnet sits round from its near end, in degrees. */
  skewDeg: number;
  /** Pieces each magnet is cut into along the motor; 0 for a smooth slant. */
  steps: number;
  /** A camera position to move to; `cameraNonce` changing asks for it again. */
  camera: SkewCameraPreset;
  cameraNonce: number;
  label: string;
}

// The lesson's motor, in millimeters.
const ROTOR_RADIUS = 32;
const MAGNET_OUTER_RADIUS = 36;
const BORE_RADIUS = 37;
const SLOT_BOTTOM_RADIUS = 56;
const STATOR_RADIUS = 60;
const SHAFT_RADIUS = 9;
const LENGTH = 40;
/** The share of the bore's circle that is tooth tip; the rest is slot mouth. */
const TOOTH_TIP_SHARE = 0.7;
const TOOTH_BODY_SHARE = 0.41;
/** Thin slices that make a smooth slant; too fine to see as steps. */
const SMOOTH_SLICES = 48;
const NORTH = 0xef4444;
const SOUTH = 0x3b82f6;

const CAMERA_POSITIONS: Record<SkewCameraPreset, [number, number, number]> = {
  angle: [200, 150, 190],
  // A hair off the axis, so the controls keep a well-defined up direction.
  end: [0.01, 0.01, 310],
  side: [310, 0.01, 0.01],
};

/** A ring sector in the x-y plane, centered on the angle zero. */
function sectorShape(innerRadius: number, outerRadius: number, halfSpanRad: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, -halfSpanRad, halfSpanRad, false);
  shape.absarc(0, 0, innerRadius, halfSpanRad, -halfSpanRad, true);
  shape.closePath();
  return shape;
}

function extruded(shape: THREE.Shape, depth: number): THREE.ExtrudeGeometry {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 });
}

/** The magnets, each a stack of slices turned a little further round along the motor. */
function buildMagnets(poles: number, arcPct: number, skewDeg: number, steps: number): THREE.Group {
  const group = new THREE.Group();
  const polePitch = (2 * Math.PI) / poles;
  const halfSpan = (polePitch * arcPct) / 100 / 2;
  const slices = skewDeg === 0 ? 1 : steps > 0 ? steps : SMOOTH_SLICES;
  const sliceLength = LENGTH / slices;
  const geometry = extruded(sectorShape(ROTOR_RADIUS, MAGNET_OUTER_RADIUS, halfSpan), sliceLength);
  const materials = [NORTH, SOUTH].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15 }));
  const skewRad = (skewDeg * Math.PI) / 180;
  for (let pole = 0; pole < poles; pole += 1) {
    for (let slice = 0; slice < slices; slice += 1) {
      const mesh = new THREE.Mesh(geometry, materials[pole % 2]);
      // A stepped magnet turns by a whole step at each piece; a smooth one by the middle of each slice.
      const along = steps > 0 ? slice / slices : (slice + 0.5) / slices;
      mesh.rotation.z = pole * polePitch + skewRad * along;
      mesh.position.z = -LENGTH / 2 + slice * sliceLength;
      group.add(mesh);
    }
  }
  return group;
}

/** The stretch of the stator left as outlines only, so the magnets behind it show: from 0° to this angle. */
const WINDOW_DEG = 120;

/**
 * The stator, see-through, with a window cut in the side facing the first
 * view. In the window only the tooth tips' outlines are drawn, so the slots
 * between them can be seen against the magnets.
 */
function buildStator(slots: number): THREE.Group {
  const group = new THREE.Group();
  const slotPitch = (2 * Math.PI) / slots;
  const steel = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1, roughness: 0.6, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false,
  });
  const edge = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.55 });
  const tipGeometry = extruded(sectorShape(BORE_RADIUS, BORE_RADIUS + 3, (slotPitch * TOOTH_TIP_SHARE) / 2), LENGTH);
  const bodyGeometry = extruded(sectorShape(BORE_RADIUS + 3, SLOT_BOTTOM_RADIUS, (slotPitch * TOOTH_BODY_SHARE) / 2), LENGTH);
  const tipEdges = new THREE.EdgesGeometry(tipGeometry, 30);
  for (let slot = 0; slot < slots; slot += 1) {
    // Half a pitch off zero, so a slot mouth, not a tooth, faces the first magnet's middle.
    const angle = (slot + 0.5) * slotPitch;
    const inWindow = (angle * 180) / Math.PI < WINDOW_DEG;
    (inWindow ? [] : [tipGeometry, bodyGeometry]).forEach((geometry) => {
      const mesh = new THREE.Mesh(geometry, steel);
      mesh.rotation.z = angle;
      mesh.position.z = -LENGTH / 2;
      group.add(mesh);
    });
    const outline = new THREE.LineSegments(tipEdges, edge);
    outline.rotation.z = angle;
    outline.position.z = -LENGTH / 2;
    group.add(outline);
  }
  const windowRad = (WINDOW_DEG * Math.PI) / 180;
  const backIron = new THREE.Mesh(
    extruded(sectorShape(SLOT_BOTTOM_RADIUS, STATOR_RADIUS, Math.PI - windowRad / 2), LENGTH), steel,
  );
  // The back iron covers everything but the window.
  backIron.rotation.z = Math.PI + windowRad / 2;
  backIron.position.z = -LENGTH / 2;
  group.add(backIron);
  return group;
}

function buildRotorCore(): THREE.Group {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(ROTOR_RADIUS - 0.05, ROTOR_RADIUS - 0.05, LENGTH, 64),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.3 }),
  );
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(SHAFT_RADIUS, SHAFT_RADIUS, LENGTH + 26, 32),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.8 }),
  );
  // Cylinders stand along y; the motor's axis here is z.
  [core, shaft].forEach((mesh) => { mesh.rotation.x = Math.PI / 2; group.add(mesh); });
  return group;
}

function disposeGroup(group: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const material = mesh.material;
    (Array.isArray(material) ? material : material ? [material] : []).forEach((item) => materials.add(item));
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

/**
 * The lesson's rotor in three dimensions, with its magnets straight, slanted or
 * stepped, inside a see-through stator. It is a drawing of the shape only: the
 * cogging figures beside it come from the solved curve.
 */
export function LessonSkewRotor3D({
  slots, poles, arcPct, skewDeg, steps, camera, cameraNonce, label,
}: LessonSkewRotor3DProps) {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const magnetsRef = React.useRef<THREE.Group | null>(null);
  const sceneRef = React.useRef<THREE.Scene | null>(null);
  const cameraRef = React.useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = React.useRef<OrbitControls | null>(null);
  const renderRef = React.useRef<() => void>(() => undefined);
  const [failed, setFailed] = React.useState(false);

  // The scene, built once for a slot count.
  React.useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', label);

    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(120, 160, 200);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.9);
    fill.position.set(-160, -60, -120);
    scene.add(fill);
    const rotorCore = buildRotorCore();
    const stator = buildStator(slots);
    scene.add(rotorCore, stator);

    const view = new THREE.PerspectiveCamera(32, 1, 1, 2000);
    view.position.set(...CAMERA_POSITIONS.angle);
    const controls = new OrbitControls(view, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 150;
    controls.maxDistance = 600;
    controls.target.set(0, 0, 0);
    controls.update();

    const render = () => renderer.render(scene, view);
    controls.addEventListener('change', render);
    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (width === 0 || height === 0) return;
      renderer.setSize(width, height, false);
      view.aspect = width / height;
      view.updateProjectionMatrix();
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    sceneRef.current = scene;
    cameraRef.current = view;
    controlsRef.current = controls;
    renderRef.current = render;
    return () => {
      observer.disconnect();
      controls.removeEventListener('change', render);
      controls.dispose();
      if (magnetsRef.current) disposeGroup(magnetsRef.current);
      magnetsRef.current = null;
      disposeGroup(rotorCore);
      disposeGroup(stator);
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      renderRef.current = () => undefined;
    };
    // The label is only read when the canvas is made, so it is left out of the list below.
  }, [slots]);

  // The magnets are rebuilt when their slant changes.
  React.useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (magnetsRef.current) {
      scene.remove(magnetsRef.current);
      disposeGroup(magnetsRef.current);
    }
    const magnets = buildMagnets(poles, arcPct, skewDeg, steps);
    magnetsRef.current = magnets;
    scene.add(magnets);
    renderRef.current();
  }, [arcPct, poles, skewDeg, slots, steps]);

  // A preset view: from the end, from the side, or from an angle.
  React.useEffect(() => {
    const view = cameraRef.current;
    const controls = controlsRef.current;
    if (!view || !controls) return;
    view.position.set(...CAMERA_POSITIONS[camera]);
    view.up.set(0, 1, 0);
    controls.target.set(0, 0, 0);
    controls.update();
    renderRef.current();
  }, [camera, cameraNonce, slots]);

  return (
    <div className="mc-skew-3d" ref={hostRef}>
      {failed ? <p className="mc-empty">This browser could not draw the 3D view. The Side view shows the same slant.</p> : null}
    </div>
  );
}
