import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface MotorEffectLoop3DProps {
  currentA: number;
  fieldT: number;
  sideForceN: number;
  loopAngleDeg: number;
  torqueNm: number;
}

const BACKGROUND = 0x080d16;
const LOOP_HALF_WIDTH = 8;
const LOOP_BACK_Z = -13;
const LOOP_FRONT_Z = 18;
const LEAD_Z = 25;

interface LoopRig {
  loopAssembly: THREE.Group;
  leftSource: THREE.Mesh;
  rightSource: THREE.Mesh;
  sourcePosMat: THREE.MeshStandardMaterial;
  sourceNegMat: THREE.MeshStandardMaterial;
  leftCurrentArrow: THREE.ArrowHelper;
  rightCurrentArrow: THREE.ArrowHelper;
  leftForceArrow: THREE.ArrowHelper;
  rightForceArrow: THREE.ArrowHelper;
  normalArrow: THREE.ArrowHelper;
  leftLabelTex: THREE.CanvasTexture;
  leftLabelCtx: CanvasRenderingContext2D | null;
  rightLabelTex: THREE.CanvasTexture;
  rightLabelCtx: CanvasRenderingContext2D | null;
  currentSignRef: { value: number };
}

function disposeSceneObject(object: THREE.Object3D) {
  if (object instanceof THREE.Sprite) {
    object.material.map?.dispose();
    object.material.dispose();
    return;
  }
  if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments)) return;
  object.geometry?.dispose();
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  materials.forEach((material) => material.dispose());
}

function openHorizontalLoopCurve() {
  // Ordered from right (+V) -> right active side (-Z, into screen) -> back -> left active side (+Z, out of screen) -> left (-)
  const points = [
    new THREE.Vector3(2, 0, LEAD_Z),
    new THREE.Vector3(2, 0, LOOP_FRONT_Z),
    new THREE.Vector3(LOOP_HALF_WIDTH, 0, LOOP_FRONT_Z),
    new THREE.Vector3(LOOP_HALF_WIDTH, 0, LOOP_BACK_Z),
    new THREE.Vector3(-LOOP_HALF_WIDTH, 0, LOOP_BACK_Z),
    new THREE.Vector3(-LOOP_HALF_WIDTH, 0, LOOP_FRONT_Z),
    new THREE.Vector3(-2, 0, LOOP_FRONT_Z),
    new THREE.Vector3(-2, 0, LEAD_Z),
  ];
  return new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.05);
}

function drawTerminalLabel(ctx: CanvasRenderingContext2D | null, text: string, color: string) {
  if (!ctx) return;
  ctx.clearRect(0, 0, 256, 96);
  ctx.fillStyle = 'rgba(3, 7, 18, 0.9)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 80, 16);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = '700 44px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 49);
}

/**
 * Persistent 60 FPS 3D motor-effect loop viewer.
 * Scrubbing loopAngleDeg (δ) or spinning the loop mutates rotation & arrows in-place
 * with zero WebGL context teardown.
 */
