import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BACK_EMF_PHASE_COLORS } from './phaseColors';
import type { RotatingFieldMotorFieldComponent } from './lessonSolveTypes';

interface TwoPhaseMotor3DProps {
  electricalAngleDeg: number;
  rotorAngleDeg: number;
  phaseACurrentA: number;
  phaseBCurrentA: number;
  fieldMode: RotatingFieldMotorFieldComponent;
  showStator: boolean;
  showRotor: boolean;
  /** Hides the vertical Phase B poles & coils to recap Lesson 5's 1-phase 2-pole setup. */
  showPhaseB?: boolean;
  /** Hides the circular back-iron ring in the Lesson 5 recap view. */
  showBackIron?: boolean;
  playing?: boolean;
}

interface DynamicParts {
  stator: THREE.Group;
  backIronGroup: THREE.Group;
  phaseBGroup: THREE.Group;
  rotor: THREE.Group;
  phaseAMaterials: THREE.MeshStandardMaterial[];
  phaseBMaterials: THREE.MeshStandardMaterial[];
  rotorMaterials: THREE.MeshStandardMaterial[];
  targetArrow: THREE.ArrowHelper;
  phaseAArrow: THREE.ArrowHelper;
  phaseBArrow: THREE.ArrowHelper;
}

const BACKGROUND = 0x080d16;
const STEEL = 0x6b778a;
const YOKE_STEEL = 0x566275;
const NORTH = 0xef4444;
const SOUTH = 0x2563eb;
const PHASE_A = Number.parseInt(BACK_EMF_PHASE_COLORS.A.slice(1), 16);
const PHASE_B = Number.parseInt(BACK_EMF_PHASE_COLORS.B.slice(1), 16);
const RESULTANT = 0x67e8f9;
const REFERENCE_CURRENT_A = 8;
const MAX_VISUAL_CURRENT_A = 16;

function material(color: number, metalness = 0.48, roughness = 0.32) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.07,
    metalness,
    roughness,
    transparent: true,
  });
}

function disposeSceneObject(object: THREE.Object3D) {
  if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments)) return;
  object.geometry?.dispose();
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  materials.forEach((item) => item.dispose());
}

function makeAnnulus(outerRadius: number, innerRadius: number, depth: number, surface: THREE.Material) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.3,
    bevelThickness: 0.25,
    curveSegments: 96,
  });
  geometry.translate(0, 0, -depth / 2);
  return new THREE.Mesh(geometry, surface);
}

function makeAnnularSector(
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
  depth: number,
  surface: THREE.Material,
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
    bevelSize: 0.2,
    bevelThickness: 0.18,
    curveSegments: 64,
  });
  geometry.translate(0, 0, -depth / 2);
  return new THREE.Mesh(geometry, surface);
}

function makeWindingTurn(
  angleRad: number,
  radius: number,
  halfTangential: number,
  halfAxial: number,
  surface: THREE.Material,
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
      9,
      true,
    ),
    surface,
  );
}

function addEdges(group: THREE.Group, mesh: THREE.Mesh, color = 0x94a3b8) {
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry, 24),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.42 }),
  );
  edges.position.copy(mesh.position);
  edges.rotation.copy(mesh.rotation);
  group.add(edges);
}

