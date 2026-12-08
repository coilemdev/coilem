import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface FieldForce3DProps {
  angleDeg?: number;
  currentA: number;
  fieldSource: 'combined' | 'magnet' | 'wire';
  forceYN: number;
  poleGapMm: number;
  /** Hide the resulting force arrow & wire field rings when previewing Step 1 before prediction. */
  previewOnly?: boolean;
}

const BACKGROUND = 0x080d16;
const MAGNET_WIDTH_MM = 24;
const MAGNET_HEIGHT_MM = 12;
const SOLVED_DEPTH_MM = 10;
const WIRE_RADIUS_MM = 4;
const FIELD_DEPTH_SLICES = [-3.6, 0, 3.6] as const;
const CURRENT_VECTOR_COLOR = 0x22c55e;
const FORCE_VECTOR_COLOR = 0xf59e0b;

interface SceneRig {
  leftSouth: THREE.Group;
  leftNorth: THREE.Group;
  rightSouth: THREE.Group;
  rightNorth: THREE.Group;
  northMaterial: THREE.MeshStandardMaterial;
  southMaterial: THREE.MeshStandardMaterial;
  copperMaterial: THREE.MeshStandardMaterial;
  wireAssembly: THREE.Group;
  selfFieldGroup: THREE.Group;
  currentArrow: THREE.ArrowHelper;
  magnetFieldArrows: THREE.ArrowHelper[];
  forceArrow: THREE.ArrowHelper;
  angleGroup: THREE.Group;
  angleCurrentArrow: THREE.ArrowHelper;
  angleArc: THREE.Line;
  angleSprite: THREE.Sprite;
  angleCtx: CanvasRenderingContext2D | null;
  angleTex: THREE.CanvasTexture;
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

function makeMagnetHalf(geometry: THREE.BoxGeometry, material: THREE.MeshStandardMaterial, edgeColor: number) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry, 24),
    new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.56 }),
  );
  group.add(edges);
  return group;
}

function styleArrowOverlay(arrow: THREE.ArrowHelper, lineOpacity = 0.92, coneOpacity = 0.96, renderOrder = 5) {
  [arrow.line.material, arrow.cone.material].forEach((material, idx) => {
    const materials = Array.isArray(material) ? material : [material];
    materials.forEach((mat) => {
      mat.depthTest = false;
      mat.transparent = true;
      mat.opacity = idx === 0 ? lineOpacity : coneOpacity;
    });
  });
  arrow.line.renderOrder = renderOrder;
  arrow.cone.renderOrder = renderOrder;
}

function drawAngleCanvas(ctx: CanvasRenderingContext2D | null, deg: number) {
  if (!ctx) return;
  ctx.clearRect(0, 0, 256, 96);
  ctx.fillStyle = 'rgba(3, 7, 18, 0.92)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 80, 16);
  ctx.fill();
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#fef3c7';
  ctx.font = '700 38px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`θ = ${deg}°`, 128, 49);
}

/**
 * Persistent 60 FPS 3D viewer for Lesson 4 (wire between N42 poles).
 * Updates gap spacing, wire orientation θ, self-field rings, current vector,
 * and resulting force arrow in-place without recreating WebGLRenderer.
 */