export const MotorEffectLoop3D: React.FC<MotorEffectLoop3DProps> = ({
  currentA,
  fieldT,
  sideForceN,
  loopAngleDeg,
  torqueNm,
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const rigRef = React.useRef<LoopRig | null>(null);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    scene.fog = new THREE.Fog(BACKGROUND, 92, 210);

    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400);
    camera.position.set(-10, 40, 74);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const environmentTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = 0.55;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, -3);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 38;
    controls.maxDistance = 145;

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x111827, 1.45));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(55, 75, 70);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x67e8f9, 1.1);
    rim.position.set(-60, 15, -55);
    scene.add(rim);

    const model = new THREE.Group();
    model.rotation.x = -0.04;
    scene.add(model);

    const loopAssembly = new THREE.Group();
    model.add(loopAssembly);

    const northMaterial = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.12,
      metalness: 0.38,
      roughness: 0.3,
    });
    const southMaterial = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1e3a8a,
      emissiveIntensity: 0.12,
      metalness: 0.38,
      roughness: 0.3,
    });
    const poleGeometry = new THREE.BoxGeometry(18, 34, 18);
    const leftPole = new THREE.Mesh(poleGeometry, northMaterial);
    leftPole.position.x = -24;
    leftPole.castShadow = true;
    leftPole.receiveShadow = true;
    model.add(leftPole);

    const rightPole = new THREE.Mesh(poleGeometry, southMaterial);
    rightPole.position.x = 24;
    rightPole.castShadow = true;
    rightPole.receiveShadow = true;
    model.add(rightPole);

    const loopCurve = openHorizontalLoopCurve();
    const copperMaterial = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0x92400e,
      emissiveIntensity: 0.18,
      metalness: 0.74,
      roughness: 0.22,
    });
    const loop = new THREE.Mesh(new THREE.TubeGeometry(loopCurve, 180, 1.05, 16, false), copperMaterial);
    loop.castShadow = true;
    loop.receiveShadow = true;
    loopAssembly.add(loop);

    const sourcePosMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.2,
      metalness: 0.42,
      roughness: 0.3,
    });
    const sourceNegMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1e3a8a,
      emissiveIntensity: 0.2,
      metalness: 0.42,
      roughness: 0.3,
    });
    const sourceGeo = new THREE.BoxGeometry(4, 3.4, 5.2);
    const leftSource = new THREE.Mesh(sourceGeo, sourceNegMat);
    leftSource.position.set(-2.1, 0, 29);
    loopAssembly.add(leftSource);
    const rightSource = new THREE.Mesh(sourceGeo, sourcePosMat);
    rightSource.position.set(2.1, 0, 29);
    loopAssembly.add(rightSource);

    const makeTerminal = (x: number, text: string, color: string) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 96;
      const ctx = c.getContext('2d');
      drawTerminalLabel(ctx, text, color);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
      sprite.scale.set(6.2, 2.3, 1);
      sprite.position.set(x, 4, 29);
      loopAssembly.add(sprite);
      return { ctx, tex };
    };
    const leftLabel = makeTerminal(-3.5, '−', '#93c5fd');
    const rightLabel = makeTerminal(3.5, '+V', '#fca5a5');

    // Static B field arrows (+X)
    const fieldLength = 31;
    [-5, 1, 7].forEach((y) => {
      [-10, 0, 10].forEach((z) => {
        model.add(new THREE.ArrowHelper(
          new THREE.Vector3(1, 0, 0),
          new THREE.Vector3(-fieldLength / 2, y, z),
          fieldLength,
          0x67e8f9,
          1.8,
          1.1,
        ));
      });
    });

    // Dynamic arrows updated in-place
    const leftCurrentArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-LOOP_HALF_WIDTH, 1.4, -10), 16, 0xfbbf24, 2.2, 1.3);
    const rightCurrentArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(LOOP_HALF_WIDTH, 1.4, 10), 16, 0xfbbf24, 2.2, 1.3);
    loopAssembly.add(leftCurrentArrow, rightCurrentArrow);

    const leftForceArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-LOOP_HALF_WIDTH, 1.5, 0), 13, 0xf59e0b, 3, 1.8);
    const rightForceArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(LOOP_HALF_WIDTH, -1.5, 0), 13, 0xf59e0b, 3, 1.8);
    model.add(leftForceArrow, rightForceArrow);

    const normalArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1.5, 0), 10, 0xa5f3fc, 2.4, 1.4);
    loopAssembly.add(normalArrow);

    // Glowing charge beads flowing smoothly around the loop
    const beadMaterial = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.78,
      roughness: 0.18,
    });
    const beadGeo = new THREE.SphereGeometry(0.7, 14, 10);
    const beads = Array.from({ length: 8 }, () => {
      const bead = new THREE.Mesh(beadGeo, beadMaterial);
      loopAssembly.add(bead);
      return bead;
    });

    const grid = new THREE.GridHelper(92, 18, 0x334155, 0x1e293b);
    grid.position.y = -18;
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.28;
    scene.add(grid);

    const currentSignRef = { value: 1 };
    rigRef.current = {
      loopAssembly,
      leftSource,
      rightSource,
      sourcePosMat,
      sourceNegMat,
      leftCurrentArrow,
      rightCurrentArrow,
      leftForceArrow,
      rightForceArrow,
      normalArrow,
      leftLabelTex: leftLabel.tex,
      leftLabelCtx: leftLabel.ctx,
      rightLabelTex: rightLabel.tex,
      rightLabelCtx: rightLabel.ctx,
      currentSignRef,
    };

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

    const startedAt = performance.now();
    let frame = 0;
    const render = (now: number) => {
      const elapsed = (now - startedAt) / 1000;
      const dir = currentSignRef.value;
      beads.forEach((bead, index) => {
        const progress = ((index / beads.length) + dir * elapsed * 0.09 + 10) % 1;
        bead.position.copy(loopCurve.getPointAt(progress));
      });
      controls.update();
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(render);
    };
    frame = window.requestAnimationFrame(render);

    return () => {
      rigRef.current = null;
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse(disposeSceneObject);
      environmentTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  // In-place 60 FPS transform update
  React.useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;

    const positive = currentA >= 0;
    rig.currentSignRef.value = positive ? 1 : -1;

    const rotRad = THREE.MathUtils.degToRad(loopAngleDeg - 90);
    rig.loopAssembly.rotation.z = rotRad;

    rig.leftSource.material = positive ? rig.sourceNegMat : rig.sourcePosMat;
    rig.rightSource.material = positive ? rig.sourcePosMat : rig.sourceNegMat;
    drawTerminalLabel(rig.leftLabelCtx, positive ? '−' : '+V', positive ? '#93c5fd' : '#fca5a5');
    rig.leftLabelTex.needsUpdate = true;
    drawTerminalLabel(rig.rightLabelCtx, positive ? '+V' : '−', positive ? '#fca5a5' : '#93c5fd');
    rig.rightLabelTex.needsUpdate = true;

    rig.leftCurrentArrow.setDirection(new THREE.Vector3(0, 0, positive ? 1 : -1));
    rig.leftCurrentArrow.position.set(-LOOP_HALF_WIDTH, 1.4, positive ? -10 : 10);
    rig.rightCurrentArrow.setDirection(new THREE.Vector3(0, 0, positive ? -1 : 1));
    rig.rightCurrentArrow.position.set(LOOP_HALF_WIDTH, 1.4, positive ? 10 : -10);

    const leftOrigin = new THREE.Vector3(-LOOP_HALF_WIDTH, 0, 0)
      .applyAxisAngle(new THREE.Vector3(0, 0, 1), rotRad)
      .add(new THREE.Vector3(0, positive ? 1.5 : -1.5, 0));
    const rightOrigin = new THREE.Vector3(LOOP_HALF_WIDTH, 0, 0)
      .applyAxisAngle(new THREE.Vector3(0, 0, 1), rotRad)
      .add(new THREE.Vector3(0, positive ? -1.5 : 1.5, 0));

    rig.leftForceArrow.setDirection(new THREE.Vector3(0, positive ? 1 : -1, 0));
    rig.leftForceArrow.position.copy(leftOrigin);
    rig.rightForceArrow.setDirection(new THREE.Vector3(0, positive ? -1 : 1, 0));
    rig.rightForceArrow.position.copy(rightOrigin);

    rig.normalArrow.setDirection(new THREE.Vector3(0, positive ? 1 : -1, 0));
    rig.normalArrow.position.set(0, positive ? 1.5 : -1.5, 0);
  }, [currentA, loopAngleDeg]);

  const torqueSign = Math.abs(torqueNm) < 1e-9 ? '0 (dead spot)' : torqueNm > 0 ? '+Z (CCW)' : '−Z (CW)';

  return (
    <div className="field-force-three motor-effect-three">
      <div className="field-force-three-legend" aria-hidden="true">
        <span className="is-magnet">N42 poles · B → +X</span>
        <span className="is-copper">Copper loop · {currentA >= 0 ? '+' : ''}{currentA.toFixed(0)} A</span>
        <span className="is-force">Torque: {torqueSign}</span>
        <em>B {fieldT.toFixed(3)} T · F {(sideForceN * 1e3).toFixed(1)} mN · τ {(torqueNm * 1e3).toFixed(2)} mN·m</em>
      </div>
      <div className="field-force-three-footer" aria-hidden="true">
        <div className="field-force-three-axis">
          <span><b>Y</b> ↑ force</span>
          <span><b>X</b> → field</span>
          <span><b>Z</b> ↗ axis</span>
        </div>
        <div className="field-force-three-hint">Drag to orbit · beads flow +V → −V</div>
      </div>
      <div
        ref={containerRef}
        className="field-force-three-canvas"
        role="img"
        aria-label={`Interactive 3D motor loop at ${loopAngleDeg} degrees producing ${(torqueNm * 1e3).toFixed(2)} mN·m torque`}
      />
    </div>
  );
};
