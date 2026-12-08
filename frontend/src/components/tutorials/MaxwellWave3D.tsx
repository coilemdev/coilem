import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { wavelengthsAcross } from './foundationsShared';
import {
  formatDuration, formatFrequency, formatLength, formatSlowdown, periodS, wavelengthM,
} from './maxwellLab';

/**
 * 3D Electromagnetic wave in motor-app palette:
 * - Charcoal CAD viewport (#0e1015) + subtle ground grid
 * - #ef4444 oscillating charge
 * - #fbbf24 amber E-field (vertical, Y)
 * - #60a5fa electric-blue B-field (horizontal, Z)
 * - #34d399 emerald 1 λ wavelength caliper + live time/space scale HUD
 * - Traveling together along +X at c = 1 / sqrt(mu0 * epsilon0)
 */

interface MaxwellWave3DProps {
  running: boolean;
  waves?: number;
  hertz?: number;
  sourceLabel?: string;
  motorSizeM?: number;
  onUnavailable?: () => void;
}

const BACKGROUND = 0x0e1015;
const E_COLOR = 0xfbbf24;
const B_COLOR = 0x60a5fa;
const SCALE_COLOR = 0x34d399;
const LENGTH = 8;
const X0 = -LENGTH / 2;
const SAMPLES = 240;
const RIB_EVERY = 6;
const E_AMPLITUDE = 1.12;
const B_AMPLITUDE = 0.85;
const CHARGE_X = X0 - 0.48;
const PHASE_RATE_PER_WAVE = 0.85;