export const FieldForce3D: React.FC<FieldForce3DProps> = ({
  angleDeg = 90,
  currentA,
  fieldSource,
  forceYN,
  poleGapMm,
  previewOnly = false,
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const rigRef = React.useRef<SceneRig | null>(null);

  const normalizedAngleDeg = Math.min(360, Math.max(0, Math.round(angleDeg)));
  const angleRad = (normalizedAngleDeg * Math.PI) / 180;

  // Build WebGL scene ONCE per mount
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    scene.fog = new THREE.Fog(BACKGROUND, 105, 230);

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 500);
    camera.position.set(62, 40, 70);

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
    controls.minDistance = 36;
    controls.maxDistance = 155;

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x111827, 1.35));
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(65, 85, 75);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x67e8f9, 1.2);
    rim.position.set(-60, 10, -65);
    scene.add(rim);
    const copperFill = new THREE.DirectionalLight(0xf59e0b, 0.8);
    copperFill.position.set(30, -35, 55);
    scene.add(copperFill);

    const model = new THREE.Group();
    model.rotation.x = -0.03;
    scene.add(model);

    const northMaterial = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.11,
      metalness: 0.42,
      roughness: 0.29,
      transparent: true,
      opacity: 1,
    });
    const southMaterial = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x2563eb,
      emissiveIntensity: 0.11,
      metalness: 0.42,
      roughness: 0.29,
      transparent: true,
      opacity: 1,
    });
    const copperMaterial = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0x92400e,
      emissiveIntensity: 0.16,
      metalness: 0.72,
      roughness: 0.24,
      transparent: true,
      opacity: 1,
    });

    const magnetHalfGeometry = new THREE.BoxGeometry(MAGNET_WIDTH_MM / 2, MAGNET_HEIGHT_MM, SOLVED_DEPTH_MM);
    const leftSouth = makeMagnetHalf(magnetHalfGeometry, southMaterial, 0x93c5fd);
    const leftNorth = makeMagnetHalf(magnetHalfGeometry, northMaterial, 0xfca5a5);
    const rightSouth = makeMagnetHalf(magnetHalfGeometry, southMaterial, 0x93c5fd);
    const rightNorth = makeMagnetHalf(magnetHalfGeometry, northMaterial, 0xfca5a5);
    model.add(leftSouth, leftNorth, rightSouth, rightNorth);

    // Wire + its self-field rings rotate together inside wireAssembly around local +Z = current axis
    const wireAssembly = new THREE.Group();
    model.add(wireAssembly);

    const wireGeometry = new THREE.CylinderGeometry(WIRE_RADIUS_MM, WIRE_RADIUS_MM, SOLVED_DEPTH_MM + 4, 48, 1, false);
    wireGeometry.rotateX(Math.PI / 2); // Align cylinder along local +Z
    const wireMesh = new THREE.Mesh(wireGeometry, copperMaterial);
    wireMesh.castShadow = true;
    wireMesh.receiveShadow = true;
    wireAssembly.add(wireMesh);
    wireAssembly.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(wireGeometry, 24),
      new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55 }),
    ));

    // Self-field rings (local XY plane around local +Z axis; CCW when looking from +Z)
    const selfFieldGroup = new THREE.Group();
    wireAssembly.add(selfFieldGroup);
    const ringGeo = new THREE.TorusGeometry(8.8, 0.2, 8, 72);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.52, depthWrite: false });
    FIELD_DEPTH_SLICES.forEach((depth) => {
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.z = depth;
      selfFieldGroup.add(ring);
      [0, Math.PI].forEach((a) => {
        const tangent = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0).normalize();
        const origin = new THREE.Vector3(8.8 * Math.cos(a), 8.8 * Math.sin(a), depth + 0.18);
        const tick = new THREE.ArrowHelper(tangent, origin, 2.8, 0x67e8f9, 0.9, 0.58);
        selfFieldGroup.add(tick);
      });
    });

    // Current arrow along local +Z inside wireAssembly
    const currentArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, -SOLVED_DEPTH_MM / 2 - 7),
      SOLVED_DEPTH_MM + 14,
      CURRENT_VECTOR_COLOR,
      2.7,
      1.7,
    );
    styleArrowOverlay(currentArrow, 0.95, 0.98, 6);
    wireAssembly.add(currentArrow);

    // Permanent magnet B field arrows across gap (+X)
    const fieldSampleY = [-2.8, 0, 2.8] as const;
    const magnetFieldArrows = FIELD_DEPTH_SLICES.map((z, idx) => {
      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(-11, fieldSampleY[idx], z),
        22,
        0x67e8f9,
        1.7,
        1.05,
      );
      styleArrowOverlay(arrow, 0.72, 0.86, 4);
      model.add(arrow);
      return arrow;
    });

    // Resulting force arrow (+Y or -Y)
    const forceArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, WIRE_RADIUS_MM + 1, SOLVED_DEPTH_MM / 2 + 2),
      13,
      FORCE_VECTOR_COLOR,
      3.0,
      1.9,
    );
    styleArrowOverlay(forceArrow, 0.98, 1.0, 7);
    model.add(forceArrow);

    // Angle θ gauge below the wire
    const angleGroup = new THREE.Group();
    angleGroup.position.set(-2, -10.5, 0);
    model.add(angleGroup);
    const angleBRef = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 0), 8, 0x67e8f9, 1.6, 1.0);
    angleGroup.add(angleBRef);
    const angleCurrentArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 0), 8, CURRENT_VECTOR_COLOR, 1.6, 1.0);
    angleGroup.add(angleCurrentArrow);
    const angleArc = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.9, depthTest: false }),
    );
    angleArc.renderOrder = 5;
    angleGroup.add(angleArc);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const angleCtx = canvas.getContext('2d');
    drawAngleCanvas(angleCtx, 90);
    const angleTex = new THREE.CanvasTexture(canvas);
    angleTex.colorSpace = THREE.SRGBColorSpace;
    const angleSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: angleTex, transparent: true, depthTest: false }));
    angleSprite.scale.set(7.4, 2.75, 1);
    angleGroup.add(angleSprite);

    const grid = new THREE.GridHelper(90, 18, 0x334155, 0x1e293b);
    grid.position.y = -12;
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.28;
    scene.add(grid);

    rigRef.current = {
      leftSouth,
      leftNorth,
      rightSouth,
      rightNorth,
      northMaterial,
      southMaterial,
      copperMaterial,
      wireAssembly,
      selfFieldGroup,
      currentArrow,
      magnetFieldArrows,
      forceArrow,
      angleGroup,
      angleCurrentArrow,
      angleArc,
      angleSprite,
      angleCtx,
      angleTex,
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

    let frame = 0;
    const render = () => {
      controls.update();
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(render);
    };
    render();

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

  // Mutate transforms, materials & arrows in-place at 60 FPS whenever props change
  React.useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;

    const magnetActive = fieldSource !== 'wire';
    const wireActive = fieldSource !== 'magnet';
    const hasCurrent = wireActive && Math.abs(currentA) > 1e-4;
    const currentSign = currentA >= 0 ? 1 : -1;
    const dirX = Math.cos(angleRad);
    const dirZ = Math.sin(angleRad) * currentSign;
    const currentVec = new THREE.Vector3(dirX, 0, dirZ).normalize();

    // Update magnet positions for poleGapMm
    const innerX = WIRE_RADIUS_MM + poleGapMm;
    const outerX = innerX + MAGNET_WIDTH_MM;
    const halfW = MAGNET_WIDTH_MM / 2;
    rig.leftSouth.position.x = -outerX + halfW / 2;
    rig.leftNorth.position.x = -innerX - halfW / 2;
    rig.rightSouth.position.x = innerX + halfW / 2;
    rig.rightNorth.position.x = outerX - halfW / 2;

    // Update active/dimmed materials
    rig.northMaterial.color.setHex(magnetActive ? 0xef4444 : 0x475569);
    rig.northMaterial.emissive.setHex(magnetActive ? 0xef4444 : 0x0f172a);
    rig.northMaterial.emissiveIntensity = magnetActive ? 0.11 : 0.02;
    rig.northMaterial.opacity = magnetActive ? 1 : 0.42;

    rig.southMaterial.color.setHex(magnetActive ? 0x2563eb : 0x475569);
    rig.southMaterial.emissive.setHex(magnetActive ? 0x2563eb : 0x0f172a);
    rig.southMaterial.emissiveIntensity = magnetActive ? 0.11 : 0.02;
    rig.southMaterial.opacity = magnetActive ? 1 : 0.42;

    rig.copperMaterial.color.setHex(wireActive ? 0xd97706 : 0x64748b);
    rig.copperMaterial.emissive.setHex(wireActive ? 0x92400e : 0x0f172a);
    rig.copperMaterial.emissiveIntensity = wireActive ? 0.16 : 0.02;
    rig.copperMaterial.opacity = wireActive ? 1 : 0.5;

    // Orient wireAssembly so local +Z points along currentVec
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), currentVec);
    rig.wireAssembly.quaternion.copy(quat);
    rig.currentArrow.visible = hasCurrent;
    rig.selfFieldGroup.visible = hasCurrent && !previewOnly;

    // Update B-field gap arrows
    const fieldSpan = Math.max(2, innerX * 2 - 0.8);
    rig.magnetFieldArrows.forEach((arrow) => {
      arrow.visible = magnetActive;
      arrow.position.x = -innerX + 0.4;
      arrow.setLength(fieldSpan, 1.7, 1.05);
    });

    // Update resulting force arrow
    const showForce = !previewOnly && fieldSource === 'combined' && Math.abs(forceYN) > 1e-6;
    rig.forceArrow.visible = showForce;
    if (showForce) {
      const up = forceYN > 0;
      rig.forceArrow.setDirection(new THREE.Vector3(0, up ? 1 : -1, 0));
      rig.forceArrow.position.set(0, up ? WIRE_RADIUS_MM + 1 : -WIRE_RADIUS_MM - 1, SOLVED_DEPTH_MM / 2 + 2);
      const len = Math.min(16, Math.max(7, 7 + Math.abs(forceYN) * 320));
      rig.forceArrow.setLength(len, 2.8, 1.8);
    }

    // Update angle gauge
    rig.angleGroup.visible = hasCurrent && !previewOnly;
    if (hasCurrent && !previewOnly) {
      rig.angleCurrentArrow.setDirection(currentVec);
      const signedRad = angleRad * currentSign;
      const segs = Math.max(20, Math.ceil(Math.abs(normalizedAngleDeg) / 6));
      const pts = Array.from({ length: segs + 1 }, (_, i) => {
        const a = (i / segs) * signedRad;
        return new THREE.Vector3(Math.cos(a) * 4.2, 0, Math.sin(a) * 4.2);
      });
      rig.angleArc.geometry.dispose();
      rig.angleArc.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      drawAngleCanvas(rig.angleCtx, normalizedAngleDeg);
      rig.angleTex.needsUpdate = true;
      const mid = signedRad / 2;
      rig.angleSprite.position.set(Math.cos(mid) * 8.6, -2.0, Math.sin(mid) * 8.6);
    }
  }, [angleRad, currentA, fieldSource, forceYN, normalizedAngleDeg, poleGapMm, previewOnly]);

  const currentDirection = normalizedAngleDeg === 0 || normalizedAngleDeg === 360
    ? currentA >= 0 ? 'along B (+X)' : 'against B (−X)'
    : normalizedAngleDeg === 180
      ? currentA >= 0 ? 'against B (−X)' : 'along B (+X)'
      : normalizedAngleDeg === 90
        ? currentA >= 0 ? '⊙ out (+Z)' : '⊗ into (−Z)'
        : normalizedAngleDeg === 270
          ? currentA >= 0 ? '⊗ into (−Z)' : '⊙ out (+Z)'
          : `θ = ${normalizedAngleDeg}°`;
  const forceLabel = previewOnly
    ? 'predict F direction'
    : Math.abs(forceYN) < 1e-6 ? '0 mN (zero force)' : forceYN > 0 ? '↑ up (+Y)' : '↓ down (−Y)';

  return (
    <div className="field-force-three">
      <div className="field-force-three-legend" aria-hidden="true">
        <span className="is-magnet">N42 poles · B → +X</span>
        <span className="is-copper">Copper wire</span>
        <span className="is-current">I: {currentDirection}</span>
        {fieldSource === 'combined' ? <span className="is-force">F: {forceLabel}</span> : null}
        <em>{poleGapMm.toFixed(1)} mm gap · 10 mm depth</em>
      </div>
      <div className="field-force-three-footer" aria-hidden="true">
        <div className="field-force-three-axis">
          <span><b>Y</b> ↑</span>
          <span><b>X</b> →</span>
          <span><b>Z</b> ↗</span>
        </div>
        <div className="field-force-three-hint">
          Drag to orbit · Scroll to zoom · {previewOnly ? 'predict I × B' : '60 FPS live'}
        </div>
      </div>
      <div
        ref={containerRef}
        className="field-force-three-canvas"
        role="img"
        aria-label={`Interactive 3D view of copper conductor between N42 poles separated by ${poleGapMm.toFixed(1)} mm at angle ${normalizedAngleDeg} degrees`}
      />
    </div>
  );
};
