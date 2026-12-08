import React from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildConcentratedCoil } from '../../public/coil3d';
import { addMotorStudioLighting } from '../../public/motor3DStyle';
import { renderTargetColor } from '../../public/motorPalette';
import { buildCadCallouts, updateCadCallouts, type CadCalloutNode, type CadCalloutSpec } from '../../public/cadCallouts3D';
import { GEARBOX_SLOWDOWN, GEARBOX_STAGES } from './gearboxStages';

export type GearboxCameraPreset = 'angle' | 'end' | 'side';
export type GearboxShellMode = 'cutaway' | 'covered';
export type GearboxPartId =
  | 'housing'
  | 'stator'
  | 'windings'
  | 'magnets'
  | 'rotor'
  | 'bearings'
  | 'ring'
  | 'gears'
  | 'carrier'
  | 'output';

interface LessonGearbox3DProps {
  /** The whole gearbox's ratio: 4, 5, 8, 10, 20 or 40. */
  ratio: number;
  /** The motor's speed in rpm; 0 holds everything still. */
  motorSpeedRpm: number;
  /** Heat in the motor as a share of the most the drawing shows, or null to leave the motor its own color. */
  heatShare: number | null;
  /** A camera position to move to; `cameraNonce` changing asks for it again. */
  camera: GearboxCameraPreset;
  cameraNonce: number;
  label: string;
  /** The motor's length in millimeters, where a lesson changes it. */
  motorLengthMm?: number;
  /** Optional dock element where shell, explode, peel, part-isolation, and RPM controls render via portal. */
  dockSlot?: HTMLElement | null;
}

interface StageTeeth { sun: number; planet: number; ring: number }

/**
 * Tooth counts of one planetary stage for each ratio it can make. The ring is
 * held, the sun is driven and the planets' carrier is the output, so the ratio
 * is 1 + ring ÷ sun. Every count here lets three planets sit evenly spaced.
 */
const STAGES: Record<number, StageTeeth> = {
  4: { sun: 15, planet: 15, ring: 45 },
  5: { sun: 12, planet: 18, ring: 48 },
  8: { sun: 9, planet: 27, ring: 63 },
  10: { sun: 9, planet: 36, ring: 81 },
};

const GEARBOX_PARTS: ReadonlyArray<{ id: GearboxPartId; label: string; category: 'motor' | 'gearbox' }> = [
  { id: 'housing', label: 'Housing', category: 'motor' },
  { id: 'stator', label: 'Stator', category: 'motor' },
  { id: 'windings', label: 'Windings', category: 'motor' },
  { id: 'magnets', label: 'Magnets', category: 'motor' },
  { id: 'rotor', label: 'Rotor & shaft', category: 'motor' },
  { id: 'bearings', label: 'Bearings', category: 'gearbox' },
  { id: 'ring', label: 'Ring gear', category: 'gearbox' },
  { id: 'gears', label: 'Sun & planets', category: 'gearbox' },
  { id: 'carrier', label: 'Carrier', category: 'gearbox' },
  { id: 'output', label: 'Output arm', category: 'gearbox' },
];

/** Outside-in peel order: sliding left removes outermost layers first down to the bare spinning rotor. */
const PEEL_ORDER: readonly GearboxPartId[] = [
  'housing',
  'output',
  'bearings',
  'ring',
  'carrier',
  'gears',
  'stator',
  'windings',
  'magnets',
  'rotor',
];

const MOTOR_ONLY_VISIBLE: ReadonlySet<GearboxPartId> = new Set([
  'housing', 'stator', 'windings', 'magnets', 'rotor', 'bearings',
]);
const GEARBOX_ONLY_VISIBLE: ReadonlySet<GearboxPartId> = new Set([
  'bearings', 'ring', 'gears', 'carrier', 'output',
]);

// Realistic QDD pancake robotic actuator dimensions (in mm, matching the 120 mm OD example motor).
const MOTOR_OD_RADIUS = 60;
const HOUSING_OUTER_RADIUS = 64;
const MOTOR_LENGTH = 40;
const MOTOR_TO_GEAR_GAP = 14; // Front copper end-turns + sealed bearing bulkhead
const RING_PITCH_RADIUS = 46;
const RING_OUTER_RADIUS = 60;
const STAGE_THICKNESS = 15;
const STAGE_GAP = 8;
const PLANETS = 3;

// Motor stator/rotor geometry (12 slots / 14 poles — matches Lessons 19–22 actuator motor)
const STATOR_SLOTS = 12;
const ROTOR_POLES = 14;
const STATOR_YOKE_ID = 49;
const STATOR_BORE_R = 36;
const STATOR_SHOULDER_R = 37.8;
const MAGNET_OUTER_R = 35.0;
const MAGNET_INNER_R = 31.6;
const ROTOR_INNER_R = 17.5;
const SHAFT_R = 7.5;

// Aligned upper-right cutaway inspection window across motor housing, planetary rings & cross-roller bearing
const WINDOW_CENTER_RAD = (32 * Math.PI) / 180;
const WINDOW_HALF_RAD = (66 * Math.PI) / 180;

// Initial robotic limb angle (-152°, realistic bent knee/elbow posture pointing lower-left) keeps the cutaway wide open.
const INITIAL_LINK_OFFSET_RAD = (-152 * Math.PI) / 180;

const RPM_MAX = 2400;

const BASE_COPPER_HEX = new THREE.Color(renderTargetColor('#c77b30')).lerp(new THREE.Color(0xa85a22), 0.34);
const BASE_HOUSING_HEX = new THREE.Color(0x2f3744);
const HOT_COLOR = new THREE.Color(0xef4444);

const CAMERA_POSITIONS: Record<GearboxCameraPreset, [number, number, number]> = {
  // Dramatic 3/4 cutaway hero angle: motor windings & magnets + meshing planetary gears + robot joint arm all in frame
  angle: [315, 132, 185],
  // Front output-axis view looking through the output flange straight onto the sun, planets & ring gear
  end: [0.01, 0.01, 400],
  // Side axial stack profile (Encoder → Motor → Bearing → Planetary Stage(s) → Cross-Roller Bearing → Robot Link)
  side: [445, 16, 0.01],
};

function polar(radius: number, angleRad: number): THREE.Vector2 {
  return new THREE.Vector2(radius * Math.cos(angleRad), radius * Math.sin(angleRad));
}

function makeLaminationTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#9aa6b8';
    ctx.fillRect(0, 0, 16, 96);
    ctx.fillStyle = 'rgba(20, 26, 38, 0.38)';
    for (let y = 0; y < 96; y += 3) {
      ctx.fillRect(0, y, 16, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Trapezoidal involute-style gear tooth profile points. */
function toothPoints(teeth: number, tipRadius: number, rootRadius: number, offsetRad: number): THREE.Vector2[] {
  const pitch = (2 * Math.PI) / teeth;
  const points: THREE.Vector2[] = [];
  for (let tooth = 0; tooth < teeth; tooth += 1) {
    const center = offsetRad + tooth * pitch;
    [[-0.31, rootRadius], [-0.14, tipRadius], [0.14, tipRadius], [0.31, rootRadius]].forEach(([share, radius]) => {
      points.push(new THREE.Vector2(radius * Math.cos(center + share * pitch), radius * Math.sin(center + share * pitch)));
    });
  }
  return points;
}

function extrudeMachined(shape: THREE.Shape, depth: number, bevel = 0.28): THREE.ExtrudeGeometry {
  if (bevel <= 0 || depth <= bevel * 3) {
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 48 });
  }
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: 48,
  });
  geom.translate(0, 0, bevel);
  return geom;
}

function addCrispEdges(mesh: THREE.Mesh, thresholdDeg = 28, opacity = 0.24) {
  const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdDeg);
  const lines = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({ color: 0x0d1118, transparent: true, opacity }),
  );
  mesh.add(lines);
}

