import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FLUX_OVER_RANGE_COLOR, FLUX_SCALE_MAX_T, HEAT_COLORS } from '../../public/fluxColorScale';
import type {
  ThreePhaseMotorFieldComponent,
  ThreePhaseMotorFrameData,
} from './lessonSolveTypes';

interface ThreePhaseMotor3DProps {
  frameData: ThreePhaseMotorFrameData;
  fieldMode: ThreePhaseMotorFieldComponent;
  showFieldIntensity?: boolean;
  fieldIntensityRange?: Readonly<{ low: number; high: number }>;
  showStator?: boolean;
  showRotor?: boolean;
  playing?: boolean;
}

interface DynamicSceneParts {
  stator: THREE.Group;
  fieldOverlay: THREE.Group;
  rotor: THREE.Group;
  rotorMaterials: THREE.MeshStandardMaterial[];
  phaseMaterials: Record<'A' | 'B' | 'C', THREE.MeshStandardMaterial[]>;
  targetArrow: THREE.ArrowHelper;
  rotorArrow: THREE.ArrowHelper;
}

const BACKGROUND = 0x080d16;
const STEEL = 0x7c8aa0;
const YOKE_STEEL = 0x64748b;
const NORTH = 0xef4444;
const SOUTH = 0x2563eb;
const RESULTANT = 0x67e8f9;
const FAULT_AMBER = 0xf59e0b;
const PHASE_COLORS = {
  A: 0xf0a030,
  B: 0x34d399,
  C: 0xa78bfa,
} as const;
const POLE_PHASES: Array<keyof typeof PHASE_COLORS> = ['A', 'C', 'B', 'A', 'C', 'B'];
const DEFAULT_COIL_RADII_MM = [16.2, 19.2, 22.2, 25.2];
const MAX_VISUAL_CURRENT_A = 16;
const FIELD_INTENSITY_COLORS = HEAT_COLORS;

function finiteOr(value: number | null | undefined, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function disposeSceneObject(object: THREE.Object3D) {
  if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments)) return;
  object.geometry?.dispose();
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  materials.forEach((material) => material.dispose());
}

function clearGroup(group: THREE.Group) {
  group.traverse(disposeSceneObject);
  group.clear();
}

function fieldIntensityColor(value: number, low: number, high: number) {
  if (high >= FLUX_SCALE_MAX_T - 1e-6 && value > high) {
    return new THREE.Color(FLUX_OVER_RANGE_COLOR);
  }
  const normalized = THREE.MathUtils.clamp((value - low) / Math.max(high - low, 1e-9), 0, 1);
  const palettePosition = normalized * (FIELD_INTENSITY_COLORS.length - 1);
  const lowerIndex = Math.floor(palettePosition);
  const upperIndex = Math.min(FIELD_INTENSITY_COLORS.length - 1, Math.ceil(palettePosition));
  return new THREE.Color(FIELD_INTENSITY_COLORS[lowerIndex]).lerp(
    new THREE.Color(FIELD_INTENSITY_COLORS[upperIndex]),
    palettePosition - lowerIndex,
  );
}

function resolvedFieldIntensityRange(
  frameData: ThreePhaseMotorFrameData,
  requestedRange?: Readonly<{ low: number; high: number }>,
) {
  if (
    requestedRange
    && Number.isFinite(requestedRange.low)
    && Number.isFinite(requestedRange.high)
    && requestedRange.high > requestedRange.low
  ) {
    return requestedRange;
  }
  if (!frameData.element_b_mag_t?.length) return null;
  return { low: 0, high: FLUX_SCALE_MAX_T };
}