export const TwoPhaseMotor3D: React.FC<TwoPhaseMotor3DProps> = ({
  electricalAngleDeg,
  rotorAngleDeg,
  phaseACurrentA,
  phaseBCurrentA,
  fieldMode,
  showStator,
  showRotor,
  showPhaseB = true,
  showBackIron = true,
  playing = false,
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const dynamicRef = React.useRef<DynamicParts | null>(null);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    scene.fog = new THREE.Fog(BACKGROUND, 135, 280);

    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 460);
    camera.position.set(82, 68, 108);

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
    controls.maxDistance = 165;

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
    gridMaterial.opacity = 0.26;
    scene.add(grid);

    const stator = new THREE.Group();
    const backIronGroup = new THREE.Group();
    const phaseBGroup = new THREE.Group();
    const rotor = new THREE.Group();
    stator.add(backIronGroup, phaseBGroup);
    scene.add(stator, rotor);

    // 1:1 physical proportions with the 2D FEA mesh:
    // rotor R = 11 mm, stator bore = 13.5 mm, back-iron ring = 31..41 mm, stack depth = 14 mm.
    const stackDepth = 14;
    const yokeMaterial = material(YOKE_STEEL, 0.7, 0.32);
    yokeMaterial.emissive.setHex(0x0f172a);
    const yoke = makeAnnulus(41, 31, stackDepth, yokeMaterial);
    yoke.castShadow = true;
    yoke.receiveShadow = true;
    backIronGroup.add(yoke);
    addEdges(backIronGroup, yoke, 0x94a3b8);

    const phaseAMaterials: THREE.MeshStandardMaterial[] = [];
    const phaseBMaterials: THREE.MeshStandardMaterial[] = [];
    const toothLength = 18.2; // 13.5 mm bore into 31.7 mm inside yoke
    const toothWidth = 10.0;
    const toothGeometry = new THREE.BoxGeometry(toothLength, toothWidth, stackDepth);
    [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((angle, index) => {
      const phase = index % 2 === 0 ? 'A' : 'B';
      const parentGroup = phase === 'A' ? stator : phaseBGroup;
      const phaseColor = phase === 'A' ? PHASE_A : PHASE_B;
      const toothMaterial = material(STEEL, 0.72, 0.3);
      toothMaterial.emissive.setHex(0x111827);
      const windingMaterial = material(phaseColor, 0.72, 0.24);
      if (phase === 'A') phaseAMaterials.push(windingMaterial);
      else phaseBMaterials.push(windingMaterial);

      const tooth = new THREE.Mesh(toothGeometry.clone(), toothMaterial);
      tooth.position.set(22.6 * Math.cos(angle), 22.6 * Math.sin(angle), 0);
      tooth.rotation.z = angle;
      tooth.castShadow = true;
      tooth.receiveShadow = true;
      parentGroup.add(tooth);
      addEdges(parentGroup, tooth, 0x94a3b8);

      // 5 distributed turns spanning each pole tooth from 16.2 to 28.2 mm (matching 2D FEA 1:1)
      for (let turn = 0; turn < 5; turn += 1) {
        const winding = makeWindingTurn(
          angle,
          16.2 + turn * 3.0,
          toothWidth / 2 + 1.65,
          stackDepth / 2 + 1.55,
          windingMaterial,
        );
        winding.castShadow = true;
        parentGroup.add(winding);
      }
    });
    toothGeometry.dispose();

    // Larger bold N/S PM rotor matching 2D FEA (outer radius = 11.0 mm)
    const rotorMaterials: THREE.MeshStandardMaterial[] = [];
    const shaftMaterial = material(0xb9c4d4, 0.88, 0.18);
    rotorMaterials.push(shaftMaterial);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.6, stackDepth + 13, 48),
      shaftMaterial,
    );
    shaft.rotation.x = Math.PI / 2;
    shaft.castShadow = true;
    rotor.add(shaft);

    const poleSpan = THREE.MathUtils.degToRad(176);
    const northMaterial = material(NORTH, 0.4, 0.3);
    const southMaterial = material(SOUTH, 0.4, 0.3);
    rotorMaterials.push(northMaterial, southMaterial);
    const north = makeAnnularSector(2.65, 11.0, -poleSpan / 2, poleSpan / 2, stackDepth + 2.0, northMaterial);
    const south = makeAnnularSector(2.65, 11.0, Math.PI - poleSpan / 2, Math.PI + poleSpan / 2, stackDepth + 2.0, southMaterial);
    north.castShadow = true;
    south.castShadow = true;
    rotor.add(north, south);

    const phaseAArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, PHASE_A, 2.2, 1.35);
    const phaseBArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1, PHASE_B, 2.2, 1.35);
    const targetArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 22, RESULTANT, 2.9, 1.8);
    [phaseAArrow, phaseBArrow, targetArrow].forEach((arrow) => {
      arrow.position.z = stackDepth / 2 + 5.5;
      scene.add(arrow);
    });

    dynamicRef.current = {
      stator,
      backIronGroup,
      phaseBGroup,
      rotor,
      phaseAMaterials,
      phaseBMaterials,
      rotorMaterials,
      targetArrow,
      phaseAArrow,
      phaseBArrow,
    };

    const resize = () => {
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();

    let animationFrame = 0;
    const animate = () => {
      controls.update();
      renderer.render(scene, camera);
      animationFrame = window.requestAnimationFrame(animate);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      controls.dispose();
      dynamicRef.current = null;
      scene.traverse(disposeSceneObject);
      gridMaterial.dispose();
      environmentTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  React.useEffect(() => {
    const dynamic = dynamicRef.current;
    if (!dynamic) return;
    const phaseAActive = fieldMode !== 'rotor' && fieldMode !== 'phase_b';
    const phaseBActive = showPhaseB && fieldMode !== 'rotor' && fieldMode !== 'phase_a';
    const statorVisible = fieldMode !== 'rotor';
    const rotorFieldVisible = fieldMode === 'combined' || fieldMode === 'rotor';
    const phaseAStrength = phaseAActive ? Math.min(1, Math.abs(phaseACurrentA) / REFERENCE_CURRENT_A) : 0;
    const phaseBStrength = phaseBActive ? Math.min(1, Math.abs(phaseBCurrentA) / REFERENCE_CURRENT_A) : 0;
    const phaseAArrowScale = phaseAActive ? Math.min(1.45, Math.abs(phaseACurrentA) / REFERENCE_CURRENT_A) : 0;
    const phaseBArrowScale = phaseBActive ? Math.min(1.45, Math.abs(phaseBCurrentA) / REFERENCE_CURRENT_A) : 0;

    dynamic.stator.visible = showStator;
    dynamic.backIronGroup.visible = showBackIron;
    dynamic.phaseBGroup.visible = showPhaseB;
    dynamic.rotor.visible = showRotor;
    dynamic.phaseAMaterials.forEach((surface) => {
      surface.opacity = phaseAActive ? 0.34 + phaseAStrength * 0.66 : 0.18;
      surface.emissiveIntensity = phaseAActive
        ? 0.04 + Math.min(1, Math.abs(phaseACurrentA) / MAX_VISUAL_CURRENT_A) * 0.42
        : 0.01;
    });
    dynamic.phaseBMaterials.forEach((surface) => {
      surface.opacity = phaseBActive ? 0.34 + phaseBStrength * 0.66 : 0.18;
      surface.emissiveIntensity = phaseBActive
        ? 0.04 + Math.min(1, Math.abs(phaseBCurrentA) / MAX_VISUAL_CURRENT_A) * 0.42
        : 0.01;
    });
    dynamic.rotor.rotation.z = THREE.MathUtils.degToRad(rotorAngleDeg);
    dynamic.rotorMaterials.forEach((surface) => {
      surface.opacity = rotorFieldVisible ? 1 : 0.28;
      surface.emissiveIntensity = rotorFieldVisible ? 0.08 : 0.01;
    });

    const phaseALength = 14 * phaseAArrowScale;
    const phaseBLength = 14 * phaseBArrowScale;
    dynamic.phaseAArrow.visible = statorVisible && phaseAStrength > 0.02;
    dynamic.phaseAArrow.setDirection(new THREE.Vector3(Math.sign(phaseACurrentA) || 1, 0, 0));
    dynamic.phaseAArrow.setLength(Math.max(phaseALength, 0.01), 2.1, 1.25);
    dynamic.phaseBArrow.visible = statorVisible && phaseBStrength > 0.02;
    dynamic.phaseBArrow.setDirection(new THREE.Vector3(0, Math.sign(phaseBCurrentA) || 1, 0));
    dynamic.phaseBArrow.setLength(Math.max(phaseBLength, 0.01), 2.1, 1.25);

    const resultantVisible = statorVisible && (phaseAStrength > 0.02 || phaseBStrength > 0.02);
    dynamic.targetArrow.visible = resultantVisible;
    if (resultantVisible) {
      const rx = phaseAActive ? phaseACurrentA : 0;
      const ry = phaseBActive ? phaseBCurrentA : 0;
      const mag = Math.hypot(rx, ry);
      const dir = mag > 0.02
        ? new THREE.Vector3(rx / mag, ry / mag, 0)
        : new THREE.Vector3(Math.cos(THREE.MathUtils.degToRad(electricalAngleDeg)), Math.sin(THREE.MathUtils.degToRad(electricalAngleDeg)), 0);
      dynamic.targetArrow.setDirection(dir);
      const scale = Math.min(1.45, mag / REFERENCE_CURRENT_A);
      dynamic.targetArrow.setLength(Math.max((playing ? 20 : 18.5) * scale, 3), 2.8, 1.7);
    }
  }, [
    electricalAngleDeg,
    fieldMode,
    phaseACurrentA,
    phaseBCurrentA,
    playing,
    rotorAngleDeg,
    showBackIron,
    showPhaseB,
    showRotor,
    showStator,
  ]);

  return (
    <div className="two-phase-motor-three">
      <div className="two-phase-motor-three-legend" aria-hidden="true">
        <span className="is-a">Phase A · {phaseACurrentA.toFixed(1)} A</span>
        {showPhaseB ? <span className="is-b">Phase B · {phaseBCurrentA.toFixed(1)} A</span> : null}
        {showRotor ? <span className="is-rotor">PM rotor · {rotorAngleDeg.toFixed(0)}°</span> : null}
        <em>{showPhaseB ? 'M350-50A back-iron · 2D FEA' : 'Lesson 5 recap · 1 phase flips left ↔ right'}</em>
      </div>
      <div className="two-phase-motor-three-axis" aria-hidden="true">
        <span><b>Y</b> ↑</span>
        <span><b>X</b> →</span>
        <span><b>Z</b> stack ↗</span>
      </div>
      <div
        ref={containerRef}
        className="two-phase-motor-three-canvas"
        role="img"
        aria-label={`Interactive three-dimensional view of the Lesson 6 ${showPhaseB ? 'four-pole two-phase back-iron motor' : 'one-phase two-pole recap'}. Phase A current is ${phaseACurrentA.toFixed(1)} amperes${showPhaseB ? `, Phase B current is ${phaseBCurrentA.toFixed(1)} amperes` : ''}.`}
      />
    </div>
  );
};