function cylinderAlongZ(radius: number, length: number, zStart: number, material: THREE.Material, segments = 48): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segments), material);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.z = zStart + length / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function annularRing(outerR: number, innerR: number, depth: number, zStart: number, material: THREE.Material, bevel = 0.25): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  if (innerR > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const mesh = new THREE.Mesh(extrudeMachined(shape, depth, bevel), material);
  mesh.position.z = zStart;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Build either a cutaway arc ring (leaving the upper-right inspection window open) or a full 360° ring. */
function shellAnnularRing(
  outerR: number,
  innerR: number,
  depth: number,
  zStart: number,
  material: THREE.Material,
  covered: boolean,
  windowHalfRad = WINDOW_HALF_RAD,
  bevel = 0.25,
): THREE.Mesh {
  if (covered) return annularRing(outerR, innerR, depth, zStart, material, bevel);
  const start = WINDOW_CENTER_RAD + windowHalfRad;
  const end = WINDOW_CENTER_RAD - windowHalfRad + 2 * Math.PI;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, start, end, false);
  shape.absarc(0, 0, innerR, end, start, true);
  shape.closePath();
  const mesh = new THREE.Mesh(extrudeMachined(shape, depth, bevel), material);
  mesh.position.z = zStart;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Precision stainless M4/M5 socket-head cap screw along +Z. */
function socketBolt(headR: number, headH: number, zFace: number, mat: THREE.Material, socketMat: THREE.Material): THREE.Group {
  const bolt = new THREE.Group();
  const head = cylinderAlongZ(headR, headH, zFace, mat, 18);
  const socket = cylinderAlongZ(headR * 0.52, headH * 0.45, zFace + headH * 0.58, socketMat, 6);
  bolt.add(head, socket);
  return bolt;
}

/** Realistic 2RS sealed steel ball bearing. */
function buildBearing(
  innerR: number,
  outerR: number,
  width: number,
  zStart: number,
  raceMat: THREE.Material,
  sealMat: THREE.Material,
  lipMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const radialSpan = outerR - innerR;
  const raceWall = Math.max(2.0, radialSpan * 0.24);
  const outerRace = annularRing(outerR, outerR - raceWall, width, zStart, raceMat, 0.25);
  const innerRace = annularRing(innerR + raceWall, innerR, width, zStart, raceMat, 0.25);
  const seal = annularRing(outerR - raceWall + 0.2, innerR + raceWall - 0.2, width - 1.4, zStart + 0.7, sealMat, 0);
  const lip = annularRing(innerR + raceWall + 1.2, innerR + raceWall - 0.1, width - 0.9, zStart + 0.45, lipMat, 0);
  group.add(outerRace, innerRace, seal, lip);
  return group;
}

/** Cutaway or full 360° covered robotic cross-roller output bearing (clean machined races & seal, zero floating parts). */
function buildCrossRollerBearing(
  innerR: number,
  outerR: number,
  width: number,
  zStart: number,
  raceMat: THREE.Material,
  sealMat: THREE.Material,
  shoulderMat: THREE.Material,
  covered: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const outerRace = shellAnnularRing(outerR, outerR - 4.4, width, zStart, raceMat, covered, WINDOW_HALF_RAD, 0.25);
  const outerShoulder = shellAnnularRing(outerR - 4.2, outerR - 5.5, width - 1.1, zStart + 0.55, shoulderMat, covered, WINDOW_HALF_RAD, 0.14);
  const seal = shellAnnularRing(outerR - 5.3, innerR + 5.1, width - 1.9, zStart + 0.95, sealMat, covered, WINDOW_HALF_RAD, 0.08);
  const innerShoulder = shellAnnularRing(innerR + 5.3, innerR + 3.9, width - 1.1, zStart + 0.55, shoulderMat, covered, WINDOW_HALF_RAD, 0.14);
  const innerRace = shellAnnularRing(innerR + 4.0, innerR, width, zStart, raceMat, covered, WINDOW_HALF_RAD, 0.25);
  addCrispEdges(outerRace, 32, 0.22);
  addCrispEdges(innerRace, 32, 0.22);
  group.add(outerRace, outerShoulder, seal, innerShoulder, innerRace);
  return group;
}

/** CNC 3-spoke skeletonized output flange (cutaway) OR closed solid output faceplate (covered). */
function buildOutputFlange(
  outerR: number,
  innerRimR: number,
  hubR: number,
  boreR: number,
  depth: number,
  zStart: number,
  material: THREE.Material,
  covered: boolean,
): THREE.Mesh {
  if (covered) {
    const solid = annularRing(outerR, boreR, depth, zStart, material, 0.35);
    addCrispEdges(solid, 30, 0.22);
    return solid;
  }
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);

  const bore = new THREE.Path();
  bore.absarc(0, 0, boreR, 0, Math.PI * 2, true);
  shape.holes.push(bore);

  const spokeHalfRad = 0.24;
  for (let i = 0; i < 3; i += 1) {
    const a0 = (i * 2 * Math.PI) / 3 + spokeHalfRad;
    const a1 = ((i + 1) * 2 * Math.PI) / 3 - spokeHalfRad;
    const win = new THREE.Path();
    win.absarc(0, 0, innerRimR, a0, a1, false);
    win.absarc(0, 0, hubR, a1, a0, true);
    win.closePath();
    shape.holes.push(win);
  }

  const mesh = new THREE.Mesh(extrudeMachined(shape, depth, 0.35), material);
  mesh.position.z = zStart;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  addCrispEdges(mesh, 30, 0.22);
  return mesh;
}

/** Hardened external gear (sun or planet) with chamfered teeth & crisp machined edges. */
function gearMesh(
  teeth: number,
  module: number,
  bore: number,
  depth: number,
  material: THREE.Material,
  toothAtZero: boolean,
): THREE.Mesh {
  const pitchRadius = (module * teeth) / 2;
  const offset = toothAtZero ? 0 : Math.PI / teeth;
  const shape = new THREE.Shape(toothPoints(teeth, pitchRadius + module * 0.95, pitchRadius - 1.2 * module, offset));
  if (bore > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, bore, 0, 2 * Math.PI, true);
    shape.holes.push(hole);
  }
  const mesh = new THREE.Mesh(extrudeMachined(shape, depth, 0.24), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  addCrispEdges(mesh, 32, 0.2);
  return mesh;
}