function populateFieldOverlay(
  group: THREE.Group,
  frameData: ThreePhaseMotorFrameData,
  stackDepth: number,
  showStator: boolean,
  showRotor: boolean,
  requestedRange?: Readonly<{ low: number; high: number }>,
) {
  clearGroup(group);
  const values = frameData.element_b_mag_t;
  const range = resolvedFieldIntensityRange(frameData, requestedRange);
  if (!values || values.length !== frameData.triangles.length || !range) return;

  const positions: number[] = [];
  const colors: number[] = [];
  frameData.triangles.forEach((triangle, triangleIndex) => {
    const region = frameData.regions[triangleIndex];
    const isStator = showStator && (region === 'three_phase_stator_pole' || region === 'three_phase_stator_yoke');
    const isRotor = showRotor && region === 'three_phase_rotor_magnet';
    const fieldValue = values[triangleIndex];
    if ((!isStator && !isRotor) || !Number.isFinite(fieldValue)) return;

    const nodes = triangle.map((nodeIndex) => frameData.nodes_mm[nodeIndex]);
    if (nodes.some((node) => !node)) return;
    const color = fieldIntensityColor(fieldValue, range.low, range.high);
    const surfaceZ = (isRotor ? stackDepth + 2.0 : stackDepth) / 2 + 0.38;
    const addFace = (nodeOrder: readonly number[], z: number) => {
      nodeOrder.forEach((nodeOffset) => {
        const [x, y] = nodes[nodeOffset];
        positions.push(x, y, z);
        colors.push(color.r, color.g, color.b);
      });
    };
    addFace([0, 1, 2], surfaceZ);
    addFace([2, 1, 0], -surfaceZ);
  });
  if (!positions.length) return;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const overlay = new THREE.Mesh(geometry, material);
  overlay.name = 'Solved FEA |B| overlay';
  overlay.renderOrder = 6;
  group.add(overlay);
}

function makeMaterial(color: number, metalness = 0.5, roughness = 0.32) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.06,
    metalness,
    roughness,
    transparent: true,
  });
}

function addEdges(group: THREE.Group, mesh: THREE.Mesh, color = 0x94a3b8) {
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry, 25),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.42 }),
  );
  edges.position.copy(mesh.position);
  edges.rotation.copy(mesh.rotation);
  group.add(edges);
}

function makeAnnulus(
  outerRadius: number,
  innerRadius: number,
  depth: number,
  material: THREE.Material,
) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.32,
    bevelThickness: 0.28,
    curveSegments: 96,
  });
  geometry.translate(0, 0, -depth / 2);
  return new THREE.Mesh(geometry, material);
}

function makeAnnularSector(
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
  depth: number,
  material: THREE.Material,
) {
  const shape = new THREE.Shape();
  shape.moveTo(outerRadius * Math.cos(startAngle), outerRadius * Math.sin(startAngle));
  shape.absarc(0, 0, outerRadius, startAngle, endAngle, false);
  shape.lineTo(innerRadius * Math.cos(endAngle), innerRadius * Math.sin(endAngle));
  shape.absarc(0, 0, innerRadius, endAngle, startAngle, true);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.25,
    bevelThickness: 0.25,
    curveSegments: 56,
  });
  geometry.translate(0, 0, -depth / 2);
  return new THREE.Mesh(geometry, material);
}

function makeWindingTurn(
  angleRad: number,
  radius: number,
  halfTangential: number,
  halfAxial: number,
  material: THREE.Material,
) {
  const radial = new THREE.Vector3(Math.cos(angleRad), Math.sin(angleRad), 0);
  const tangent = new THREE.Vector3(-Math.sin(angleRad), Math.cos(angleRad), 0);
  const center = radial.multiplyScalar(radius);
  const cornerRadius = Math.min(halfTangential, halfAxial) * 0.3;
  const points: THREE.Vector3[] = [];
  const addCorner = (tangentCenter: number, axialCenter: number, startAngle: number) => {
    for (let step = 0; step <= 5; step += 1) {
      const cornerAngle = startAngle + step / 5 * Math.PI / 2;
      points.push(
        center.clone()
          .addScaledVector(tangent, tangentCenter + Math.cos(cornerAngle) * cornerRadius)
          .add(new THREE.Vector3(0, 0, axialCenter + Math.sin(cornerAngle) * cornerRadius)),
      );
    }
  };
  addCorner(halfTangential - cornerRadius, halfAxial - cornerRadius, 0);
  addCorner(-halfTangential + cornerRadius, halfAxial - cornerRadius, Math.PI / 2);
  addCorner(-halfTangential + cornerRadius, -halfAxial + cornerRadius, Math.PI);
  addCorner(halfTangential - cornerRadius, -halfAxial + cornerRadius, Math.PI * 1.5);
  return new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(points, true, 'centripetal'),
      72,
      0.56,
      10,
      true,
    ),
    material,
  );
}

