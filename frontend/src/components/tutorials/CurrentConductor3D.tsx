import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './current-conductor-three.css';

interface CurrentConductor3DProps {
  currentA: number;
  mode?: 'air' | 'iron-ring';
  saturated?: boolean;
  /** Hide directional B arrows so a prediction step can show the 3D wire + current arrow without spoiling circulation. */
  previewOnly?: boolean;
  /** Hide the concentric B field rings too (for initial prediction before revealing that B forms loops). */
  hideFieldLoops?: boolean;
  /** Hide the built-in top-left legend bar when hosted inside a frame that already renders a stage pill. */
  hideLegend?: boolean;
}

const BACKGROUND = 0x0e1015;
const CONDUCTOR_RADIUS_MM = 5;
const CONDUCTOR_LENGTH_MM = 92;

function ironRingGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, 39, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 11, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 18,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.7,
    bevelThickness: 0.7,
    curveSegments: 72,
  });
  geometry.translate(0, 0, -9);
  geometry.computeVertexNormals();
  return geometry;
}

function orientAlong(mesh: THREE.Object3D, direction: THREE.Vector3) {
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.clone().normalize(),
  );
}

/** Crisp billboard sprite texture for positive conventional current carriers (glowing red sphere + white plus sign). */
function createPositiveChargeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;

    // Soft warm-red outer halo matching Chapter 0 positive charge palette (#ef4444)
    const halo = ctx.createRadialGradient(cx, cy, 20, cx, cy, 62);
    halo.addColorStop(0, 'rgba(248, 113, 113, 0.85)');
    halo.addColorStop(0.5, 'rgba(239, 68, 68, 0.30)');
    halo.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.fill();

    // Glossy red positive-charge sphere core
    const core = ctx.createRadialGradient(cx - 8, cy - 8, 3, cx, cy, 31);
    core.addColorStop(0, '#fca5a5');
    core.addColorStop(0.35, '#ef4444');
    core.addColorStop(0.85, '#dc2626');
    core.addColorStop(1, '#991b1b');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, 31, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(254, 226, 226, 0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // High-contrast plus sign (+) inside the positive charge carrier
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 13, cy);
    ctx.lineTo(cx + 13, cy);
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx, cy + 13);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export const CurrentConductor3D: React.FC<CurrentConductor3DProps> = ({
  currentA,
  mode = 'air',
  saturated = false,
  previewOnly = false,
  hideFieldLoops = false,
  hideLegend = false,
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const propsRef = React.useRef({ currentA, saturated, previewOnly, hideFieldLoops });
  propsRef.current = { currentA, saturated, previewOnly, hideFieldLoops };
  const applyRef = React.useRef<() => void>(() => undefined);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    scene.fog = new THREE.Fog(BACKGROUND, 155, 290);

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 600);
    camera.position.set(92, 68, 112);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const environmentTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = 0.52;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 58;
    controls.maxDistance = 205;

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x111827, 1.22));
    const key = new THREE.DirectionalLight(0xffffff, 2.35);
    key.position.set(75, 100, 105);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xf59e0b, 1.05);
    rim.position.set(-90, 20, -85);
    scene.add(rim);
    const copperFill = new THREE.DirectionalLight(0xfbbf24, 0.78);
    copperFill.position.set(65, -48, 75);
    scene.add(copperFill);

    const model = new THREE.Group();
    model.rotation.x = -0.06;
    scene.add(model);

    let ringMaterial: THREE.MeshStandardMaterial | null = null;
    let ringEdgeMaterial: THREE.LineBasicMaterial | null = null;

    if (mode === 'iron-ring') {
      ringMaterial = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        emissive: 0x0f172a,
        emissiveIntensity: 0.04,
        metalness: 0.58,
        roughness: 0.34,
      });
      const ring = new THREE.Mesh(ironRingGeometry(), ringMaterial);
      ring.castShadow = true;
      ring.receiveShadow = true;
      model.add(ring);
      ringEdgeMaterial = new THREE.LineBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.54,
      });
      const ringEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(ring.geometry, 24),
        ringEdgeMaterial,
      );
      model.add(ringEdges);
    } else {
      const domain = new THREE.Mesh(
        new THREE.CircleGeometry(49, 96),
        new THREE.MeshBasicMaterial({
          color: 0x0f1d35,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      domain.position.z = -4;
      model.add(domain);
      const boundary = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(
          Array.from({ length: 97 }, (_, index) => {
            const angle = (index / 96) * Math.PI * 2;
            return new THREE.Vector3(49 * Math.cos(angle), 49 * Math.sin(angle), -3.8);
          }),
        ),
        new THREE.LineBasicMaterial({
          color: 0x334155,
          transparent: true,
          opacity: 0.7,
        }),
      );
      model.add(boundary);
    }

    // Translucent cutaway copper wire (back wall -> electrons inside -> front wall)
    const conductorShellGeo = new THREE.CylinderGeometry(
      CONDUCTOR_RADIUS_MM,
      CONDUCTOR_RADIUS_MM,
      CONDUCTOR_LENGTH_MM,
      48,
      1,
      true,
    );
    const conductorBackWall = new THREE.Mesh(
      conductorShellGeo,
      new THREE.MeshStandardMaterial({
        color: 0xb45309,
        emissive: 0x7c2d12,
        emissiveIntensity: 0.16,
        metalness: 0.62,
        roughness: 0.34,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    );
    conductorBackWall.rotation.x = Math.PI / 2;
    conductorBackWall.renderOrder = 1;
    model.add(conductorBackWall);

    const conductorFrontWall = new THREE.Mesh(
      conductorShellGeo,
      new THREE.MeshStandardMaterial({
        color: 0xd97724,
        emissive: 0x7c2d12,
        emissiveIntensity: 0.14,
        metalness: 0.72,
        roughness: 0.22,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    );
    conductorFrontWall.rotation.x = Math.PI / 2;
    conductorFrontWall.renderOrder = 3;
    model.add(conductorFrontWall);

    // Metallic copper end-cap rims and subtle silhouette ribs so the cylinder reads crisply
    const endCollarGeo = new THREE.TorusGeometry(CONDUCTOR_RADIUS_MM, 0.34, 12, 48);
    const endCollarMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x78350f,
      emissiveIntensity: 0.22,
      metalness: 0.78,
      roughness: 0.24,
    });
    const endCapGeo = new THREE.CircleGeometry(CONDUCTOR_RADIUS_MM, 48);
    const endCapMat = new THREE.MeshStandardMaterial({
      color: 0x9a3412,
      metalness: 0.55,
      roughness: 0.36,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    [-1, 1].forEach((endSign) => {
      const collar = new THREE.Mesh(endCollarGeo, endCollarMat);
      collar.position.z = endSign * (CONDUCTOR_LENGTH_MM / 2);
      collar.renderOrder = 3;
      model.add(collar);
      const cap = new THREE.Mesh(endCapGeo, endCapMat);
      cap.position.z = endSign * (CONDUCTOR_LENGTH_MM / 2);
      cap.renderOrder = 3;
      model.add(cap);
    });

    // Concentric field loops & directional cones (updated in-place when current changes!)
    const loopRadii = mode === 'iron-ring' ? [16, 23, 31, 36] : [13, 21, 31, 42];
    const loopZ = mode === 'iron-ring' ? 10.2 : 1;
    const loopMeshes: THREE.Mesh[] = [];
    const loopMaterials: THREE.MeshBasicMaterial[] = [];
    const arrowItems: Array<{ mesh: THREE.Mesh; material: THREE.MeshBasicMaterial; radius: number; angle: number }> = [];

    loopRadii.forEach((radius, radiusIndex) => {
      const loopMat = new THREE.MeshBasicMaterial({
        color: radiusIndex === 0 ? 0xf8fafc : 0x93c5fd,
        transparent: true,
        opacity: 0.45,
        depthTest: mode !== 'iron-ring',
      });
      loopMaterials.push(loopMat);
      const loop = new THREE.Mesh(
        new THREE.TorusGeometry(radius, radiusIndex === 0 ? 0.68 : 0.48, 10, 112),
        loopMat,
      );
      loop.position.z = loopZ;
      loop.renderOrder = 4;
      model.add(loop);
      loopMeshes.push(loop);

      [0.55, 2.65, 4.75].forEach((angle) => {
        const arrowMat = new THREE.MeshBasicMaterial({
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.85,
          depthTest: mode !== 'iron-ring',
        });
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(1.25, 4.2, 12), arrowMat);
        arrow.position.set(radius * Math.cos(angle), radius * Math.sin(angle), loopZ + 0.4);
        arrow.renderOrder = 5;
        model.add(arrow);
        arrowItems.push({ mesh: arrow, material: arrowMat, radius, angle });
      });
    });

    // Positive charge flow (+q) drifting INSIDE the copper wire in the direction of conventional current I.
    const CHARGE_COUNT = 26;
    const CHARGE_SPAN_MM = CONDUCTOR_LENGTH_MM - 5;
    const GOLDEN_ANGLE = 2.399963229728653;
    const chargeTexture = createPositiveChargeTexture();
    const chargeItems: Array<{
      sprite: THREE.Sprite;
      material: THREE.SpriteMaterial;
      baseX: number;
      baseY: number;
      phase: number;
      speedFactor: number;
      wobblePhase: number;
    }> = [];
    for (let i = 0; i < CHARGE_COUNT; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: chargeTexture,
        transparent: true,
        opacity: 0.94,
        depthTest: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.set(3.85, 3.85, 1);
      sprite.renderOrder = 2;
      model.add(sprite);

      // Fill interior cross-section cleanly inside r <= 3.0 mm (wire radius is 5 mm)
      const radialFrac = Math.sqrt(((i * 7) % CHARGE_COUNT + 0.5) / CHARGE_COUNT);
      const r = 0.5 + radialFrac * 2.5;
      const theta = i * GOLDEN_ANGLE;
      chargeItems.push({
        sprite,
        material,
        baseX: r * Math.cos(theta),
        baseY: r * Math.sin(theta),
        phase: (i + 0.5) / CHARGE_COUNT,
        speedFactor: 0.88 + ((i * 5) % 7) * 0.04,
        wobblePhase: i * 1.37,
      });
    }

    // Axial conventional current arrow (+I) emerging cleanly from the wire end
    const axialGroup = new THREE.Group();
    const arrowShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 7.5, 16),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
    );
    const arrowHead = new THREE.Mesh(
      new THREE.ConeGeometry(2.8, 8.2, 20),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
    );
    axialGroup.add(arrowShaft, arrowHead);
    model.add(axialGroup);

    const grid = new THREE.GridHelper(110, 22, 0x334155, 0x1e293b);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -12;
    const gridMaterial = grid.material as THREE.Material;
    gridMaterial.transparent = true;
    gridMaterial.opacity = mode === 'iron-ring' ? 0.18 : 0.32;
    scene.add(grid);

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let flowProgress = 0;
    let orbitOffsetRad = 0;

    const apply = () => {
      const { currentA: curr, saturated: sat, previewOnly: preview, hideFieldLoops: hideLoops } = propsRef.current;
      const hasCurrent = Math.abs(curr) > 0.01;
      const fieldDirection = curr < 0 ? -1 : 1;
      const normalizedStrength = Math.min(1, Math.abs(curr) / (mode === 'iron-ring' ? 800 : 16));
      const fieldOpacity = !hasCurrent ? 0.12 : preview ? 0.24 : 0.36 + normalizedStrength * 0.46;

      if (ringMaterial && ringEdgeMaterial) {
        ringMaterial.color.setHex(sat ? 0x9f3f46 : 0x64748b);
        ringMaterial.emissive.setHex(sat ? 0x7f1d1d : 0x0f172a);
        ringMaterial.emissiveIntensity = sat ? 0.24 : 0.04;
        ringEdgeMaterial.color.setHex(sat ? 0xfca5a5 : 0x94a3b8);
      }

      loopMeshes.forEach((mesh, idx) => {
        mesh.visible = !hideLoops;
        loopMaterials[idx].opacity = fieldOpacity * (1 - idx * 0.08);
      });

      arrowItems.forEach(({ mesh, material, radius, angle }) => {
        mesh.visible = hasCurrent && !preview && !hideLoops;
        if (mesh.visible) {
          const theta = angle + orbitOffsetRad * fieldDirection;
          mesh.position.set(radius * Math.cos(theta), radius * Math.sin(theta), loopZ + 0.4);
          const tangent = new THREE.Vector3(
            -Math.sin(theta) * fieldDirection,
            Math.cos(theta) * fieldDirection,
            0,
          );
          orientAlong(mesh, tangent);
          material.opacity = Math.min(1, fieldOpacity + 0.18);
        }
      });

      const axialDirection = new THREE.Vector3(0, 0, fieldDirection);
      const chargeDirection = fieldDirection;
      chargeItems.forEach(({ sprite, material, baseX, baseY, phase, speedFactor, wobblePhase }) => {
        const t = (((phase + flowProgress * speedFactor) % 1) + 1) % 1;
        const z = chargeDirection * ((t - 0.5) * CHARGE_SPAN_MM);
        const edgeFade = Math.min(1, t / 0.09, (1 - t) / 0.09);
        const wobbleX = hasCurrent ? Math.sin(wobblePhase + flowProgress * Math.PI * 5) * 0.16 : 0;
        const wobbleY = hasCurrent ? Math.cos(wobblePhase + flowProgress * Math.PI * 5) * 0.16 : 0;
        sprite.position.set(baseX + wobbleX, baseY + wobbleY, z);
        material.opacity = (hasCurrent ? 0.62 + normalizedStrength * 0.36 : 0.44) * edgeFade;
      });

      axialGroup.visible = hasCurrent;
      if (hasCurrent) {
        orientAlong(arrowShaft, axialDirection);
        arrowShaft.position.z = fieldDirection * (CONDUCTOR_LENGTH_MM / 2 + 3.4);
        orientAlong(arrowHead, axialDirection);
        arrowHead.position.z = fieldDirection * (CONDUCTOR_LENGTH_MM / 2 + 10.6);
      }
    };
    applyRef.current = apply;
    apply();

    const resize = () => {
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    let animationFrame = 0;
    let lastTimeMs = performance.now();
    const render = (nowMs: number) => {
      const dtSec = Math.min(0.05, Math.max(0, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;
      const { currentA: curr, previewOnly: preview, hideFieldLoops: hideLoops } = propsRef.current;
      const hasCurrent = Math.abs(curr) > 0.01;
      if (!reducedMotion && hasCurrent) {
        const normalizedStrength = Math.min(1, Math.abs(curr) / (mode === 'iron-ring' ? 800 : 16));
        flowProgress += dtSec * (0.24 + normalizedStrength * 0.32);
        if (!preview && !hideLoops) {
          orbitOffsetRad = (orbitOffsetRad + dtSec * (0.35 + normalizedStrength * 0.45)) % (Math.PI * 2);
        }
        apply();
      }
      controls.update();
      renderer.render(scene, camera);
      animationFrame = window.requestAnimationFrame(render);
    };
    animationFrame = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (
          object instanceof THREE.Mesh
          || object instanceof THREE.Line
          || object instanceof THREE.LineLoop
          || object instanceof THREE.LineSegments
          || object instanceof THREE.Sprite
        ) {
          object.geometry?.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      chargeTexture.dispose();
      environmentTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [mode]);

  React.useEffect(() => {
    applyRef.current();
  }, [currentA, saturated, previewOnly, hideFieldLoops]);

  const hasCurrent = Math.abs(currentA) > 0.01;
  const circulation = previewOnly || hideFieldLoops
    ? 'predict B direction'
    : !hasCurrent
      ? 'no field'
      : currentA > 0
        ? 'counterclockwise B'
        : 'clockwise B';
  const axialDirection = !hasCurrent ? '0 A' : currentA > 0 ? '⊙ out of screen' : '⊗ into screen';

  return (
    <div className={`current-conductor-three is-${mode}`}>
      {!hideLegend ? (
        <div className="current-conductor-three-legend" aria-hidden="true">
          <span className="is-copper">Copper wire · {currentA > 0 ? '+' : ''}{currentA.toFixed(0)} A ({axialDirection})</span>
          <span className="is-charge">{hasCurrent ? 'Conventional current I (+q flow)' : 'No current (I = 0 A)'}</span>
          {mode === 'iron-ring' ? (
            <span className={saturated ? 'is-saturated' : 'is-steel'}>
              {saturated ? 'Steel ring · saturated' : 'M350-50A electrical steel ring'}
            </span>
          ) : (
            <span className="is-air">2D slice plane (air)</span>
          )}
          <span className="is-field">{circulation}</span>
        </div>
      ) : null}
      <div className="current-conductor-three-hint">
        Drag to orbit · Scroll to zoom · white arrow &amp; red + = conventional current I
      </div>
      <div
        ref={containerRef}
        className="current-conductor-three-canvas"
        role="img"
        aria-label={`Interactive 3D view of a copper conductor carrying ${currentA} amperes ${axialDirection}`}
      />
    </div>
  );
};