/** Case-hardened steel internal ring gear — either cutaway or full 360° covered. */
function ringGearMesh(teeth: number, module: number, depth: number, material: THREE.Material, covered: boolean): THREE.Mesh {
  const pitchRadius = (module * teeth) / 2;
  const shape = new THREE.Shape();

  if (covered) {
    shape.absarc(0, 0, RING_OUTER_RADIUS, 0, Math.PI * 2, false);
    const innerPts = toothPoints(teeth, pitchRadius - module * 0.95, pitchRadius + 1.2 * module, Math.PI / teeth).reverse();
    const hole = new THREE.Path(innerPts);
    hole.closePath();
    shape.holes.push(hole);
  } else {
    const start = WINDOW_CENTER_RAD + WINDOW_HALF_RAD;
    const end = WINDOW_CENTER_RAD - WINDOW_HALF_RAD + 2 * Math.PI;
    const inner = toothPoints(teeth, pitchRadius - module * 0.95, pitchRadius + 1.2 * module, Math.PI / teeth)
      .map((point) => ({ point, angle: (Math.atan2(point.y, point.x) - start + 4 * Math.PI) % (2 * Math.PI) }))
      .filter((item) => item.angle <= end - start)
      .sort((a, b) => b.angle - a.angle)
      .map((item) => item.point);
    shape.absarc(0, 0, RING_OUTER_RADIUS, start, end, false);
    inner.forEach((point) => shape.lineTo(point.x, point.y));
    shape.closePath();
  }

  const mesh = new THREE.Mesh(extrudeMachined(shape, depth, 0.28), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  addCrispEdges(mesh, 32, 0.24);
  return mesh;
}

/** Sculpted CNC billet aluminum tri-lobe planet carrier spider plate. */
function buildCarrierPlate(orbit: number, depth: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  const hubR = 13;
  const lobeR = 7.5;
  const samples = 96;
  for (let i = 0; i <= samples; i += 1) {
    const theta = (i / samples) * Math.PI * 2;
    const lobe = Math.pow(Math.max(0, Math.cos(1.5 * theta)), 2);
    const r = hubR + (orbit + lobeR - hubR) * lobe;
    const x = r * Math.cos(theta);
    const y = r * Math.sin(theta);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const bore = new THREE.Path();
  bore.absarc(0, 0, 5.5, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  const mesh = new THREE.Mesh(extrudeMachined(shape, depth, 0.3), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  addCrispEdges(mesh, 30, 0.18);
  return mesh;
}

/** Realistic CNC-machined robotic joint link arm bolted onto the actuator output flange. */
function buildRobotJointLink(zFace: number, armMat: THREE.Material, silverMat: THREE.Material, bronzeMat: THREE.Material, boltMat: THREE.Material, socketMat: THREE.Material): THREE.Group {
  const link = new THREE.Group();
  const length = 74;
  const rootR = 19.5;
  const tipR = 12.5;
  const thickness = 8.5;

  const shape = new THREE.Shape();
  shape.absarc(0, 0, rootR, Math.PI * 0.52, Math.PI * 1.48, false);
  shape.absarc(length, 0, tipR, -Math.PI * 0.48, Math.PI * 0.48, false);
  shape.closePath();

  const tipHole = new THREE.Path();
  tipHole.absarc(length, 0, 5.4, 0, Math.PI * 2, true);
  shape.holes.push(tipHole);

  const pocket1 = new THREE.Path();
  pocket1.moveTo(24, -6.2);
  pocket1.lineTo(42, -5.0);
  pocket1.lineTo(42, 5.0);
  pocket1.lineTo(24, 6.2);
  pocket1.closePath();
  shape.holes.push(pocket1);

  const pocket2 = new THREE.Path();
  pocket2.moveTo(47, -4.6);
  pocket2.lineTo(59, -3.8);
  pocket2.lineTo(59, 3.8);
  pocket2.lineTo(47, 4.6);
  pocket2.closePath();
  shape.holes.push(pocket2);

  const body = new THREE.Mesh(extrudeMachined(shape, thickness, 0.55), armMat);
  body.position.z = zFace;
  body.castShadow = true;
  body.receiveShadow = true;
  addCrispEdges(body, 28, 0.24);
  link.add(body);

  const distalCollar = annularRing(tipR - 1.2, 5.4, thickness + 2.2, zFace - 1.1, silverMat, 0.3);
  distalCollar.position.x = length;
  const distalBushing = annularRing(7.4, 5.4, thickness + 2.8, zFace - 1.4, bronzeMat, 0.18);
  distalBushing.position.x = length;
  link.add(distalCollar, distalBushing);

  const hubCap = annularRing(15.5, 7.2, 2.0, zFace + thickness, silverMat, 0.28);
  link.add(hubCap);
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const b = socketBolt(2.3, 2.0, zFace + thickness + 1.2, boltMat, socketMat);
    b.position.set(11.6 * Math.cos(a), 11.6 * Math.sin(a), 0);
    link.add(b);
  }

  link.rotation.z = INITIAL_LINK_OFFSET_RAD;
  return link;
}

/** Proximal robotic frame mounting bracket bolted to the rear motor bulkhead. */
function buildProximalChassisMount(
  zStart: number,
  mountMat: THREE.Material,
  silverMat: THREE.Material,
  boltMat: THREE.Material,
  socketMat: THREE.Material,
): THREE.Group {
  const mount = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-28, -56);
  shape.lineTo(28, -56);
  shape.lineTo(22, -84);
  shape.absarc(14, -84, 8, 0, -Math.PI / 2, true);
  shape.lineTo(-14, -92);
  shape.absarc(-14, -84, 8, -Math.PI / 2, -Math.PI, true);
  shape.closePath();

  [-13, 13].forEach((bx) => {
    const hole = new THREE.Path();
    hole.absarc(bx, -81, 4.4, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  });

  const lug = new THREE.Mesh(extrudeMachined(shape, 10, 0.5), mountMat);
  lug.position.z = zStart;
  lug.castShadow = true;
  lug.receiveShadow = true;
  addCrispEdges(lug, 28, 0.24);
  mount.add(lug);

  [-13, 13].forEach((bx) => {
    const washer = annularRing(7.4, 4.4, 11.2, zStart - 0.6, silverMat, 0.2);
    washer.position.x = bx;
    washer.position.y = -81;
    const bolt = socketBolt(3.4, 2.4, zStart + 10.2, boltMat, socketMat);
    bolt.position.set(bx, -81, 0);
    mount.add(washer, bolt);
  });

  return mount;
}

interface RadialExplodable {
  object: THREE.Object3D;
  baseX: number;
  baseY: number;
  dirX: number;
  dirY: number;
  distance: number;
}

interface BuiltStage {
  ratio: number;
  teeth: StageTeeth;
  baseZ: number;
  jacketGroup: THREE.Group;
  ringGroup: THREE.Group;
  sunGroup: THREE.Group;
  planetOrbitGroup: THREE.Group;
  carrierGroup: THREE.Group;
  planets: THREE.Object3D[];
  planetRadials: RadialExplodable[];
}

interface BuiltTrain {
  group: THREE.Group;
  stages: BuiltStage[];
  frontClampGroup: THREE.Group;
  crossRollerGroup: THREE.Group;
  outputGroup: THREE.Group;
  frontHousingZ: number;
  length: number;
  partGroups: Partial<Record<GearboxPartId, THREE.Object3D[]>>;
}

interface BuiltMotor {
  group: THREE.Group;
  rearMountGroup: THREE.Group;
  rearBearingGroup: THREE.Group;
  housingShellGroup: THREE.Group;
  statorGroup: THREE.Group;
  windingsGroup: THREE.Group;
  magnetsGroup: THREE.Group;
  rotorCoreGroup: THREE.Group;
  frontBulkheadGroup: THREE.Group;
  frontBearingGroup: THREE.Group;
  magnetRadials: RadialExplodable[];
  copperMat: THREE.MeshPhysicalMaterial;
  housingMat: THREE.MeshPhysicalMaterial;
  motorStartZ: number;
  motorCenterZ: number;
  shellStartZ: number;
  textures: THREE.Texture[];
  partGroups: Partial<Record<GearboxPartId, THREE.Object3D[]>>;
}

/**
 * Realistic 12-slot / 14-pole example motor assembly organized into clean
 * isolatable and explodable mechanical sub-assemblies.
 */
function buildMotor(length: number, covered: boolean): BuiltMotor {
  const group = new THREE.Group();
  const rearMountGroup = new THREE.Group();
  const rearBearingGroup = new THREE.Group();
  const housingShellGroup = new THREE.Group();
  const statorGroup = new THREE.Group();
  const windingsGroup = new THREE.Group();
  const magnetsGroup = new THREE.Group();
  const rotorCoreGroup = new THREE.Group();
  const frontBulkheadGroup = new THREE.Group();
  const frontBearingGroup = new THREE.Group();
  const magnetRadials: RadialExplodable[] = [];
  const textures: THREE.Texture[] = [];

  const motorEndZ = -MOTOR_TO_GEAR_GAP;
  const motorStartZ = motorEndZ - length;
  const motorCenterZ = (motorStartZ + motorEndZ) / 2;

  const lamTex = makeLaminationTexture();
  textures.push(lamTex);

  const housingMat = new THREE.MeshPhysicalMaterial({
    color: BASE_HOUSING_HEX.clone(),
    metalness: 0.78,
    roughness: 0.38,
    clearcoat: 0.14,
    clearcoatRoughness: 0.38,
  });
  const finMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b4454,
    metalness: 0.8,
    roughness: 0.34,
  });
  const statorMat = new THREE.MeshPhysicalMaterial({
    color: 0x9aa6b8,
    map: lamTex,
    metalness: 0.72,
    roughness: 0.36,
  });
  const toothMat = new THREE.MeshPhysicalMaterial({
    color: 0xa2aec0,
    metalness: 0.74,
    roughness: 0.34,
  });
  const copperMat = new THREE.MeshPhysicalMaterial({
    color: BASE_COPPER_HEX.clone(),
    metalness: 0.68,
    roughness: 0.34,
    clearcoat: 0.58,
    clearcoatRoughness: 0.22,
  });
  const linerMat = new THREE.MeshPhysicalMaterial({
    color: 0xd8cdb0,
    metalness: 0.04,
    roughness: 0.82,
  });
  const rotorSteelMat = new THREE.MeshPhysicalMaterial({
    color: 0x8f98a3,
    metalness: 0.9,
    roughness: 0.32,
  });
  const shaftMat = new THREE.MeshPhysicalMaterial({
    color: 0xd0d7e0,
    metalness: 0.95,
    roughness: 0.18,
  });
  const magNMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(renderTargetColor('#ef4444')).lerp(new THREE.Color(0x8d939c), 0.22),
    emissive: 0x160304,
    metalness: 0.62,
    roughness: 0.28,
    clearcoat: 0.48,
    clearcoatRoughness: 0.24,
  });
  const magSMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(renderTargetColor('#3b82f6')).lerp(new THREE.Color(0x8d939c), 0.22),
    emissive: 0x040b1a,
    metalness: 0.62,
    roughness: 0.28,
    clearcoat: 0.48,
    clearcoatRoughness: 0.24,
  });
  const raceMat = new THREE.MeshPhysicalMaterial({ color: 0xc2cbd6, metalness: 0.94, roughness: 0.18 });
  const sealMat = new THREE.MeshPhysicalMaterial({ color: 0x191d25, metalness: 0.08, roughness: 0.58, clearcoat: 0.2 });
  const lipMat = new THREE.MeshPhysicalMaterial({ color: 0x0d1016, metalness: 0.05, roughness: 0.72 });
  const boltMat = new THREE.MeshPhysicalMaterial({ color: 0xd4dce6, metalness: 0.92, roughness: 0.22 });
  const socketMat = new THREE.MeshPhysicalMaterial({ color: 0x161b24, metalness: 0.4, roughness: 0.65 });

  // 1. Anodized outer motor housing shell + axial cooling ribs
  const shellLen = length + MOTOR_TO_GEAR_GAP + 10;
  const shellStartZ = motorStartZ - 10;
  housingShellGroup.add(shellAnnularRing(HOUSING_OUTER_RADIUS, MOTOR_OD_RADIUS + 0.3, shellLen, shellStartZ, housingMat, covered, WINDOW_HALF_RAD, 0.35));

  const winStart = WINDOW_CENTER_RAD + WINDOW_HALF_RAD;
  const winEnd = WINDOW_CENTER_RAD - WINDOW_HALF_RAD + 2 * Math.PI;
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    if (!covered) {
      const rel = (a - winStart + 4 * Math.PI) % (2 * Math.PI);
      if (rel > winEnd - winStart - 0.14 || rel < 0.14) continue;
    }
    const fin = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, shellLen - 6), finMat);
    fin.position.set((HOUSING_OUTER_RADIUS + 1.1) * Math.cos(a), (HOUSING_OUTER_RADIUS + 1.1) * Math.sin(a), shellStartZ + shellLen / 2);
    fin.rotation.z = a;
    housingShellGroup.add(fin);
  }

  // 2. Rear mounting bulkhead flange + proximal chassis bracket + magnetic encoder cap + 3-phase power leads
  const rearFlange = annularRing(HOUSING_OUTER_RADIUS + 4.5, 20.5, 7, shellStartZ - 7, housingMat, 0.4);
  addCrispEdges(rearFlange, 32, 0.2);
  rearMountGroup.add(rearFlange);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const bolt = socketBolt(2.6, 2.4, shellStartZ - 9.4, boltMat, socketMat);
    bolt.position.set((HOUSING_OUTER_RADIUS + 0.5) * Math.cos(a), (HOUSING_OUTER_RADIUS + 0.5) * Math.sin(a), 0);
    rearMountGroup.add(bolt);
  }
  rearMountGroup.add(buildProximalChassisMount(shellStartZ - 8.5, housingMat, raceMat, boltMat, socketMat));

  const encCap = cylinderAlongZ(24, 5.5, shellStartZ - 12.5, housingMat, 36);
  const encRim = annularRing(24.2, 20.6, 1.4, shellStartZ - 12.6, raceMat, 0.18);
  rearMountGroup.add(encCap, encRim);

  const glandMat = new THREE.MeshPhysicalMaterial({ color: 0xbac4d2, metalness: 0.88, roughness: 0.25 });
  const phaseColors = [0xd97706, 0x38bdf8, 0x94a3b8];
  const glandAngle = (-116 * Math.PI) / 180;
  const gx = (HOUSING_OUTER_RADIUS + 1.5) * Math.cos(glandAngle);
  const gy = (HOUSING_OUTER_RADIUS + 1.5) * Math.sin(glandAngle);
  const gz = shellStartZ + 8;
  const gland = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.4, 9, 20), glandMat);
  gland.position.set(gx, gy, gz);
  gland.rotation.z = glandAngle - Math.PI / 2;
  rearMountGroup.add(gland);
  phaseColors.forEach((hex, idx) => {
    const leadMat = new THREE.MeshPhysicalMaterial({ color: hex, metalness: 0.12, roughness: 0.45, clearcoat: 0.25 });
    const spread = (idx - 1) * 2.9;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(gx, gy, gz + spread),
      new THREE.Vector3(gx - 6, gy - 14, gz + spread * 1.1 - 6),
      new THREE.Vector3(gx - 8, gy - 26, gz + spread * 1.15 - 16),
    ]);
    rearMountGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 1.55, 10, false), leadMat));
  });

  // 3. Rear & front sealed ball bearings + front bearing bulkhead diaphragm
  rearBearingGroup.add(buildBearing(SHAFT_R, 21, 7, shellStartZ - 6.5, raceMat, sealMat, lipMat));
  frontBearingGroup.add(buildBearing(SHAFT_R, 21, 7, -10.5, raceMat, sealMat, lipMat));
  frontBulkheadGroup.add(shellAnnularRing(MOTOR_OD_RADIUS + 0.4, 20.8, 5, -9.5, finMat, covered, WINDOW_HALF_RAD + 0.08, 0.25));

  // 4. 12-Slot Laminated Electrical Steel Stator + 3D Stranded Copper Coils
  const yoke = shellAnnularRing(MOTOR_OD_RADIUS, STATOR_YOKE_ID, length, motorStartZ, statorMat, covered, WINDOW_HALF_RAD * 0.62, 0.25);
  addCrispEdges(yoke, 30, 0.18);
  statorGroup.add(yoke);

  const slotPitch = (Math.PI * 2) / STATOR_SLOTS;
  const toothBodyHalf = slotPitch * 0.23;
  const toothTipHalf = slotPitch * 0.34;
  const toothYokeHalf = slotPitch * 0.19;

  const toothShape = new THREE.Shape();
  toothShape.moveTo(...polar(STATOR_BORE_R, -toothTipHalf).toArray());
  toothShape.absarc(0, 0, STATOR_BORE_R, -toothTipHalf, toothTipHalf, false);
  toothShape.lineTo(...polar(STATOR_SHOULDER_R, toothTipHalf).toArray());
  toothShape.lineTo(...polar(STATOR_SHOULDER_R, toothBodyHalf).toArray());
  toothShape.lineTo(...polar(STATOR_YOKE_ID + 0.6, toothYokeHalf).toArray());
  toothShape.absarc(0, 0, STATOR_YOKE_ID + 0.6, toothYokeHalf, -toothYokeHalf, true);
  toothShape.lineTo(...polar(STATOR_SHOULDER_R, -toothBodyHalf).toArray());
  toothShape.lineTo(...polar(STATOR_SHOULDER_R, -toothTipHalf).toArray());
  toothShape.closePath();
  const toothGeom = extrudeMachined(toothShape, length, 0.22);

  const coilModel = buildConcentratedCoil({
    boreRadius: STATOR_BORE_R + 1.8,
    yokeInnerRadius: STATOR_YOKE_ID - 0.8,
    toothHalfAngleInnerRad: toothBodyHalf + 0.015,
    toothHalfAngleOuterRad: toothYokeHalf + 0.015,
    slotPitchRad: slotPitch,
    stackLength: length,
    turnsPerCoil: 14,
  });

  const cutToothMin = WINDOW_CENTER_RAD - WINDOW_HALF_RAD * 0.45;
  const cutToothMax = WINDOW_CENTER_RAD + WINDOW_HALF_RAD * 0.45;

  for (let i = 0; i < STATOR_SLOTS; i += 1) {
    const angle = i * slotPitch;
    if (!covered) {
      const normA = ((angle + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (normA >= cutToothMin && normA <= cutToothMax) continue;
    }

    const toothMesh = new THREE.Mesh(toothGeom, toothMat);
    toothMesh.position.z = motorStartZ;
    toothMesh.rotation.z = angle;
    toothMesh.castShadow = true;
    toothMesh.receiveShadow = true;
    addCrispEdges(toothMesh, 32, 0.16);
    statorGroup.add(toothMesh);

    const coilMesh = new THREE.Mesh(coilModel.geometry, copperMat);
    coilMesh.position.z = motorCenterZ;
    coilMesh.rotation.z = angle;
    coilMesh.castShadow = true;
    coilMesh.receiveShadow = true;
    windingsGroup.add(coilMesh);

    if (coilModel.linerGeometry) {
      const linerMesh = new THREE.Mesh(coilModel.linerGeometry, linerMat);
      linerMesh.position.z = motorCenterZ;
      linerMesh.rotation.z = angle;
      windingsGroup.add(linerMesh);
    }
  }

  // 5. Spinning 14-Pole SPM Rotor: back-iron core + spokes + shaft (rotorCoreGroup) & 14 N/S magnets (magnetsGroup)
  const rotorRing = annularRing(MAGNET_INNER_R, ROTOR_INNER_R, length, motorStartZ, rotorSteelMat, 0.24);
  addCrispEdges(rotorRing, 32, 0.18);
  rotorCoreGroup.add(rotorRing);

  rotorCoreGroup.add(annularRing(12.5, SHAFT_R - 0.2, length * 0.72, motorCenterZ - length * 0.36, rotorSteelMat, 0.25));
  for (let s = 0; s < 4; s += 1) {
    const a = (s * Math.PI) / 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(ROTOR_INNER_R - 10, 5.2, length * 0.55), rotorSteelMat);
    spoke.position.set(14.5 * Math.cos(a), 14.5 * Math.sin(a), motorCenterZ);
    spoke.rotation.z = a;
    rotorCoreGroup.add(spoke);
  }
  rotorCoreGroup.add(cylinderAlongZ(SHAFT_R, length + MOTOR_TO_GEAR_GAP + 18, shellStartZ - 8, shaftMat, 40));

  const polePitch = (Math.PI * 2) / ROTOR_POLES;
  const magHalfSpan = polePitch * 0.42;
  const magShape = new THREE.Shape();
  magShape.absarc(0, 0, MAGNET_OUTER_R, -magHalfSpan, magHalfSpan, false);
  magShape.absarc(0, 0, MAGNET_INNER_R + 0.15, magHalfSpan, -magHalfSpan, true);
  magShape.closePath();
  const magGeom = extrudeMachined(magShape, length - 0.6, 0.22);

  for (let p = 0; p < ROTOR_POLES; p += 1) {
    const poleAngle = p * polePitch;
    const magUnit = new THREE.Group();
    const mag = new THREE.Mesh(magGeom, p % 2 === 0 ? magNMat : magSMat);
    mag.position.z = motorStartZ + 0.3;
    mag.rotation.z = poleAngle;
    mag.castShadow = true;
    mag.receiveShadow = true;
    addCrispEdges(mag, 34, 0.2);
    magUnit.add(mag);
    magnetsGroup.add(magUnit);
    magnetRadials.push({
      object: magUnit,
      baseX: 0,
      baseY: 0,
      dirX: Math.cos(poleAngle),
      dirY: Math.sin(poleAngle),
      distance: 6.5,
    });
  }

  group.add(
    rearMountGroup,
    rearBearingGroup,
    housingShellGroup,
    statorGroup,
    windingsGroup,
    magnetsGroup,
    rotorCoreGroup,
    frontBulkheadGroup,
    frontBearingGroup,
  );

  const partGroups: Partial<Record<GearboxPartId, THREE.Object3D[]>> = {
    housing: [rearMountGroup, housingShellGroup, frontBulkheadGroup],
    stator: [statorGroup],
    windings: [windingsGroup],
    magnets: [magnetsGroup],
    rotor: [rotorCoreGroup],
    bearings: [rearBearingGroup, frontBearingGroup],
  };

  return {
    group,
    rearMountGroup,
    rearBearingGroup,
    housingShellGroup,
    statorGroup,
    windingsGroup,
    magnetsGroup,
    rotorCoreGroup,
    frontBulkheadGroup,
    frontBearingGroup,
    magnetRadials,
    copperMat,
    housingMat,
    motorStartZ,
    motorCenterZ,
    shellStartZ,
    textures,
    partGroups,
  };
}