export const ThreePhaseMotor3D: React.FC<ThreePhaseMotor3DProps> = ({
  frameData,
  fieldMode,
  showFieldIntensity = false,
  fieldIntensityRange,
  showStator = true,
  showRotor = true,
  playing = false,
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const dynamicRef = React.useRef<DynamicSceneParts | null>(null);

  const stackDepth = 14;
  const rotorRadius = Math.max(finiteOr(frameData.rotor_radius_mm, 11.0), 4);
  const coreInner = Math.max(finiteOr(frameData.core_inner_mm, 13.5), rotorRadius + 1.5);
  const yokeInnerRadius = Math.max(
    finiteOr(frameData.yoke_inner_mm, finiteOr(frameData.core_outer_mm, 29.0)),
    coreInner + 10,
  );
  const yokeOuterRadius = Math.max(
    finiteOr(frameData.yoke_outer_mm, yokeInnerRadius + 10.5),
    yokeInnerRadius + 5,
  );
  const coreHalfWidth = Math.max(finiteOr(frameData.core_half_width_mm, 3.9), 2.4);
  const toothLength = yokeInnerRadius - coreInner;
  const coilRadiiKey = (frameData.coil_radii_mm?.length
    ? frameData.coil_radii_mm
    : DEFAULT_COIL_RADII_MM
  ).join(',');

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const coilRadii = coilRadiiKey.split(',').map(Number).filter(Number.isFinite);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    scene.fog = new THREE.Fog(BACKGROUND, 145, 300);

    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 460);
    camera.position.set(84, 66, 118);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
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
    scene.environmentIntensity = 0.52;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 46;
    controls.maxDistance = 170;

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x111827, 1.35));
    const key = new THREE.DirectionalLight(0xffffff, 2.25);
    key.position.set(70, 82, 76);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x67e8f9, 1.05);
    rim.position.set(-58, 22, -65);
    scene.add(rim);
    const warm = new THREE.DirectionalLight(0xf59e0b, 0.7);
    warm.position.set(28, -42, 58);
    scene.add(warm);

    const grid = new THREE.GridHelper(140, 28, 0x1e3a5f, 0x132238);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -12;
    const gridMaterial = grid.material as THREE.Material;
    gridMaterial.transparent = true;
    gridMaterial.opacity = 0.24;
    scene.add(grid);

    const stator = new THREE.Group();
    const rotor = new THREE.Group();
    const fieldOverlay = new THREE.Group();
    fieldOverlay.visible = false;
    scene.add(stator, rotor, fieldOverlay);

    // 1:1 physical proportions with the 2D FEA mesh:
    // circular M350-50A steel back-iron ring fused with 6 shorter wound teeth.
    const yokeMaterial = makeMaterial(YOKE_STEEL, 0.7, 0.32);
    yokeMaterial.emissive.setHex(0x0f172a);
    const yoke = makeAnnulus(yokeOuterRadius, yokeInnerRadius, stackDepth, yokeMaterial);
    yoke.castShadow = true;
    yoke.receiveShadow = true;
    stator.add(yoke);
    addEdges(stator, yoke, 0x94a3b8);

    const phaseMaterials: DynamicSceneParts['phaseMaterials'] = { A: [], B: [], C: [] };
    const toothGeoLength = toothLength + 0.8;
    const toothCenterR = coreInner + toothGeoLength / 2;
    const toothGeometry = new THREE.BoxGeometry(toothGeoLength, coreHalfWidth * 2, stackDepth);
    for (let poleIndex = 0; poleIndex < 6; poleIndex += 1) {
      const angleRad = poleIndex / 6 * Math.PI * 2;
      const phase = POLE_PHASES[poleIndex];
      const toothMaterial = makeMaterial(STEEL, 0.72, 0.3);
      toothMaterial.emissive.setHex(0x111827);
      const core = new THREE.Mesh(toothGeometry.clone(), toothMaterial);
      core.position.set(toothCenterR * Math.cos(angleRad), toothCenterR * Math.sin(angleRad), 0);
      core.rotation.z = angleRad;
      core.castShadow = true;
      core.receiveShadow = true;
      stator.add(core);
      addEdges(stator, core, 0x94a3b8);

      const windingMaterial = makeMaterial(PHASE_COLORS[phase], 0.72, 0.24);
      phaseMaterials[phase].push(windingMaterial);
      coilRadii.forEach((radiusMm) => {
        const turn = makeWindingTurn(
          angleRad,
          radiusMm,
          coreHalfWidth + 1.4,
          stackDepth / 2 + 1.45,
          windingMaterial,
        );
        turn.castShadow = true;
        stator.add(turn);
      });
    }
    toothGeometry.dispose();

    // Solid circular diametral N42 PM rotor matching 2D FEA (outer radius = 11.0 mm)
    const rotorMaterials: THREE.MeshStandardMaterial[] = [];
    const shaftMaterial = makeMaterial(0xb9c4d4, 0.88, 0.18);
    rotorMaterials.push(shaftMaterial);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.6, stackDepth + 13, 48),
      shaftMaterial,
    );
    shaft.rotation.x = Math.PI / 2;
    shaft.castShadow = true;
    rotor.add(shaft);

    const poleSpan = THREE.MathUtils.degToRad(176);
    const northMaterial = makeMaterial(NORTH, 0.4, 0.3);
    const southMaterial = makeMaterial(SOUTH, 0.4, 0.3);
    rotorMaterials.push(northMaterial, southMaterial);
    const north = makeAnnularSector(2.65, rotorRadius, -poleSpan / 2, poleSpan / 2, stackDepth + 2.0, northMaterial);
    const south = makeAnnularSector(2.65, rotorRadius, Math.PI - poleSpan / 2, Math.PI + poleSpan / 2, stackDepth + 2.0, southMaterial);
    north.castShadow = true;
    south.castShadow = true;
    rotor.add(north, south);

    const targetArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, stackDepth / 2 + 5.2),
      20,
      RESULTANT,
      2.8,
      1.7,
    );
    const rotorArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, stackDepth / 2 + 3.4),
      14,
      0xf59e0b,
      2.3,
      1.4,
    );
    scene.add(targetArrow, rotorArrow);

    dynamicRef.current = {
      stator,
      fieldOverlay,
      rotor,
      rotorMaterials,
      phaseMaterials,
      targetArrow,
      rotorArrow,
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

    let animationFrame = 0;
    const render = () => {
      controls.update();
      renderer.render(scene, camera);
      animationFrame = window.requestAnimationFrame(render);
    };
    render();

    return () => {
      dynamicRef.current = null;
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse(disposeSceneObject);
      environmentTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [
    coilRadiiKey,
    coreHalfWidth,
    coreInner,
    rotorRadius,
    stackDepth,
    toothLength,
    yokeInnerRadius,
    yokeOuterRadius,
  ]);

  React.useEffect(() => {
    const dynamic = dynamicRef.current;
    if (!dynamic) return;

    dynamic.stator.visible = showStator;
    const phaseCurrents = {
      A: frameData.phase_a_current_a,
      B: frameData.phase_b_current_a,
      C: frameData.phase_c_current_a,
    };
    (Object.keys(dynamic.phaseMaterials) as Array<keyof typeof dynamic.phaseMaterials>).forEach((phase) => {
      const phaseMode = `phase_${phase.toLowerCase()}` as ThreePhaseMotorFieldComponent;
      const sourceVisible = fieldMode !== 'rotor'
        && (fieldMode === 'combined'
          || fieldMode === 'stator'
          || fieldMode === 'open_c'
          || fieldMode === phaseMode);
      const isFaultedOpen = fieldMode === 'open_c' && phase === 'C';
      const strength = isFaultedOpen ? 0 : Math.min(1, Math.abs(phaseCurrents[phase]) / MAX_VISUAL_CURRENT_A);
      dynamic.phaseMaterials[phase].forEach((phaseMaterial) => {
        phaseMaterial.opacity = isFaultedOpen ? 0.16 : sourceVisible ? 0.45 + 0.55 * Math.min(1, strength * 1.4) : 0.14;
        phaseMaterial.emissiveIntensity = sourceVisible && !isFaultedOpen ? 0.04 + 0.42 * strength : 0.01;
      });
    });

    const rotorActive = fieldMode === 'combined' || fieldMode === 'rotor' || fieldMode === 'open_c';
    dynamic.rotor.visible = showRotor;
    dynamic.rotor.rotation.z = frameData.rotor_angle_deg * Math.PI / 180;
    dynamic.rotorMaterials.forEach((rotorMaterial) => {
      rotorMaterial.opacity = rotorActive ? 1 : 0.28;
      rotorMaterial.emissiveIntensity = rotorActive ? 0.09 : 0.02;
    });

    const statorVecX = (fieldMode === 'rotor' ? 0 : phaseCurrents.A)
      + (fieldMode === 'rotor' || fieldMode === 'phase_a' || fieldMode === 'phase_c' ? 0 : phaseCurrents.B * Math.cos(2 * Math.PI / 3))
      + (fieldMode === 'rotor' || fieldMode === 'phase_a' || fieldMode === 'phase_b' || fieldMode === 'open_c' ? 0 : phaseCurrents.C * Math.cos(4 * Math.PI / 3));
    const statorVecY = (fieldMode === 'rotor' || fieldMode === 'phase_a' || fieldMode === 'phase_c' ? 0 : phaseCurrents.B * Math.sin(2 * Math.PI / 3))
      + (fieldMode === 'rotor' || fieldMode === 'phase_a' || fieldMode === 'phase_b' || fieldMode === 'open_c' ? 0 : phaseCurrents.C * Math.sin(4 * Math.PI / 3));
    const statorMag = Math.hypot(statorVecX, statorVecY);

    const targetVisible = fieldMode !== 'rotor' && statorMag > 0.1;
    const targetAngleRad = frameData.field_target_angle_deg * Math.PI / 180;
    dynamic.targetArrow.visible = targetVisible;
    if (targetVisible) {
      dynamic.targetArrow.setColor(fieldMode === 'open_c' ? FAULT_AMBER : RESULTANT);
      dynamic.targetArrow.setDirection(new THREE.Vector3(Math.cos(targetAngleRad), Math.sin(targetAngleRad), 0));
      const lengthScale = Math.min(1.45, Math.max(0.35, statorMag / 12));
      dynamic.targetArrow.setLength(18 * lengthScale * (playing ? 1.05 : 1), 2.7, 1.65);
    }

    const rotorRad = frameData.rotor_angle_deg * Math.PI / 180;
    dynamic.rotorArrow.visible = showRotor && rotorActive;
    dynamic.rotorArrow.setDirection(new THREE.Vector3(Math.cos(rotorRad), Math.sin(rotorRad), 0));

    dynamic.fieldOverlay.visible = showFieldIntensity;
    if (showFieldIntensity) {
      populateFieldOverlay(dynamic.fieldOverlay, frameData, stackDepth, showStator, showRotor, fieldIntensityRange);
    } else {
      clearGroup(dynamic.fieldOverlay);
    }
  }, [
    fieldIntensityRange,
    fieldMode,
    frameData,
    playing,
    showFieldIntensity,
    showRotor,
    showStator,
    stackDepth,
  ]);

  const visibleFieldRange = showFieldIntensity
    ? resolvedFieldIntensityRange(frameData, fieldIntensityRange)
    : null;

  return (
    <div className="three-phase-three">
      <div className="three-phase-three-legend" aria-hidden="true">
        <span className="is-a">Phase A · {frameData.phase_a_current_a.toFixed(1)} A</span>
        <span className="is-b">Phase B · {frameData.phase_b_current_a.toFixed(1)} A</span>
        <span className="is-c">Phase C · {frameData.phase_c_open ? 'OPEN' : `${frameData.phase_c_current_a.toFixed(1)} A`}</span>
        {showRotor ? <span className="is-rotor">PM rotor · {frameData.rotor_angle_deg.toFixed(0)}°</span> : null}
      </div>
      {visibleFieldRange ? (
        <div className="three-phase-three-field-scale" aria-label={`Flux density color scale from ${visibleFieldRange.low.toFixed(2)} to ${visibleFieldRange.high.toFixed(2)} tesla`}>
          <span>|B| FEA</span>
          <i />
          <b>{visibleFieldRange.low.toFixed(2)}</b>
          <b>{visibleFieldRange.high.toFixed(2)} T</b>
        </div>
      ) : null}
      <div className="three-phase-three-axis" aria-hidden="true">
        <span><b>Y</b> ↑</span>
        <span><b>X</b> →</span>
        <span><b>Z</b> stack ↗</span>
      </div>
      <div
        ref={containerRef}
        className="three-phase-three-canvas"
        role="img"
        aria-label={`Interactive three-dimensional view of the Lesson 7 six-tooth three-phase circular-back-iron motor with the permanent-magnet rotor at ${frameData.rotor_angle_deg.toFixed(0)} degrees${showFieldIntensity ? ' and solved flux-density colors overlaid on the stator and rotor' : ''}.`}
      />
    </div>
  );
};