export const MaxwellWave3D: React.FC<MaxwellWave3DProps> = ({
  running,
  waves = 2,
  hertz = 20e3,
  sourceLabel = '20 kHz Drive',
  motorSizeM = 0.1,
  onUnavailable,
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const clockRef = React.useRef<HTMLElement | null>(null);
  const runningRef = React.useRef(running);
  runningRef.current = running;
  const wavesRef = React.useRef(waves);
  wavesRef.current = waves;
  const hertzRef = React.useRef(hertz);
  hertzRef.current = hertz;
  const resetClockRef = React.useRef<() => void>(() => undefined);
  const onUnavailableRef = React.useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;

  React.useEffect(() => {
    resetClockRef.current();
  }, [hertz, waves, running]);

  const lambdaM = wavelengthM(hertz);
  const cyclePeriodS = periodS(hertz);
  const realPerViewSec = ((PHASE_RATE_PER_WAVE * waves) / (2 * Math.PI)) * cyclePeriodS;
  const slowdown = realPerViewSec > 0 ? 1 / realPerViewSec : 1;
  const spanM = waves * lambdaM;
  const bracketWaves = Math.min(1, waves);
  const bracketLabel = waves >= 1 ? `1 λ = ${formatLength(lambdaM)}` : `${waves} λ = ${formatLength(spanM)}`;
  const motorRatio = wavelengthsAcross(motorSizeM, lambdaM);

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
    scene.add(new THREE.AmbientLight(0xffffff, 1.4));

    const grid = new THREE.GridHelper(13, 18, 0x262936, 0x171a23);
    grid.position.y = -1.65;
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.5;
    scene.add(grid);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 80);
    camera.position.set(5.4, 4.0, 14.8);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 5;
    controls.maxDistance = 30;

    const axisMaterial = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.72 });
    scene.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(CHARGE_X, 0, 0), new THREE.Vector3(X0 + LENGTH + 0.65, 0, 0)]),
      axisMaterial,
    ));
    const travelHead = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 12), new THREE.MeshBasicMaterial({ color: 0x94a3b8 }));
    travelHead.rotation.z = -Math.PI / 2;
    travelHead.position.set(X0 + LENGTH + 0.65, 0, 0);
    scene.add(travelHead);

    // Emerald 1-wavelength caliper bracket below the wave so spatial scale is explicit.
    const bracketGeo = new THREE.BufferGeometry();
    const bracketPositions = new Float32Array(6 * 3);
    bracketGeo.setAttribute('position', new THREE.BufferAttribute(bracketPositions, 3));
    const bracketSegments = new THREE.LineSegments(
      bracketGeo,
      new THREE.LineBasicMaterial({ color: SCALE_COLOR, transparent: true, opacity: 0.92 }),
    );
    scene.add(bracketSegments);

    const updateBracket = (w: number) => {
      const span = Math.min(LENGTH, LENGTH / Math.max(w, 0.01));
      const x1 = X0;
      const x2 = X0 + span;
      const y = -1.46;
      const tick = 0.16;
      const pos = bracketGeo.getAttribute('position') as THREE.BufferAttribute;
      // Main horizontal bar + left/right end ticks
      pos.setXYZ(0, x1, y, 0);
      pos.setXYZ(1, x2, y, 0);
      pos.setXYZ(2, x1, y - tick, 0);
      pos.setXYZ(3, x1, y + tick, 0);
      pos.setXYZ(4, x2, y - tick, 0);
      pos.setXYZ(5, x2, y + tick, 0);
      pos.needsUpdate = true;
    };
    updateBracket(wavesRef.current);

    const guide = (to: THREE.Vector3, color: number) => {
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(X0, 0, 0).sub(to), new THREE.Vector3(X0, 0, 0).add(to)]),
        new THREE.LineDashedMaterial({ color, dashSize: 0.08, gapSize: 0.08, transparent: true, opacity: 0.45 }),
      );
      line.computeLineDistances();
      scene.add(line);
    };
    guide(new THREE.Vector3(0, E_AMPLITUDE + 0.2, 0), E_COLOR);
    guide(new THREE.Vector3(0, 0, B_AMPLITUDE + 0.2), B_COLOR);

    const ribCount = Math.floor(SAMPLES / RIB_EVERY) + 1;
    const wideMaterials: LineMaterial[] = [];
    const makeField = (color: number) => {
      const points = new Float32Array((SAMPLES + 1) * 3);
      const curve = new LineGeometry();
      curve.setPositions(points);
      const material = new LineMaterial({ color, linewidth: 3.6 });
      wideMaterials.push(material);
      const ribs = new THREE.BufferGeometry();
      ribs.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ribCount * 6), 3));
      scene.add(
        new Line2(curve, material),
        new THREE.LineSegments(ribs, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.46 })),
      );
      return { curve, points, ribs };
    };
    const eField = makeField(E_COLOR);
    const bField = makeField(B_COLOR);

    const charge = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    scene.add(charge);
    scene.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(CHARGE_X, -0.44, 0), new THREE.Vector3(CHARGE_X, 0.44, 0)]),
      new THREE.LineBasicMaterial({ color: 0xfca5a5, transparent: true, opacity: 0.55 }),
    ));

    const draw = (phase: number, moving: boolean) => {
      const eRibs = eField.ribs.getAttribute('position') as THREE.BufferAttribute;
      const bRibs = bField.ribs.getAttribute('position') as THREE.BufferAttribute;
      for (let index = 0; index <= SAMPLES; index += 1) {
        const u = index / SAMPLES;
        const x = X0 + u * LENGTH;
        const value = Math.sin(u * wavesRef.current * 2 * Math.PI - phase) * (moving ? 1 : Math.exp(-u * 9));
        eField.points.set([x, value * E_AMPLITUDE, 0], index * 3);
        bField.points.set([x, 0, value * B_AMPLITUDE], index * 3);
        if (index % RIB_EVERY === 0) {
          const rib = (index / RIB_EVERY) * 2;
          eRibs.setXYZ(rib, x, 0, 0);
          eRibs.setXYZ(rib + 1, x, value * E_AMPLITUDE, 0);
          bRibs.setXYZ(rib, x, 0, 0);
          bRibs.setXYZ(rib + 1, x, 0, value * B_AMPLITUDE);
        }
      }
      eField.curve.setPositions(eField.points);
      bField.curve.setPositions(bField.points);
      eRibs.needsUpdate = true;
      bRibs.needsUpdate = true;
      charge.position.set(CHARGE_X, moving ? -Math.sin(phase) * 0.38 : 0, 0);
    };

    const resize = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      renderer.setSize(width, height, false);
      wideMaterials.forEach((material) => material.resolution.set(width, height));
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    let frameId = 0;
    let phase = 0;
    let elapsedPhysicalS = 0;
    let last = performance.now();
    let lastWaves = wavesRef.current;

    resetClockRef.current = () => {
      elapsedPhysicalS = 0;
      if (clockRef.current) {
        clockRef.current.textContent = formatDuration(0);
      }
    };

    const render = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (wavesRef.current !== lastWaves) {
        lastWaves = wavesRef.current;
        updateBracket(lastWaves);
      }
      const moving = runningRef.current;
      if (moving) {
        const dPhase = dtSec * PHASE_RATE_PER_WAVE * wavesRef.current;
        phase += dPhase;
        const cycleS = periodS(hertzRef.current);
        elapsedPhysicalS += (dPhase / (2 * Math.PI)) * cycleS;
        if (clockRef.current) {
          clockRef.current.textContent = formatDuration(elapsedPhysicalS);
        }
      }
      draw(phase, moving);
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
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry?.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="units-primer-three maxwell-wave-three">
      <div className="maxwell-wave-scale-hud" aria-label="Wave space and time scale">
        <div className="maxwell-wave-scale-head">
          <strong>{sourceLabel} · {formatFrequency(hertz)}</strong>
          <span>Zoomed space &amp; slow-mo time</span>
        </div>
        <dl className="maxwell-wave-scale-grid">
          <div>
            <dt>Space · 1 λ</dt>
            <dd className="is-space">{formatLength(lambdaM)}</dd>
            <small>View span ({waves} λ): {formatLength(spanM)}</small>
          </div>
          <div>
            <dt>Time · 1 cycle T</dt>
            <dd className="is-time">{formatDuration(cyclePeriodS)}</dd>
            <small>
              {running ? (
                <>Elapsed t = <strong ref={clockRef}>{formatDuration(0)}</strong></>
              ) : (
                <>Paused · {formatDuration(cyclePeriodS)}/cycle</>
              )}
            </small>
          </div>
          <div>
            <dt>Playback speed</dt>
            <dd className="is-slow">{formatSlowdown(slowdown)} slower</dd>
            <small>1 s on screen = {formatDuration(realPerViewSec)} real</small>
          </div>
        </dl>
        <div className="maxwell-wave-scale-motor">
          <span>Green bracket = {bracketWaves === 1 ? bracketLabel : `${waves} λ (${formatLength(spanM)})`}</span>
          <strong>10 cm motor = {motorRatio} λ</strong>
        </div>
      </div>

      <div className="units-primer-three-hint">Drag to orbit · Scroll to zoom</div>
      <div
        ref={containerRef}
        className="units-primer-three-canvas"
        role="img"
        aria-label={running
          ? `Electromagnetic wave at ${formatFrequency(hertz)} with wavelength ${formatLength(lambdaM)} and period ${formatDuration(cyclePeriodS)}, slowed ${formatSlowdown(slowdown)} for visibility.`
          : 'A charge with a disturbance in the electric and magnetic fields beside it, not yet moving.'}
      />
      <ul className="maxwell-wave-legend" aria-hidden="true">
        <li className="is-charge">Charge · oscillates</li>
        <li className="is-e">E (V/m) · vertical</li>
        <li className="is-b">B (T) · horizontal</li>
        <li className="is-scale">Bracket · {bracketLabel}</li>
        <li className="is-travel">Propagation → c</li>
      </ul>
    </div>
  );
};