/**
 * Coaxial planetary gearbox stages + cross-roller bearing + output flange & robotic joint link arm,
 * organized so every gear, carrier, ring, bearing, and housing layer can isolate or explode independently.
 */
function buildTrain(ratio: number, covered: boolean): BuiltTrain {
  const group = new THREE.Group();
  const stages: BuiltStage[] = [];
  const housingList: THREE.Object3D[] = [];
  const ringList: THREE.Object3D[] = [];
  const gearsList: THREE.Object3D[] = [];
  const carrierList: THREE.Object3D[] = [];

  const ringMat = new THREE.MeshPhysicalMaterial({
    color: 0x76859b,
    metalness: 0.8,
    roughness: 0.28,
    clearcoat: 0.1,
  });
  const spacerMat = new THREE.MeshPhysicalMaterial({
    color: 0x353e4d,
    metalness: 0.78,
    roughness: 0.36,
  });
  const sunMat = new THREE.MeshPhysicalMaterial({
    color: 0xe39b24, // TiN-coated hardened tool-steel pinion
    metalness: 0.86,
    roughness: 0.22,
    clearcoat: 0.25,
  });
  const planetMat = new THREE.MeshPhysicalMaterial({
    color: 0xbac7d8,
    metalness: 0.86,
    roughness: 0.24,
    clearcoat: 0.14,
  });
  const bronzeMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2863a,
    metalness: 0.82,
    roughness: 0.3,
  });
  const carrierMat = new THREE.MeshPhysicalMaterial({
    color: 0xc8d2de,
    metalness: 0.86,
    roughness: 0.27,
  });
  const shaftMat = new THREE.MeshPhysicalMaterial({
    color: 0xd0d7e0,
    metalness: 0.95,
    roughness: 0.18,
  });
  const flangeMat = new THREE.MeshPhysicalMaterial({
    color: 0x303846,
    metalness: 0.8,
    roughness: 0.34,
    clearcoat: 0.18,
  });
  const silverRimMat = new THREE.MeshPhysicalMaterial({
    color: 0xcbd5e1,
    metalness: 0.9,
    roughness: 0.22,
  });
  const boltMat = new THREE.MeshPhysicalMaterial({ color: 0xd7dfe9, metalness: 0.92, roughness: 0.2 });
  const amberBoltMat = new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, metalness: 0.75, roughness: 0.26 });
  const socketMat = new THREE.MeshPhysicalMaterial({ color: 0x161b24, metalness: 0.4, roughness: 0.65 });
  const raceMat = new THREE.MeshPhysicalMaterial({ color: 0xc0cad6, metalness: 0.94, roughness: 0.18 });
  const sealMat = new THREE.MeshPhysicalMaterial({ color: 0x181c24, metalness: 0.08, roughness: 0.58 });

  const stageRatios = GEARBOX_STAGES[ratio] ?? [5];
  let z = 0;

  stageRatios.forEach((stageRatio, stageIdx) => {
    const teeth = STAGES[stageRatio] ?? STAGES[5];
    const module = (2 * RING_PITCH_RADIUS) / teeth.ring;
    const orbit = (module * (teeth.sun + teeth.planet)) / 2;

    const jacketGroup = new THREE.Group();
    jacketGroup.position.z = z;
    if (stageIdx > 0) {
      jacketGroup.add(shellAnnularRing(HOUSING_OUTER_RADIUS, RING_OUTER_RADIUS - 2, STAGE_GAP, -STAGE_GAP, spacerMat, covered, WINDOW_HALF_RAD, 0.2));
    }
    jacketGroup.add(shellAnnularRing(HOUSING_OUTER_RADIUS, RING_OUTER_RADIUS - 0.2, STAGE_THICKNESS, 0, spacerMat, covered, WINDOW_HALF_RAD, 0.25));

    const ringGroup = new THREE.Group();
    ringGroup.position.z = z;
    ringGroup.add(ringGearMesh(teeth.ring, module, STAGE_THICKNESS, ringMat, covered));

    const sunGroup = new THREE.Group();
    sunGroup.position.z = z;
    sunGroup.add(gearMesh(teeth.sun, module, 4.2, STAGE_THICKNESS, sunMat, teeth.planet % 2 === 1));
    if (stageIdx > 0) {
      sunGroup.add(cylinderAlongZ(5.5, STAGE_GAP + 3, -STAGE_GAP - 1.5, shaftMat, 32));
    }

    const planetOrbitGroup = new THREE.Group();
    planetOrbitGroup.position.z = z;

    const carrierGroup = new THREE.Group();
    carrierGroup.position.z = z;
    const plate = buildCarrierPlate(orbit, 4.2, carrierMat);
    plate.position.z = STAGE_THICKNESS + 1.8;
    carrierGroup.add(plate);

    const planets: THREE.Object3D[] = [];
    const planetRadials: RadialExplodable[] = [];

    for (let index = 0; index < PLANETS; index += 1) {
      const angle = (index * 2 * Math.PI) / PLANETS;
      const px = orbit * Math.cos(angle);
      const py = orbit * Math.sin(angle);

      // Planet + bronze bushing live in planetUnit so they can fan gently outward on explode while spinning cleanly
      const planetUnit = new THREE.Group();
      planetUnit.position.set(px, py, 0);

      const planet = gearMesh(teeth.planet, module, 4.4, STAGE_THICKNESS, planetMat, true);
      planet.rotation.z = angle;

      const bushing = annularRing(4.3, 3.1, STAGE_THICKNESS + 0.8, -0.4, bronzeMat, 0.15);
      planetUnit.add(planet, bushing);
      planetOrbitGroup.add(planetUnit);

      planets.push(planet);
      planetRadials.push({
        object: planetUnit,
        baseX: px,
        baseY: py,
        dirX: Math.cos(angle),
        dirY: Math.sin(angle),
        distance: 5.5,
      });

      const pin = cylinderAlongZ(3.1, STAGE_THICKNESS + 7.0, -0.6, shaftMat, 24);
      pin.position.x = px;
      pin.position.y = py;
      carrierGroup.add(pin);
    }

    group.add(jacketGroup, ringGroup, sunGroup, planetOrbitGroup, carrierGroup);
    housingList.push(jacketGroup);
    ringList.push(ringGroup);
    gearsList.push(sunGroup, planetOrbitGroup);
    carrierList.push(carrierGroup);

    stages.push({
      ratio: stageRatio,
      teeth,
      baseZ: z,
      jacketGroup,
      ringGroup,
      sunGroup,
      planetOrbitGroup,
      carrierGroup,
      planets,
      planetRadials,
    });
    z += STAGE_THICKNESS + STAGE_GAP;
  });

  // Housing perimeter clamping flange + stainless tie-bolts
  const frontHousingZ = z - STAGE_GAP + 1;
  const frontClampGroup = new THREE.Group();
  frontClampGroup.add(shellAnnularRing(HOUSING_OUTER_RADIUS, 55.6, 10, frontHousingZ, spacerMat, covered, WINDOW_HALF_RAD, 0.3));
  const winStart = WINDOW_CENTER_RAD + WINDOW_HALF_RAD;
  const winEnd = WINDOW_CENTER_RAD - WINDOW_HALF_RAD + 2 * Math.PI;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    if (!covered) {
      const rel = (a - winStart + 4 * Math.PI) % (2 * Math.PI);
      if (rel > winEnd - winStart - 0.1 || rel < 0.1) continue;
    }
    const bolt = socketBolt(2.3, 2.2, frontHousingZ + 10, boltMat, socketMat);
    bolt.position.set(59.8 * Math.cos(a), 59.8 * Math.sin(a), 0);
    frontClampGroup.add(bolt);
  }
  housingList.push(frontClampGroup);

  // Signature robotic actuator cross-roller output bearing
  const crossRollerGroup = new THREE.Group();
  crossRollerGroup.add(buildCrossRollerBearing(40, 55.8, 9.5, frontHousingZ + 0.5, raceMat, sealMat, shaftMat, covered));

  // Rotating robotic actuator output assembly: coupling hub + output flange + bolts + CNC robot joint link arm
  const outputGroup = new THREE.Group();
  const flangeZ = frontHousingZ + 6.5;
  outputGroup.add(annularRing(14.5, 8.2, 9.5, frontHousingZ - 1.5, silverRimMat, 0.25));
  const outputFlange = buildOutputFlange(42.5, 33.2, 16.5, 8.5, 6.8, flangeZ, flangeMat, covered);
  outputGroup.add(outputFlange);
  outputGroup.add(annularRing(42.7, 39.6, 1.6, flangeZ + 5.6, silverRimMat, 0.2));

  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3;
    const bolt = socketBolt(2.6, 2.5, flangeZ + 6.8, i === 0 ? amberBoltMat : boltMat, socketMat);
    bolt.position.set(37.4 * Math.cos(a), 37.4 * Math.sin(a), 0);
    outputGroup.add(bolt);
  }

  const linkArm = buildRobotJointLink(flangeZ + 6.8, flangeMat, silverRimMat, bronzeMat, boltMat, socketMat);
  outputGroup.add(linkArm);

  group.add(frontClampGroup, crossRollerGroup, outputGroup);

  const partGroups: Partial<Record<GearboxPartId, THREE.Object3D[]>> = {
    housing: housingList,
    ring: ringList,
    gears: gearsList,
    carrier: carrierList,
    bearings: [crossRollerGroup],
    output: [outputGroup],
  };

  return {
    group,
    stages,
    frontClampGroup,
    crossRollerGroup,
    outputGroup,
    frontHousingZ,
    length: flangeZ + 18,
    partGroups,
  };
}

