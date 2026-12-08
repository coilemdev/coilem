import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Units Primer — 3D Flux Window: a uniform B-field lattice of arrows and a
 * resizable, tiltable emerald window. Arrows piercing the window glow amber,
 * making Φ = B · A · cos(θ) immediately countable in 3D space.
 *
 * Scene units are meters. The field points along +x.
 */

interface FluxWindow3DProps {
  fieldT: number;
  widthM: number;
  heightM: number;
  /** How far the window is turned away from facing the field, in degrees. */
  tiltDeg: number;
  onUnavailable?: () => void;
}

const BACKGROUND = 0x0e1015;
const LATTICE_STEP = 0.25;
const LATTICE_HALF = 1.25;
const ARROW_HALF_LENGTH = 1.75;

export const FluxWindow3D: React.FC<FluxWindow3DProps> = ({ fieldT, widthM, heightM, tiltDeg, onUnavailable }) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const stateRef = React.useRef({ fieldT, widthM, heightM, tiltDeg });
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
    const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 60);
    camera.position.set(5.4, 3.4, 8.6);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 3;
    controls.maxDistance = 18;

    // Subtle CAD floor grid for spatial depth
    const floorGrid = new THREE.GridHelper(7, 14, 0x262c3a, 0x181c26);
    floorGrid.position.y = -1.65;
    scene.add(floorGrid);

    // Uniform field lattice along +x
    const threading = new THREE.Color(0xfbbf24);
    const passing = new THREE.Color(0x64748b);
    const shaftGeometry = new THREE.CylinderGeometry(0.013, 0.013, ARROW_HALF_LENGTH * 2, 6);
    shaftGeometry.rotateZ(-Math.PI / 2);
    const headGeometry = new THREE.ConeGeometry(0.048, 0.16, 10);
    headGeometry.rotateZ(-Math.PI / 2);
    const arrows: Array<{ y: number; z: number; material: THREE.MeshBasicMaterial }> = [];
    for (let y = -LATTICE_HALF + LATTICE_STEP / 2; y < LATTICE_HALF; y += LATTICE_STEP) {
      for (let z = -LATTICE_HALF + LATTICE_STEP / 2; z < LATTICE_HALF; z += LATTICE_STEP) {
        const material = new THREE.MeshBasicMaterial({ color: passing, transparent: true, opacity: 0.35 });
        const shaft = new THREE.Mesh(shaftGeometry, material);
        shaft.position.set(0, y, z);
        const head = new THREE.Mesh(headGeometry, material);
        head.position.set(ARROW_HALF_LENGTH, y, z);
        scene.add(shaft, head);
        arrows.push({ y, z, material });
      }
    }

    // Emerald measurement window (consistent with Chapter 0 Gaussian surfaces)
    const windowGroup = new THREE.Group();
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }),
    );
    pane.rotation.y = Math.PI / 2;
    const frame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)),
      new THREE.LineBasicMaterial({ color: 0x6ee7b7 }),
    );
    frame.rotation.y = Math.PI / 2;
    windowGroup.add(pane, frame);
    scene.add(windowGroup);

    const apply = () => {
      const now = stateRef.current;
      const tilt = (now.tiltDeg * Math.PI) / 180;
      windowGroup.rotation.y = tilt;
      pane.scale.set(now.widthM, now.heightM, 1);
      frame.scale.set(now.widthM, now.heightM, 1);
      const halfShadow = (now.widthM / 2) * Math.abs(Math.cos(tilt));
      const strength = Math.min(1, 0.45 + 0.38 * now.fieldT);
      arrows.forEach(({ y, z, material }) => {
        const through = Math.abs(y) <= now.heightM / 2 && Math.abs(z) <= halfShadow && now.fieldT > 0;
        material.color.copy(through ? threading : passing);
        material.opacity = now.fieldT <= 0 ? 0.08 : through ? strength : 0.14 + 0.08 * now.fieldT;
      });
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
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
          object.geometry?.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
      applyRef.current = () => undefined;
    };
  }, []);

  React.useEffect(() => {
    stateRef.current = { fieldT, widthM, heightM, tiltDeg };
    applyRef.current();
  }, [fieldT, widthM, heightM, tiltDeg]);

  return (
    <div className="units-primer-three">
      <div className="units-primer-three-hint">Drag to orbit · Scroll to zoom</div>
      <div
        ref={containerRef}
        className="units-primer-three-canvas"
        role="img"
        aria-label={`A uniform field of ${fieldT.toFixed(1)} tesla drawn as arrows, and a window ${widthM.toFixed(1)} by ${heightM.toFixed(1)} meters turned ${tiltDeg.toFixed(0)} degrees from facing it`}
      />
    </div>
  );
};