function disposeGroup(group: THREE.Object3D, extraTextures: readonly THREE.Texture[] = []) {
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
  extraTextures.forEach((tex) => tex.dispose());
}

/** Turn every rotating part of the actuator (motor rotor, magnets, sun, planets, carrier, output arm) to exact angle. */
function poseActuator(motor: BuiltMotor | null, train: BuiltTrain | null, motorAngle: number) {
  if (motor) {
    motor.rotorCoreGroup.rotation.z = motorAngle;
    motor.magnetsGroup.rotation.z = motorAngle;
  }
  if (!train) return;
  let input = motorAngle;
  train.stages.forEach((stage) => {
    const carrierAngle = input / stage.ratio;
    stage.sunGroup.rotation.z = input;
    stage.planetOrbitGroup.rotation.z = carrierAngle;
    stage.carrierGroup.rotation.z = carrierAngle;
    stage.planets.forEach((planet, index) => {
      planet.rotation.z = (index * 2 * Math.PI) / PLANETS - carrierAngle * (stage.teeth.ring / stage.teeth.planet);
    });
    input = carrierAngle;
  });
  train.outputGroup.rotation.z = input;
}

/** Format output joint speed cleanly beside motor RPM. */
function formatJointRpm(rpm: number): string {
  if (rpm <= 0.05) return '0';
  if (rpm < 10) return rpm.toFixed(1);
  return String(Math.round(rpm));
}

/**
 * Realistic interactive 3D QDD robotic joint actuator: 12-slot / 14-pole SPM motor
 * coupled coaxially to single- or two-stage planetary reduction, cross-roller output
 * bearing, and CNC robotic joint link arm — with Cutaway/Covered shell mode,
 * Explode teardown with part labels, Outside-in peel slider, component isolation,
 * and live RPM speed control.
 */
export function LessonGearbox3D({
  ratio,
  motorSpeedRpm,
  heatShare,
  camera,
  cameraNonce,
  label,
  motorLengthMm = MOTOR_LENGTH,
  dockSlot = null,
}: LessonGearbox3DProps) {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const calloutSvgRef = React.useRef<SVGSVGElement | null>(null);
  const sceneRef = React.useRef<THREE.Scene | null>(null);
  const cameraRef = React.useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = React.useRef<OrbitControls | null>(null);
  const renderRef = React.useRef<() => void>(() => undefined);
  const motorRef = React.useRef<BuiltMotor | null>(null);
  const trainRef = React.useRef<BuiltTrain | null>(null);
  const calloutsRef = React.useRef<CadCalloutNode[]>([]);
  const explodedAmountRef = React.useRef(0);
  const angleRef = React.useRef(0);
  const prevExplodeFactorRef = React.useRef(0);
  const [failed, setFailed] = React.useState(false);

  // Interactive 3D inspection state
  const [shellMode, setShellMode] = React.useState<GearboxShellMode>('cutaway');
  const [explodedAmount, setExplodedAmount] = React.useState(0);
  explodedAmountRef.current = explodedAmount;
  const [hiddenParts, setHiddenParts] = React.useState<ReadonlySet<GearboxPartId>>(() => new Set());
  const [rpm, setRpm] = React.useState(() => Math.min(RPM_MAX, Math.max(0, Math.round(motorSpeedRpm))));
  const [playing, setPlaying] = React.useState(() => motorSpeedRpm > 0);

  // Keep RPM slider synced whenever the lesson itself changes the operating point speed (e.g. switching ratio or Hold/Lift)
  React.useEffect(() => {
    const clamped = Math.min(RPM_MAX, Math.max(0, Math.round(motorSpeedRpm)));
    setRpm(clamped);
    setPlaying(clamped > 0);
  }, [motorSpeedRpm]);

  const effectiveMotorRpm = playing ? rpm : 0;

  // Derived part visibility helpers (matching PublicMotor3D's Outside-in peel & Parts menu)
  const shownPartCount = GEARBOX_PARTS.filter(({ id }) => !hiddenParts.has(id)).length;
  const firstShownIdx = PEEL_ORDER.findIndex((id) => !hiddenParts.has(id));
  const partsLeft = firstShownIdx < 0 ? 0 : PEEL_ORDER.length - firstShownIdx;
  const outermostShown = firstShownIdx < 0
    ? null
    : GEARBOX_PARTS.find(({ id }) => id === PEEL_ORDER[firstShownIdx])?.label ?? null;

  const peelTo = (left: number) => {
    setHiddenParts(new Set(PEEL_ORDER.slice(0, PEEL_ORDER.length - left)));
  };

  const togglePart = (part: GearboxPartId) => {
    setHiddenParts((current) => {
      const next = new Set(current);
      if (!next.delete(part)) next.add(part);
      return next;
    });
  };

  const isolatePart = (part: GearboxPartId) => {
    setHiddenParts((current) => {
      const alreadySolo = current.size === GEARBOX_PARTS.length - 1 && !current.has(part);
      if (alreadySolo) return new Set();
      return new Set(GEARBOX_PARTS.map((p) => p.id).filter((id) => id !== part));
    });
  };

  const applyPresetParts = (visibleSet: ReadonlySet<GearboxPartId> | null) => {
    if (!visibleSet) {
      setHiddenParts(new Set());
      return;
    }
    setHiddenParts(new Set(GEARBOX_PARTS.map((p) => p.id).filter((id) => !visibleSet.has(id))));
  };

  /** Apply part visibility across both motor & planetary gearbox sub-assemblies. */
  const applyVisibility = React.useCallback((hidden: ReadonlySet<GearboxPartId>) => {
    [motorRef.current?.partGroups, trainRef.current?.partGroups].forEach((map) => {
      if (!map) return;
      (Object.keys(map) as GearboxPartId[]).forEach((partId) => {
        const visible = !hidden.has(partId);
        map[partId]?.forEach((obj) => { obj.visible = visible; });
      });
    });
  }, []);

  /** Apply coaxial explode offsets, radial fan-outs, floating chip labels, and smooth camera framing. */
  const applyExplosion = React.useCallback((amount: number, adjustCamera: boolean) => {
    const motor = motorRef.current;
    const train = trainRef.current;
    if (!motor || !train) return;

    const normalized = THREE.MathUtils.clamp(amount, 0, 1);
    const eased = normalized * normalized * (3 - 2 * normalized);
    const motorStep = Math.max(46, motorLengthMm + 20) * eased;
    const gearStep = 36 * eased;

    // Motor sub-assembly stations toward -Z
    motor.rearMountGroup.position.z = -4.25 * motorStep;
    motor.rearBearingGroup.position.z = -3.5 * motorStep;
    motor.housingShellGroup.position.z = -2.55 * motorStep;
    motor.statorGroup.position.z = -1.4 * motorStep;
    motor.windingsGroup.position.z = -0.3 * motorStep;
    motor.magnetsGroup.position.z = 0.78 * motorStep;
    motor.rotorCoreGroup.position.z = 1.88 * motorStep;
    motor.frontBulkheadGroup.position.z = 2.52 * motorStep;
    motor.frontBearingGroup.position.z = 2.86 * motorStep;

    motor.magnetRadials.forEach((r) => {
      r.object.position.x = r.baseX + r.dirX * r.distance * eased;
      r.object.position.y = r.baseY + r.dirY * r.distance * eased;
    });

    // Planetary stage stations continuing toward +Z
    const gearBase = 2.86 * motorStep + 1.08 * gearStep;
    train.stages.forEach((stage, stageIdx) => {
      const stageOffset = gearBase + stageIdx * 3.9 * gearStep;
      stage.jacketGroup.position.z = stage.baseZ + stageOffset;
      stage.ringGroup.position.z = stage.baseZ + stageOffset;
      stage.sunGroup.position.z = stage.baseZ + stageOffset + 0.96 * gearStep;
      stage.planetOrbitGroup.position.z = stage.baseZ + stageOffset + 1.92 * gearStep;
      stage.carrierGroup.position.z = stage.baseZ + stageOffset + 2.88 * gearStep;

      stage.planetRadials.forEach((r) => {
        r.object.position.x = r.baseX + r.dirX * r.distance * eased;
        r.object.position.y = r.baseY + r.dirY * r.distance * eased;
      });
    });

    // Output front stations
    const outOffset = gearBase + train.stages.length * 3.9 * gearStep;
    train.frontClampGroup.position.z = outOffset + 0.12 * gearStep;
    train.crossRollerGroup.position.z = outOffset + 0.78 * gearStep;
    train.outputGroup.position.z = outOffset + 1.88 * gearStep;

    // Smooth camera auto-dolly along user's current viewing ray so exploded parts stay centered with clean margins
    if (adjustCamera) {
      const view = cameraRef.current;
      const controls = controlsRef.current;
      if (view && controls) {
        const fullMotorStep = Math.max(46, motorLengthMm + 20);
        const assembledMidZ = (train.length - motorLengthMm - MOTOR_TO_GEAR_GAP) / 2;
        const explodedMinZ = motor.shellStartZ - 12 - 4.25 * fullMotorStep;
        const explodedMaxZ = train.length + (2.86 * fullMotorStep + (1.08 + train.stages.length * 3.9 + 1.88) * 36);
        const explodedMidZ = (explodedMinZ + explodedMaxZ) / 2 + 18;

        const targetZ = THREE.MathUtils.lerp(assembledMidZ, explodedMidZ, eased);
        const prevEased = prevExplodeFactorRef.current;
        const zoomGain = train.stages.length > 1 ? 1.92 : 1.56;
        const prevMult = 1 + prevEased * zoomGain;
        const nextMult = 1 + eased * zoomGain;

        const offset = view.position.clone().sub(controls.target);
        if (offset.lengthSq() > 1) {
          offset.multiplyScalar(nextMult / prevMult);
          controls.target.z = targetZ;
          view.position.copy(controls.target).add(offset);
          controls.update();
        }
        prevExplodeFactorRef.current = eased;
      }
    }
  }, [motorLengthMm]);

  /** Project 3D part anchors to Retina-sharp SVG CAD callouts with zero-overlap top/bottom rails. */
  const updateCallouts = React.useCallback(() => {
    updateCadCallouts(
      calloutSvgRef.current,
      hostRef.current,
      cameraRef.current,
      controlsRef.current?.target ?? null,
      calloutsRef.current,
      explodedAmountRef.current,
      { topClearance: 58, bottomClearance: 50 },
    );
  }, []);

  /** Rebuild SVG CAD callout nodes whenever motor or planetary train is rebuilt. */
  const rebuildCallouts = React.useCallback(() => {
    const svg = calloutSvgRef.current;
    const motor = motorRef.current;
    const train = trainRef.current;
    if (!svg || !motor || !train) return;

    const makeSpec = (
      text: string,
      follows: THREE.Object3D,
      baseZ: number,
      anchorRadius: number,
      lane: 'top' | 'bottom',
      tone: 'amber' | 'cyan',
    ): CadCalloutSpec => ({
      text,
      lane,
      tone,
      getAnchor: (out) => {
        if (!follows.visible) return false;
        out.set(0, lane === 'top' ? anchorRadius : -anchorRadius, baseZ + follows.position.z);
        return true;
      },
    });

    const specs: CadCalloutSpec[] = [
      makeSpec('REAR MOUNT', motor.rearMountGroup, motor.shellStartZ - 8, 65, 'top', 'amber'),
      makeSpec('HOUSING', motor.housingShellGroup, motor.motorCenterZ, 64, 'bottom', 'amber'),
      makeSpec('STATOR', motor.statorGroup, motor.motorCenterZ, 60, 'top', 'amber'),
      makeSpec('WINDINGS', motor.windingsGroup, motor.motorCenterZ, 50, 'bottom', 'amber'),
      makeSpec('MAGNETS', motor.magnetsGroup, motor.motorCenterZ, 42, 'top', 'amber'),
      makeSpec('ROTOR', motor.rotorCoreGroup, motor.motorCenterZ, 32, 'bottom', 'amber'),
    ];

    if (train.stages.length === 1) {
      const s0 = train.stages[0];
      specs.push(
        makeSpec('RING GEAR', s0.ringGroup, s0.baseZ + STAGE_THICKNESS / 2, 60, 'top', 'cyan'),
        makeSpec('SUN PINION', s0.sunGroup, s0.baseZ + STAGE_THICKNESS / 2, 15, 'bottom', 'cyan'),
        makeSpec('PLANETS', s0.planetOrbitGroup, s0.baseZ + STAGE_THICKNESS / 2, 46, 'top', 'cyan'),
        makeSpec('CARRIER', s0.carrierGroup, s0.baseZ + STAGE_THICKNESS, 36, 'bottom', 'cyan'),
      );
    } else {
      train.stages.forEach((st, idx) => {
        const tag = `S${idx + 1}`;
        specs.push(
          makeSpec(`${tag} RING`, st.ringGroup, st.baseZ + STAGE_THICKNESS / 2, 60, 'top', 'cyan'),
          makeSpec(`${tag} SUN`, st.sunGroup, st.baseZ + STAGE_THICKNESS / 2, 15, 'bottom', 'cyan'),
          makeSpec(`${tag} PLANETS`, st.planetOrbitGroup, st.baseZ + STAGE_THICKNESS / 2, 46, 'top', 'cyan'),
          makeSpec(`${tag} CARRIER`, st.carrierGroup, st.baseZ + STAGE_THICKNESS, 36, 'bottom', 'cyan'),
        );
      });
    }

    specs.push(
      makeSpec('CROSS-ROLLER', train.crossRollerGroup, train.frontHousingZ + 5, 56, 'top', 'cyan'),
      makeSpec('OUTPUT ARM', train.outputGroup, train.frontHousingZ + 16, 44, 'bottom', 'cyan'),
    );

    calloutsRef.current = buildCadCallouts(svg, specs);
  }, []);

  // Build WebGL renderer, studio PBR lighting, and OrbitControls once.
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
    host.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', label);

    const scene = new THREE.Scene();
    const disposeStudio = addMotorStudioLighting(renderer, scene, 115);

    const view = new THREE.PerspectiveCamera(34, 1, 1, 5000);
    view.position.set(...CAMERA_POSITIONS.angle);
    const controls = new OrbitControls(view, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = false;
    controls.minDistance = 150;
    controls.maxDistance = 1750;
    controls.update();

    const render = () => {
      renderer.render(scene, view);
      updateCallouts();
    };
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
      if (motorRef.current) disposeGroup(motorRef.current.group, motorRef.current.textures);
      if (trainRef.current) disposeGroup(trainRef.current.group);
      calloutsRef.current = [];
      motorRef.current = null;
      trainRef.current = null;
      disposeStudio();
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      renderRef.current = () => undefined;
    };
  }, [updateCallouts]);

  // Keep canvas accessible label synced when ratio or stage count changes.
  React.useEffect(() => {
    const canvas = hostRef.current?.querySelector('canvas');
    if (canvas) canvas.setAttribute('aria-label', label);
  }, [label]);

  // Rebuild motor & planetary train when geometry parameters or shell mode change.
  React.useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return undefined;
    const covered = shellMode === 'covered';
    const motor = buildMotor(Math.max(16, motorLengthMm), covered);
    const train = buildTrain(ratio, covered);
    motorRef.current = motor;
    trainRef.current = train;
    scene.add(motor.group, train.group);
    rebuildCallouts();
    poseActuator(motor, train, angleRef.current);
    applyVisibility(hiddenParts);
    applyExplosion(explodedAmount, false);
    renderRef.current();
    return () => {
      scene.remove(motor.group, train.group);
      disposeGroup(motor.group, motor.textures);
      disposeGroup(train.group);
      if (motorRef.current === motor) motorRef.current = null;
      if (trainRef.current === train) trainRef.current = null;
    };
  // Visibility and explosion are also kept live by dedicated effects below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motorLengthMm, ratio, shellMode, rebuildCallouts]);

  // Apply part visibility changes immediately without rebuilding meshes.
  React.useEffect(() => {
    applyVisibility(hiddenParts);
    applyExplosion(explodedAmount, false);
    renderRef.current();
  }, [hiddenParts, applyVisibility, applyExplosion, explodedAmount]);

  // Apply explode amount + smooth camera auto-dolly.
  React.useEffect(() => {
    applyExplosion(explodedAmount, true);
    renderRef.current();
  }, [explodedAmount, applyExplosion]);

  // Warm copper windings & housing subtly when a lesson supplies heatShare.
  React.useEffect(() => {
    const motor = motorRef.current;
    if (!motor) return;
    const share = heatShare === null ? 0 : Math.min(1, Math.max(0, heatShare));
    motor.copperMat.color.copy(BASE_COPPER_HEX).lerp(HOT_COLOR, share * 0.65);
    motor.copperMat.emissive.set(0x000000).lerp(new THREE.Color(0x7c1d13), share * 0.75);
    motor.housingMat.color.copy(BASE_HOUSING_HEX).lerp(HOT_COLOR, share * 0.25);
    renderRef.current();
  }, [heatShare, motorLengthMm, shellMode]);

  // Continuous kinematic animation at exact relative speeds (slowed by GEARBOX_SLOWDOWN).
  React.useEffect(() => {
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!(effectiveMotorRpm > 0) || reduced) return undefined;
    const radPerMs = (effectiveMotorRpm * 2 * Math.PI) / 60 / GEARBOX_SLOWDOWN / 1000;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      angleRef.current += Math.min(now - last, 100) * radPerMs;
      last = now;
      poseActuator(motorRef.current, trainRef.current, angleRef.current);
      renderRef.current();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [effectiveMotorRpm]);

  // Camera presets framed around the center of the motor + planetary actuator (honoring current explode state).
  React.useEffect(() => {
    const view = cameraRef.current;
    const controls = controlsRef.current;
    if (!view || !controls) return;
    const trainLen = trainRef.current?.length ?? 50;
    const stagesCount = (GEARBOX_STAGES[ratio] ?? [5]).length;
    const assembledMidZ = (trainLen - motorLengthMm - MOTOR_TO_GEAR_GAP) / 2;
    const normalized = THREE.MathUtils.clamp(explodedAmount, 0, 1);
    const eased = normalized * normalized * (3 - 2 * normalized);
    const motorStep = Math.max(46, motorLengthMm + 20);
    const explodedMinZ = (-MOTOR_TO_GEAR_GAP - motorLengthMm - 22) - 4.25 * motorStep;
    const explodedMaxZ = trainLen + (2.86 * motorStep + (1.08 + stagesCount * 3.9 + 1.88) * 36);
    const explodedMidZ = (explodedMinZ + explodedMaxZ) / 2 + 18;
    const midZ = THREE.MathUtils.lerp(assembledMidZ, explodedMidZ, eased);
    const zoomGain = stagesCount > 1 ? 1.92 : 1.56;
    const mult = 1 + eased * zoomGain;

    const [x, y, z] = CAMERA_POSITIONS[camera];
    view.position.set(x * mult, y * mult, z * mult + midZ);
    view.up.set(0, 1, 0);
    controls.target.set(0, -10, midZ);
    controls.update();
    prevExplodeFactorRef.current = eased;
    renderRef.current();
  // Intentionally only re-snap camera on preset/nonce/geometry changes (not every explode slider tick).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, cameraNonce, motorLengthMm, ratio]);

  const activeSoloPart = hiddenParts.size === GEARBOX_PARTS.length - 1
    ? GEARBOX_PARTS.find((p) => !hiddenParts.has(p.id))?.id ?? null
    : null;

  const controlsUI = (
    <div className="gb3d-controls" role="group" aria-label="3D robotic actuator controls">
      <div className="gb3d-group" role="group" aria-label="Actuator housing cutaway or covered">
        <span className="gb3d-group-label" aria-hidden="true">Shell</span>
        <div className="gb3d-segmented">
          <button
            type="button"
            aria-pressed={shellMode === 'cutaway'}
            onClick={() => setShellMode('cutaway')}
          >
            Cutaway
          </button>
          <button
            type="button"
            aria-pressed={shellMode === 'covered'}
            onClick={() => setShellMode('covered')}
          >
            Covered
          </button>
        </div>
      </div>

      <div className="gb3d-group gb3d-explode" role="group" aria-label="Exploded view">
        <span className="gb3d-group-label" aria-hidden="true">Explode</span>
        <button
          type="button"
          className="gb3d-toggle"
          aria-pressed={explodedAmount > 0.04}
          title={explodedAmount > 0.04 ? 'Reassemble actuator' : 'Explode actuator into its components'}
          onClick={() => setExplodedAmount((v) => (v > 0.04 ? 0 : 1))}
        >
          Exploded
        </button>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(explodedAmount * 100)}
          aria-label="Exploded view amount"
          title={`Exploded view: ${Math.round(explodedAmount * 100)}%`}
          onChange={(e) => setExplodedAmount(Number(e.target.value) / 100)}
        />
        <output className="gb3d-output" aria-live="polite">{Math.round(explodedAmount * 100)}%</output>
      </div>

      <div className="gb3d-group gb3d-peel" role="group" aria-label="Peel actuator layers outside in" title="Slide left to strip outer layers down to the spinning rotor">
        <span className="gb3d-group-label" aria-hidden="true">Outside in</span>
        <input
          type="range"
          min={0}
          max={PEEL_ORDER.length}
          step={1}
          value={partsLeft}
          aria-label="Parts shown, from the rotor outwards"
          aria-valuetext={outermostShown ? `Out to ${outermostShown.toLowerCase()}` : 'No parts'}
          onChange={(e) => peelTo(Number(e.target.value))}
        />
        <output className="gb3d-peel-out" aria-live="polite">{outermostShown ?? 'None'}</output>
      </div>

      <div className="gb3d-group gb3d-parts" role="group" aria-label="Show or isolate actuator parts">
        <span className="gb3d-group-label" aria-hidden="true">Parts</span>
        <details
          className="gb3d-parts-menu"
          onToggle={(event) => {
            const menu = event.currentTarget;
            const dock = menu.closest('.lesson-lab-dock, .gb3d-fallback-dock');
            const panel = menu.querySelector<HTMLElement>('.gb3d-parts-popover');
            const anchor = panel?.offsetParent?.getBoundingClientRect();
            if (dock && panel && anchor) {
              const desiredLeft = menu.getBoundingClientRect().left - anchor.left;
              const maxLeft = Math.max(8, anchor.width - panel.offsetWidth - 8);
              panel.style.left = `${Math.min(maxLeft, Math.max(8, desiredLeft))}px`;
              panel.style.bottom = `${anchor.bottom - dock.getBoundingClientRect().top + 8}px`;
            }
          }}
        >
          <summary>
            <span>Shown</span>
            <em>{shownPartCount} of {GEARBOX_PARTS.length}</em>
          </summary>
          <div className="gb3d-parts-popover" role="group" aria-label="Toggle or isolate individual components">
            <div className="gb3d-parts-head">
              <span>Isolate &amp; toggle</span>
              <div className="gb3d-parts-presets">
                <button
                  type="button"
                  aria-pressed={hiddenParts.size === 0}
                  onClick={() => applyPresetParts(null)}
                >
                  All
                </button>
                <button
                  type="button"
                  aria-pressed={GEARBOX_PARTS.every((p) => MOTOR_ONLY_VISIBLE.has(p.id) !== hiddenParts.has(p.id))}
                  onClick={() => applyPresetParts(MOTOR_ONLY_VISIBLE)}
                >
                  Motor
                </button>
                <button
                  type="button"
                  aria-pressed={GEARBOX_PARTS.every((p) => GEARBOX_ONLY_VISIBLE.has(p.id) !== hiddenParts.has(p.id))}
                  onClick={() => applyPresetParts(GEARBOX_ONLY_VISIBLE)}
                >
                  Gearbox
                </button>
              </div>
            </div>
            <div className="gb3d-parts-list">
              {GEARBOX_PARTS.map(({ id, label: partLabel }) => {
                const shown = !hiddenParts.has(id);
                const isSolo = activeSoloPart === id;
                return (
                  <div key={id} className="gb3d-part-row">
                    <button
                      type="button"
                      className="gb3d-part-toggle"
                      aria-pressed={shown}
                      title={shown ? `Hide ${partLabel.toLowerCase()}` : `Show ${partLabel.toLowerCase()}`}
                      onClick={() => togglePart(id)}
                    >
                      <i aria-hidden="true" />
                      <span>{partLabel}</span>
                    </button>
                    <button
                      type="button"
                      className="gb3d-part-solo"
                      aria-pressed={isSolo}
                      title={isSolo ? 'Show all parts' : `Isolate only ${partLabel.toLowerCase()}`}
                      onClick={() => isolatePart(id)}
                    >
                      {isSolo ? 'All' : 'Only'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </details>
      </div>

      <div className="gb3d-group gb3d-speed" role="group" aria-label="Motor spin speed">
        <span className="gb3d-group-label" aria-hidden="true">Speed</span>
        <button
          type="button"
          className="gb3d-play-btn"
          aria-label={playing ? 'Pause actuator spin' : 'Play actuator spin'}
          title={playing ? 'Pause spin' : 'Resume spin'}
          onClick={() => {
            if (!playing && rpm <= 0) setRpm(motorSpeedRpm > 0 ? Math.min(RPM_MAX, Math.round(motorSpeedRpm)) : 600);
            setPlaying((p) => !p);
          }}
        >
          {playing ? 'Ⅱ' : '▶'}
        </button>
        <input
          type="range"
          min={0}
          max={RPM_MAX}
          step={10}
          value={rpm}
          aria-label="Motor speed (RPM)"
          title={`Motor speed: ${rpm} rpm (output: ${formatJointRpm(rpm / ratio)} rpm at ${ratio}:1)`}
          onChange={(e) => {
            const next = Number(e.target.value);
            setRpm(next);
            setPlaying(next > 0);
          }}
        />
        <output className="gb3d-rpm-out" aria-live="polite">
          <strong>{Math.round(effectiveMotorRpm)}</strong>
          <span>rpm</span>
          <em>{formatJointRpm(effectiveMotorRpm / ratio)} out</em>
        </output>
      </div>
    </div>
  );

  return (
    <div className="mc-skew-3d" ref={hostRef}>
      <svg className="cad-callouts" ref={calloutSvgRef} aria-hidden="true" />
      {failed ? <p className="mc-empty">This browser could not draw the 3D view. The 2D view shows the same gearbox.</p> : null}
      {dockSlot ? createPortal(controlsUI, dockSlot) : (
        <div className="gb3d-fallback-dock">{controlsUI}</div>
      )}
    </div>
  );
}
