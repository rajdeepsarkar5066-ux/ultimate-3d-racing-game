import * as THREE from 'three';
import type { CarId } from './types';

import { createCarBadgeTexture, createLicensePlateTexture } from './textures';
import { buildPlayerBike, isBikeId } from './bikes';

export interface VehicleSharedTextures {
  tireTreadMap?: THREE.Texture;
  tireTreadNormal?: THREE.Texture;
  paintNormalMap?: THREE.Texture;
  carbonMap?: THREE.Texture;
  brakeRotorMap?: THREE.Texture;
  headlightPatternMap?: THREE.Texture;
}

export interface PlayerCarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  carId: CarId;
  isBike?: boolean;
  paintMaterial: THREE.MeshPhysicalMaterial;
  stripeMaterial: THREE.MeshStandardMaterial;
  rimMaterial: THREE.MeshStandardMaterial;
  brakeLightMaterial: THREE.MeshStandardMaterial;
  reverseLightMaterial: THREE.MeshStandardMaterial;
  indicatorLeftMaterial: THREE.MeshStandardMaterial;
  indicatorRightMaterial: THREE.MeshStandardMaterial;
  tailHaloMaterial: THREE.MeshBasicMaterial;
  headlightMaterial: THREE.MeshStandardMaterial;
  headlightDrlMaterial: THREE.MeshStandardMaterial;
  headlightSpotLeft: THREE.SpotLight;
  headlightSpotRight: THREE.SpotLight;
  headlightTargetLeft: THREE.Object3D;
  headlightTargetRight: THREE.Object3D;
  headlightTargetBaseX: number;
  headlightTargetBaseY: number;
  headlightTargetBaseZ: number;
  underglowMesh: THREE.Mesh;
  steeringWheel: THREE.Group | null;
  wheels: THREE.Group[];
  frontWheelPivots: THREE.Group[];
  nitroFlames: THREE.Group;
  flameLeft: THREE.Mesh;
  flameRight: THREE.Mesh;
}

export type TrafficKind = 'sedan' | 'suv' | 'coupe' | 'van' | 'bus';

export interface TrafficCarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  detailGroup: THREE.Group;
  kind: TrafficKind;
  wheels: THREE.Object3D[];
  bodyMaterial: THREE.MeshPhysicalMaterial;
  brakeMaterial: THREE.MeshStandardMaterial;
  headlightMaterial: THREE.MeshStandardMaterial;
  indicatorLeftMaterial: THREE.MeshStandardMaterial;
  indicatorRightMaterial: THREE.MeshStandardMaterial;
  halfWidth: number;
  halfLength: number;
}

/**
 * Generates a realistic smooth rounded tire carcass using LatheGeometry
 * with curved sidewalls and subtle shoulder crown (replaces flat cylinders).
 */
function createSmoothTireGeometry(radius: number, width: number, radialSegs = 26): THREE.BufferGeometry {
  const hw = width * 0.5;
  const innerR = radius * 0.68;
  const shoulderR = radius * 0.965;
  const pts = [
    new THREE.Vector2(innerR, -hw * 0.92),
    new THREE.Vector2(radius * 0.83, -hw),
    new THREE.Vector2(radius * 0.92, -hw * 0.97),
    new THREE.Vector2(shoulderR, -hw * 0.92),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius * 1.008, -hw * 0.25),
    new THREE.Vector2(radius * 0.996, 0), // subtle center tread groove
    new THREE.Vector2(radius * 1.008, hw * 0.25),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(shoulderR, hw * 0.92),
    new THREE.Vector2(radius * 0.92, hw * 0.97),
    new THREE.Vector2(radius * 0.83, hw),
    new THREE.Vector2(innerR, hw * 0.92),
    new THREE.Vector2(innerR, -hw * 0.92),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek multi-spoke forged alloy wheel with rounded tire,
 * deep barrel, inner backing plate, slotted brake rotor, painted brake caliper,
 * lug bolts, and center-lock cap.
 */
function createWheel(
  radius: number,
  width: number,
  rimMat: THREE.MeshStandardMaterial,
  caliperColor: number,
  spokes = 5,
  shared?: VehicleSharedTextures,
): THREE.Group {
  const wheel = new THREE.Group();

  const tireMat = new THREE.MeshStandardMaterial({
    color: shared?.tireTreadMap ? 0xffffff : 0x15171c,
    map: shared?.tireTreadMap,
    normalMap: shared?.tireTreadNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughness: 0.9,
    metalness: 0.04,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x161b24,
    roughness: 0.34,
    metalness: 0.82,
  });
  const backingMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e14,
    roughness: 0.92,
    metalness: 0.15,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: shared?.brakeRotorMap ? 0xd8e0eb : 0x8994a6,
    map: shared?.brakeRotorMap,
    roughness: 0.28,
    metalness: 0.9,
  });
  const caliperMat = new THREE.MeshPhysicalMaterial({
    color: caliperColor,
    roughness: 0.22,
    metalness: 0.38,
    clearcoat: 0.88,
    clearcoatRoughness: 0.07,
  });

  // Smooth rounded low-profile tire with tread pattern & rain grooves
  const tire = new THREE.Mesh(createSmoothTireGeometry(radius, width, 28), tireMat);
  tire.castShadow = true;
  wheel.add(tire);

  // Inner dark alloy rim barrel
  const barrelGeo = new THREE.CylinderGeometry(radius * 0.69, radius * 0.69, width * 0.88, 24, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(barrelGeo, barrelMat));

  // Opaque inner backing disc so light doesn't leak awkwardly through the wheel well
  const backGeo = new THREE.CylinderGeometry(radius * 0.67, radius * 0.67, 0.04, 18);
  backGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(backGeo, backingMat));

  // Brushed outer rim lip rings
  const lipGeo = new THREE.TorusGeometry(radius * 0.685, radius * 0.048, 10, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lipOuter = new THREE.Mesh(lipGeo, rimMat);
  lipOuter.position.x = width * 0.44;
  wheel.add(lipOuter);
  const lipInner = new THREE.Mesh(lipGeo, rimMat);
  lipInner.position.x = -width * 0.44;
  wheel.add(lipInner);

  // Drilled & slotted ventilated brake disc rotor (faces mapped with rotor texture)
  const rotorGeo = new THREE.CylinderGeometry(radius * 0.565, radius * 0.565, width * 0.14, 22);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  wheel.add(rotor);

  // Sculpted multi-piston brake caliper + bridge tucked over the rotor
  const calGeo = new THREE.CapsuleGeometry(radius * 0.135, radius * 0.28, 6, 10);
  const cal = new THREE.Mesh(calGeo, caliperMat);
  cal.position.set(width * 0.15, radius * 0.23, -radius * 0.37);
  cal.rotation.x = 0.54;
  wheel.add(cal);
  const calBridge = new THREE.Mesh(new THREE.BoxGeometry(width * 0.28, radius * 0.14, radius * 0.18), caliperMat);
  calBridge.position.set(0, radius * 0.26, -radius * 0.43);
  calBridge.rotation.x = 0.54;
  wheel.add(calBridge);

  // Split Y-spoke forged rim pattern
  const spokeGeo = new THREE.BoxGeometry(0.036, radius * 0.66, radius * 0.064);
  for (let i = 0; i < spokes; i++) {
    const baseAngle = (i * Math.PI * 2) / spokes;
    for (const sOff of [-0.14, 0.14]) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      const a = baseAngle + sOff;
      spoke.position.set(
        width * 0.41,
        Math.cos(a) * radius * 0.34,
        Math.sin(a) * radius * 0.34,
      );
      spoke.rotation.x = a - Math.PI * 0.5 + (sOff > 0 ? -0.18 : 0.18);
      wheel.add(spoke);

      const spokeIn = spoke.clone();
      spokeIn.position.x = -width * 0.41;
      wheel.add(spokeIn);
    }
  }

  // Machined center-lock hub cap + 5 recessed lug bolts
  const hubGeo = new THREE.CylinderGeometry(radius * 0.16, radius * 0.19, width * 0.94, 16);
  hubGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(hubGeo, rimMat));

  const boltGeo = new THREE.CylinderGeometry(radius * 0.032, radius * 0.032, width * 0.98, 8);
  boltGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const bolt = new THREE.Mesh(boltGeo, backingMat);
    bolt.position.set(0, Math.cos(a) * radius * 0.24, Math.sin(a) * radius * 0.24);
    wheel.add(bolt);
  }

  return wheel;
}

/**
 * Helper to create a smooth sculpted curved automotive chassis hull along X/Y/Z
 * with smooth longitudinal taper, rounded fenders, and subtle waist pinch so cars
 * look like sculpted modern 3D models rather than flat extruded slabs.
 */
function createSculptedBodyGeometry(
  profilePoints: Array<[number, number]>,
  widthHalf: number,
  options: {
    bevelThickness?: number;
    bevelSize?: number;
    bevelSegments?: number;
    curveSegments?: number;
    noseTaper?: number;
    tailTaper?: number;
    crownLift?: number;
  } = {},
): THREE.BufferGeometry {
  const {
    bevelThickness = 0.2,
    bevelSize = 0.11,
    bevelSegments = 6,
    curveSegments = 16,
    noseTaper = 0.86,
    tailTaper = 0.92,
    crownLift = 0.055,
  } = options;

  const shape = new THREE.Shape();
  shape.moveTo(profilePoints[0][0], profilePoints[0][1]);
  for (let i = 1; i < profilePoints.length; i++) {
    const prev = profilePoints[i - 1];
    const curr = profilePoints[i];
    const next = profilePoints[(i + 1) % profilePoints.length];
    const cx = curr[0];
    const cy = curr[1];
    const ex = THREE.MathUtils.lerp(cx, next[0], 0.5);
    const ey = THREE.MathUtils.lerp(cy, next[1], 0.5);
    if (i === 1) {
      shape.lineTo(THREE.MathUtils.lerp(prev[0], cx, 0.5), THREE.MathUtils.lerp(prev[1], cy, 0.5));
    }
    shape.quadraticCurveTo(cx, cy, ex, ey);
  }
  shape.closePath();

  const innerDepth = Math.max(0.2, widthHalf * 2 - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments,
  });

  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI / 2);

  // Sculpt longitudinal aerodynamic pinch, door cove waist, rear haunch swell & tumblehome
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uvs = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);

    const zNorm = THREE.MathUtils.clamp(z / 2.25, -1, 1); // -1 = nose, +1 = tail
    // Smooth nose/tail planform rounding
    let widthScale = 1.0;
    if (zNorm < -0.52) {
      const t = (-zNorm - 0.52) / 0.48;
      widthScale = THREE.MathUtils.lerp(1.0, noseTaper, t * t);
    } else if (zNorm > 0.58) {
      const t = (zNorm - 0.58) / 0.42;
      widthScale = THREE.MathUtils.lerp(1.0, tailTaper, t * t);
    } else {
      // Subtle sculpted door cove between axles + muscular rear fender haunch flare
      const cove = Math.exp(-Math.pow((zNorm + 0.04) / 0.34, 2)) * Math.exp(-Math.pow((y - 0.58) / 0.24, 2));
      widthScale -= cove * 0.032;
      const haunch = Math.exp(-Math.pow((zNorm - 0.56) / 0.26, 2));
      widthScale += haunch * 0.025;
    }

    // Subtle muscular tumblehome (upper shoulder narrows gracefully toward cabin)
    const hNorm = THREE.MathUtils.clamp((y - 0.35) / 0.75, 0, 1);
    const tumblehome = 1.0 - hNorm * hNorm * 0.088;

    // Gentle fender crown arch across center width
    const xRatio = Math.min(1, Math.abs(x) / Math.max(0.01, widthHalf));
    if (y > 0.55) {
      y += (1 - xRatio * xRatio) * crownLift;
    }

    x *= widthScale * tumblehome;
    pos.setXYZ(i, x, y, z);

    // Normalize UVs cleanly for uniform metallic flake normal map tiling
    if (uvs) {
      uvs.setXY(i, (z + x * 0.65) * 0.45, (y + Math.abs(x) * 0.35) * 0.45);
    }
  }
  if (uvs) uvs.needsUpdate = true;

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a lightweight detailed interior cabin (dashboard, digital cluster,
 * twin bolstered sport seats, center console, rearview mirror & rotating steering wheel)
 * visible through translucent dark-tinted automotive glass.
 */
function createInteriorCabin(
  baseY: number,
  cabinZ: number,
  widthScale: number,
  accentHex: number,
  isTruck = false,
): { group: THREE.Group; steeringWheel: THREE.Group } {
  const group = new THREE.Group();
  const interiorDark = new THREE.MeshStandardMaterial({
    color: 0x11141a,
    roughness: 0.92,
    metalness: 0.04,
  });
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x181c24,
    roughness: 0.72,
    metalness: 0.14,
  });
  const seatStitchMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.65,
    metalness: 0.12,
  });
  const clusterMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
  });

  // Floor tub + center console tunnel
  const console = new THREE.Mesh(new THREE.BoxGeometry(0.24 * widthScale, 0.24, 1.35), dashMat);
  console.position.set(0, baseY + 0.05, cabinZ + 0.05);
  group.add(console);

  // Sculpted dashboard & instrument binnacle cowl
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.36 * widthScale, 0.2, 0.36), dashMat);
  dash.position.set(0, baseY + 0.21, cabinZ - 0.56);
  dash.rotation.x = 0.12;
  group.add(dash);

  // Glowing digital cockpit cluster & central infotainment screen
  const cluster = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.075, 0.025), clusterMat);
  cluster.position.set(-0.34 * widthScale, baseY + 0.24, cabinZ - 0.38);
  cluster.rotation.x = -0.22;
  const centerScreen = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.025), clusterMat);
  centerScreen.position.set(0.0, baseY + 0.22, cabinZ - 0.39);
  centerScreen.rotation.x = -0.18;
  group.add(cluster, centerScreen);

  // Flat-bottom sport steering wheel on driver's left side (animated during steering!)
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.34 * widthScale, baseY + 0.23, cabinZ - 0.24);
  steeringWheel.rotation.x = 0.34;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.017, 6, 16), interiorDark);
  const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.02), dashMat);
  const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.11, 0.02), dashMat);
  spokeV.position.y = -0.05;
  const topMark = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.032, 0.028), seatStitchMat);
  topMark.position.y = 0.112;
  steeringWheel.add(rim, spokeH, spokeV, topMark);
  group.add(steeringWheel);

  // Twin bolstered racing bucket seats + headrests
  const seatGeo = new THREE.BoxGeometry(0.42 * widthScale, 0.44, 0.11);
  const bolsterGeo = new THREE.BoxGeometry(0.08, 0.38, 0.15);
  const headRestGeo = new THREE.BoxGeometry(0.2 * widthScale, 0.15, 0.09);
  for (const side of [-1, 1]) {
    const sx = side * 0.35 * widthScale;
    const back = new THREE.Mesh(seatGeo, interiorDark);
    back.position.set(sx, baseY + 0.18, cabinZ + (isTruck ? 0.14 : 0.24));
    back.rotation.x = -0.22;
    const hr = new THREE.Mesh(headRestGeo, interiorDark);
    hr.position.set(sx, baseY + 0.44, cabinZ + (isTruck ? 0.18 : 0.29));
    const bolL = new THREE.Mesh(bolsterGeo, seatStitchMat);
    bolL.position.set(sx - 0.18 * widthScale, baseY + 0.14, cabinZ + (isTruck ? 0.11 : 0.2));
    bolL.rotation.x = -0.22;
    const bolR = bolL.clone();
    bolR.position.x = sx + 0.18 * widthScale;
    group.add(back, hr, bolL, bolR);
  }

  // Interior rearview mirror at top windshield edge
  const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.04), interiorDark);
  rvMirror.position.set(0, baseY + (isTruck ? 0.56 : 0.41), cabinZ - 0.44);
  group.add(rvMirror);

  return { group, steeringWheel };
}

/**
 * Creates a smooth curved wheel-arch haunch flare.
 */
function createFenderArch(radius: number, width: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.TorusGeometry(radius, width, 10, 20, Math.PI * 1.08);
  geo.rotateY(Math.PI / 2);
  geo.rotateX(-0.04);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds an aerodynamic sculpted wing mirror on a stalk.
 */
function createWingMirror(side: -1 | 1, bodyMat: THREE.Material, carbonMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.08), carbonMat);
  stalk.position.set(side * 0.07, -0.02, 0.02);
  stalk.rotation.z = side * 0.35;
  g.add(stalk);

  const housingGeo = new THREE.SphereGeometry(0.115, 14, 10);
  housingGeo.scale(1.38, 0.62, 0.92);
  const housing = new THREE.Mesh(housingGeo, bodyMat);
  housing.position.set(side * 0.16, 0.02, -0.01);
  housing.castShadow = true;
  g.add(housing);
  return g;
}

export function buildPlayerCar(
  carId: CarId,
  paintHex: number,
  stripeHex: number,
  rimHex: number,
  underglowHex: number,
  shadowTexture: THREE.Texture,
  _isSoftwareGl: boolean,
  shared?: VehicleSharedTextures,
): PlayerCarRig {
  if (isBikeId(carId)) {
    return buildPlayerBike(carId, paintHex, stripeHex, rimHex, underglowHex, shadowTexture, shared);
  }
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: 0.72,
    roughness: 0.17,
    normalMap: shared?.paintNormalMap,
    normalScale: new THREE.Vector2(0.08, 0.08),
    clearcoat: 1.0,
    clearcoatRoughness: 0.048,
    envMapIntensity: 1.45,
  });

  const stripeMaterial = new THREE.MeshPhysicalMaterial({
    color: stripeHex,
    metalness: 0.44,
    roughness: 0.2,
    clearcoat: 0.88,
    clearcoatRoughness: 0.07,
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: rimHex,
    roughness: 0.16,
    metalness: 0.95,
    envMapIntensity: 1.48,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: shared?.carbonMap ? 0xffffff : 0x15181e,
    map: shared?.carbonMap,
    metalness: 0.42,
    roughness: 0.36,
    envMapIntensity: 1.08,
  });

  // Translucent dark-tinted automotive glass (fast on Android & reveals interior dashboard/seats!)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x050b16,
    metalness: 0.34,
    roughness: 0.025,
    clearcoat: 1.0,
    clearcoatRoughness: 0.018,
    envMapIntensity: 1.9,
    transparent: true,
    opacity: 0.68,
    depthWrite: true,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xeaf0f6,
    metalness: 0.96,
    roughness: 0.08,
    envMapIntensity: 1.5,
  });

  const burntTiMat = new THREE.MeshStandardMaterial({
    color: 0x6788c8,
    metalness: 0.94,
    roughness: 0.14,
    envMapIntensity: 1.45,
  });

  const smokedLensMat = new THREE.MeshPhysicalMaterial({
    color: 0x14080a,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const brakeLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xff2233,
    emissive: 0xff1e2d,
    emissiveIntensity: 1.55,
    roughness: 0.16,
    metalness: 0.12,
  });

  const reverseLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xeef6ff,
    emissive: 0xdbeeff,
    emissiveIntensity: 0.12,
    roughness: 0.16,
    metalness: 0.1,
  });

  const indicatorLeftMaterial = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xff8c00,
    emissiveIntensity: 0.14,
    roughness: 0.18,
  });

  const indicatorRightMaterial = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xff8c00,
    emissiveIntensity: 0.14,
    roughness: 0.18,
  });

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: 0xeef5ff,
    emissive: 0xeaf4ff,
    emissiveIntensity: 0.45,
    roughness: 0.08,
    metalness: 0.12,
  });

  const headlightDrlMaterial = new THREE.MeshStandardMaterial({
    color: 0xf4f9ff,
    emissive: 0xeef6ff,
    emissiveIntensity: 0.65,
    roughness: 0.12,
    metalness: 0.08,
  });

  const headlightHousingMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f16,
    metalness: 0.68,
    roughness: 0.24,
  });

  const headlightLensGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xeaf4ff,
    metalness: 0.08,
    roughness: 0.03,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const projectorDomeMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeeff,
    metalness: 0.25,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  const seamMat = new THREE.MeshBasicMaterial({
    color: 0x090b10,
    transparent: true,
    opacity: 0.65,
  });

  // Dual-layer grounded ambient occlusion contact shadow (soft penumbra + tight dark underbody core)
  const shadowGeo = new THREE.PlaneGeometry(3.6, 6.25);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowPlane = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  const coreShadowGeo = new THREE.PlaneGeometry(2.55, 4.9);
  coreShadowGeo.rotateX(-Math.PI / 2);
  const coreShadow = new THREE.Mesh(
    coreShadowGeo,
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  coreShadow.position.y = 0.032;
  root.add(coreShadow);

  // Selectable neon underglow
  const underglowGeo = new THREE.PlaneGeometry(2.7, 5.0);
  underglowGeo.rotateX(-Math.PI / 2);
  const underglowMesh = new THREE.Mesh(
    underglowGeo,
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      color: underglowHex || 0xf59e0b,
      transparent: true,
      opacity: underglowHex ? 0.58 : 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  underglowMesh.position.y = 0.045;
  underglowMesh.visible = underglowHex !== 0;
  root.add(underglowMesh);

  let exhaustOffsetX = 0.44;
  let exhaustZ = 2.24;
  let spokes = 5;
  let wheelBaseZ = { front: -1.38, rear: 1.3 };
  let mirrorPos = { x: 0.96, y: 0.89, z: -0.52 };
  let headY = 0.56;
  let tailY = 0.72;
  let noseZ = -2.18;
  let frontWheelSpec = { x: 1.04, r: 0.38, w: 0.32 };
  let rearWheelSpec = { x: 1.08, r: 0.4, w: 0.38 };
  let skipSideFenders = false;

  if (carId === 'vipera') {
    // VIPERA V8: sculpted widebody muscle GT with flowing fastback roofline
    spokes = 6;
    const hullGeo = createSculptedBodyGeometry(
      [
        [-2.24, 0.24],
        [-1.35, 0.24],
        [1.25, 0.24],
        [2.18, 0.26],
        [2.28, 0.52],
        [2.14, 0.82],
        [1.15, 0.92],
        [0.15, 0.9],
        [-1.08, 0.9],
        [-2.06, 0.82],
        [-2.26, 0.56],
      ],
      1.08,
      { bevelThickness: 0.22, bevelSize: 0.11, noseTaper: 0.88, tailTaper: 0.94, crownLift: 0.075 },
    );
    const hull = new THREE.Mesh(hullGeo, paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    // Smooth curved fastback glass canopy
    const cabinGeo = createSculptedBodyGeometry(
      [
        [-1.04, 0.84],
        [1.28, 0.82],
        [0.92, 1.18],
        [0.24, 1.36],
        [-0.36, 1.35],
        [-0.78, 1.16],
      ],
      0.84,
      { bevelThickness: 0.18, bevelSize: 0.06, noseTaper: 0.9, tailTaper: 0.88, crownLift: 0.05 },
    );
    const cabin = new THREE.Mesh(cabinGeo, glassMat);
    cabin.position.z = 0.2;
    cabin.castShadow = true;
    bodyGroup.add(cabin);

    // Painted sculpted roof shell cap over canopy
    const roofGeo = createSculptedBodyGeometry(
      [
        [-0.45, 1.31],
        [0.48, 1.29],
        [0.12, 1.4],
        [-0.25, 1.4],
      ],
      0.74,
      { bevelThickness: 0.12, bevelSize: 0.035, noseTaper: 0.92, tailTaper: 0.92, crownLift: 0.035 },
    );
    const roof = new THREE.Mesh(roofGeo, paintMaterial);
    roof.position.z = 0.2;
    bodyGroup.add(roof);

    // Twin racing stripes contoured over hood & trunk
    const sGeo = new THREE.BoxGeometry(0.22, 0.025, 4.3);
    const sL = new THREE.Mesh(sGeo, stripeMaterial);
    sL.position.set(-0.22, 0.955, 0.0);
    const sR = new THREE.Mesh(sGeo, stripeMaterial);
    sR.position.set(0.22, 0.955, 0.0);
    bodyGroup.add(sL, sR);

    // Sculpted power-bulge hood scoop
    const scoopGeo = createSculptedBodyGeometry(
      [
        [-0.54, 0.9],
        [0.52, 0.9],
        [0.36, 1.07],
        [-0.48, 1.05],
      ],
      0.38,
      { bevelThickness: 0.09, bevelSize: 0.04, crownLift: 0.025 },
    );
    const scoop = new THREE.Mesh(scoopGeo, carbonMat);
    scoop.position.set(0, 0.01, -1.16);
    bodyGroup.add(scoop);

    // Curved ducktail spoiler
    const duckGeo = new THREE.CylinderGeometry(0.11, 0.14, 2.02, 14);
    duckGeo.rotateZ(Math.PI / 2);
    duckGeo.scale(1, 1.45, 0.6);
    const duck = new THREE.Mesh(duckGeo, carbonMat);
    duck.position.set(0, 1.01, 2.15);
    duck.rotation.x = -0.35;
    bodyGroup.add(duck);

    // Sculpted front chin splitter
    const lipGeo = new THREE.BoxGeometry(2.14, 0.08, 0.42);
    const lip = new THREE.Mesh(lipGeo, carbonMat);
    lip.position.set(0, 0.24, -2.14);
    bodyGroup.add(lip);

    exhaustOffsetX = 0.64;
    exhaustZ = 2.26;
    mirrorPos = { x: 0.98, y: 0.91, z: -0.45 };
    headY = 0.61;
    tailY = 0.72;
    noseZ = -2.2;
  } else if (carId === 'stratos') {
    // STRATOS RS: smooth sculpted widebody AWD rally coupe/hatch
    spokes = 6;
    const hullGeo = createSculptedBodyGeometry(
      [
        [-2.05, 0.24],
        [1.98, 0.24],
        [2.12, 0.56],
        [1.86, 0.86],
        [0.95, 0.92],
        [-1.08, 0.94],
        [-1.96, 0.84],
        [-2.1, 0.54],
      ],
      1.04,
      { bevelThickness: 0.22, bevelSize: 0.1, noseTaper: 0.86, tailTaper: 0.93, crownLift: 0.065 },
    );
    const hull = new THREE.Mesh(hullGeo, paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    // Smooth curved rally glasshouse
    const cabGeo = createSculptedBodyGeometry(
      [
        [-1.02, 0.86],
        [1.36, 0.86],
        [1.08, 1.38],
        [0.25, 1.46],
        [-0.36, 1.45],
        [-0.86, 1.2],
      ],
      0.86,
      { bevelThickness: 0.17, bevelSize: 0.055, noseTaper: 0.91, tailTaper: 0.9, crownLift: 0.045 },
    );
    const cab = new THREE.Mesh(cabGeo, glassMat);
    cab.position.z = 0.28;
    cab.castShadow = true;
    bodyGroup.add(cab);

    const roofGeo = createSculptedBodyGeometry(
      [
        [-0.45, 1.4],
        [0.96, 1.39],
        [0.52, 1.49],
        [-0.25, 1.49],
      ],
      0.78,
      { bevelThickness: 0.11, bevelSize: 0.03, crownLift: 0.03 },
    );
    const roof = new THREE.Mesh(roofGeo, stripeMaterial);
    roof.position.z = 0.28;
    bodyGroup.add(roof);

    // Rounded aerodynamic roof intake scoop
    const scoopGeo = new THREE.CapsuleGeometry(0.14, 0.42, 6, 12);
    scoopGeo.rotateX(Math.PI / 2);
    const roofScoop = new THREE.Mesh(scoopGeo, carbonMat);
    roofScoop.scale.set(1.3, 0.65, 1);
    roofScoop.position.set(0, 1.54, -0.14);
    bodyGroup.add(roofScoop);

    // Tall WRC airfoil rear wing
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.065, 0.44), paintMaterial);
    wingBlade.position.set(0, 1.48, 1.88);
    wingBlade.rotation.x = 0.12;
    wingBlade.castShadow = true;
    bodyGroup.add(wingBlade);
    const strutGeo = new THREE.BoxGeometry(0.06, 0.56, 0.42);
    const sL = new THREE.Mesh(strutGeo, carbonMat);
    sL.position.set(-0.96, 1.22, 1.88);
    const sR = new THREE.Mesh(strutGeo, carbonMat);
    sR.position.set(0.96, 1.22, 1.88);
    bodyGroup.add(sL, sR);

    // Rally quad projector fog lamp bar
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.96, 6, 10), carbonMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.58, -2.14);
    bodyGroup.add(bar);
    for (let i = -1.5; i <= 1.5; i += 1) {
      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.1, 14), headlightMaterial);
      fog.rotation.x = Math.PI / 2;
      fog.position.set(i * 0.27, 0.58, -2.2);
      bodyGroup.add(fog);
    }

    exhaustOffsetX = 0.4;
    exhaustZ = 2.1;
    wheelBaseZ = { front: -1.32, rear: 1.24 };
    mirrorPos = { x: 0.96, y: 0.92, z: -0.45 };
    headY = 0.63;
    tailY = 0.72;
    noseZ = -2.06;
  } else if (carId === 'komet') {
    // KOMET X: ultra-low sculpted Le Mans hypercar prototype
    spokes = 7;
    const hullGeo = createSculptedBodyGeometry(
      [
        [-2.32, 0.18],
        [2.24, 0.18],
        [2.38, 0.36],
        [1.96, 0.66],
        [0.92, 0.78],
        [-0.86, 0.86],
        [-2.08, 0.7],
        [-2.36, 0.4],
      ],
      1.1,
      { bevelThickness: 0.24, bevelSize: 0.12, noseTaper: 0.76, tailTaper: 0.9, crownLift: 0.08 },
    );
    const hull = new THREE.Mesh(hullGeo, paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    // Sleek fighter-jet teardrop canopy bubble
    const canopyGeo = new THREE.SphereGeometry(0.76, 24, 18);
    canopyGeo.scale(1.06, 0.6, 1.98);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(0, 0.82, -0.02);
    canopy.castShadow = true;
    bodyGroup.add(canopy);

    // Roof airbox snorkel + LMP1 dorsal shark fin
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0.88);
    finShape.lineTo(1.58, 0.76);
    finShape.lineTo(1.75, 1.18);
    finShape.quadraticCurveTo(0.75, 1.24, 0.12, 1.14);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    finGeo.translate(0, 0, -0.025);
    finGeo.rotateY(-Math.PI / 2);
    const fin = new THREE.Mesh(finGeo, stripeMaterial);
    fin.position.z = 0.28;
    bodyGroup.add(fin);

    // Swept dual-element hypercar rear wing
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.055, 0.46), carbonMat);
    wing.position.set(0, 1.24, 2.08);
    wing.rotation.x = 0.16;
    wing.castShadow = true;
    bodyGroup.add(wing);
    const endL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.56), stripeMaterial);
    endL.position.set(-1.14, 1.18, 2.08);
    const endR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.56), stripeMaterial);
    endR.position.set(1.14, 1.18, 2.08);
    bodyGroup.add(endL, endR);

    // Ground-effect carbon splitter blade
    const frontBlade = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.055, 0.52), carbonMat);
    frontBlade.position.set(0, 0.18, -2.26);
    bodyGroup.add(frontBlade);

    exhaustOffsetX = 0.26;
    exhaustZ = 2.3;
    mirrorPos = { x: 0.96, y: 0.84, z: -0.52 };
    headY = 0.5;
    tailY = 0.62;
    noseZ = -2.28;
  } else if (carId === 'monza') {
    // MONZA F1: sleek open-wheel formula coastal racer with halo, sidepods & DRS rear wing
    spokes = 8;
    skipSideFenders = true;
    const noseHullGeo = createSculptedBodyGeometry(
      [
        [-2.42, 0.26],
        [-0.3, 0.16],
        [2.12, 0.16],
        [2.22, 0.44],
        [1.45, 0.78],
        [0.42, 0.94],
        [-0.68, 0.74],
        [-1.85, 0.52],
        [-2.48, 0.36],
      ],
      0.34,
      { bevelThickness: 0.14, bevelSize: 0.06, noseTaper: 0.46, tailTaper: 0.72, crownLift: 0.08 },
    );
    const monocoque = new THREE.Mesh(noseHullGeo, paintMaterial);
    monocoque.castShadow = true;
    monocoque.receiveShadow = true;
    bodyGroup.add(monocoque);

    // Sculpted sidepods flanking the narrow tub
    const podGeo = createSculptedBodyGeometry(
      [
        [-0.56, 0.19],
        [1.38, 0.19],
        [1.44, 0.36],
        [0.86, 0.58],
        [-0.34, 0.62],
        [-0.62, 0.48],
      ],
      0.34,
      { bevelThickness: 0.12, bevelSize: 0.06, noseTaper: 0.85, tailTaper: 0.52, crownLift: 0.04 },
    );
    const podL = new THREE.Mesh(podGeo, paintMaterial);
    podL.position.set(-0.68, 0, 0.22);
    const podR = new THREE.Mesh(podGeo, paintMaterial);
    podR.position.set(0.68, 0, 0.22);
    podL.castShadow = true;
    podR.castShadow = true;
    bodyGroup.add(podL, podR);

    // Dark sidepod radiator inlets
    const inletGeo = new THREE.BoxGeometry(0.46, 0.26, 0.1);
    const inL = new THREE.Mesh(inletGeo, carbonMat);
    inL.position.set(-0.68, 0.44, -0.34);
    const inR = new THREE.Mesh(inletGeo, carbonMat);
    inR.position.set(0.68, 0.44, -0.34);
    bodyGroup.add(inL, inR);

    // Flat carbon floor plank
    const floorPlank = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.05, 2.95), carbonMat);
    floorPlank.position.set(0, 0.16, 0.32);
    bodyGroup.add(floorPlank);

    // Exposed cockpit helmet dome + Formula Halo safety hoop
    const cockpitRecess = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.92), carbonMat);
    cockpitRecess.position.set(0, 0.72, 0.05);
    bodyGroup.add(cockpitRecess);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.21, 16, 12),
      stripeMaterial,
    );
    helmet.position.set(0, 0.84, 0.14);
    helmet.scale.set(0.95, 0.88, 1.15);
    bodyGroup.add(helmet);

    const haloGeo = new THREE.TorusGeometry(0.32, 0.032, 8, 22, Math.PI);
    haloGeo.rotateX(Math.PI / 2);
    const halo = new THREE.Mesh(haloGeo, carbonMat);
    halo.position.set(0, 0.88, 0.12);
    const haloStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.34, 8), carbonMat);
    haloStrut.position.set(0, 0.76, -0.2);
    haloStrut.rotation.x = 0.5;
    bodyGroup.add(halo, haloStrut);

    // Airbox roll-hoop + shark fin engine cover
    const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.38), carbonMat);
    airbox.position.set(0, 1.0, 0.58);
    bodyGroup.add(airbox);
    const f1FinShape = new THREE.Shape();
    f1FinShape.moveTo(0.45, 0.82);
    f1FinShape.lineTo(1.88, 0.54);
    f1FinShape.lineTo(1.92, 0.96);
    f1FinShape.lineTo(0.68, 1.1);
    f1FinShape.closePath();
    const f1FinGeo = new THREE.ExtrudeGeometry(f1FinShape, { depth: 0.035, bevelEnabled: false });
    f1FinGeo.translate(0, 0, -0.0175);
    f1FinGeo.rotateY(-Math.PI / 2);
    bodyGroup.add(new THREE.Mesh(f1FinGeo, stripeMaterial));

    // Wide multi-element front Formula wing with endplates
    const fWingMain = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.05, 0.42), carbonMat);
    fWingMain.position.set(0, 0.2, -2.28);
    const fWingFlap = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.045, 0.22), paintMaterial);
    fWingFlap.position.set(0, 0.28, -2.14);
    fWingFlap.rotation.x = 0.25;
    const fEndL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.26, 0.58), paintMaterial);
    fEndL.position.set(-1.22, 0.27, -2.22);
    const fEndR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.26, 0.58), paintMaterial);
    fEndR.position.set(1.22, 0.27, -2.22);
    bodyGroup.add(fWingMain, fWingFlap, fEndL, fEndR);

    // Tall swept DRS rear wing with twin pylons
    const rWingMain = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.06, 0.36), carbonMat);
    rWingMain.position.set(0, 1.24, 2.02);
    rWingMain.rotation.x = 0.12;
    const rWingDrs = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.045, 0.18), stripeMaterial);
    rWingDrs.position.set(0, 1.38, 2.12);
    rWingDrs.rotation.x = 0.28;
    const rEndL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.58, 0.52), paintMaterial);
    rEndL.position.set(-0.89, 1.15, 2.04);
    const rEndR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.58, 0.52), paintMaterial);
    rEndR.position.set(0.89, 1.15, 2.04);
    const rPylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.22), carbonMat);
    rPylon.position.set(0, 0.96, 1.98);
    bodyGroup.add(rWingMain, rWingDrs, rEndL, rEndR, rPylon);

    // Carbon suspension wishbone arms connecting monocoque to open wheels
    const armGeo = new THREE.BoxGeometry(2.14, 0.045, 0.14);
    const armF = new THREE.Mesh(armGeo, carbonMat);
    armF.position.set(0, 0.36, -1.56);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.16), carbonMat);
    armR.position.set(0, 0.38, 1.38);
    bodyGroup.add(armF, armR);

    exhaustOffsetX = 0.14;
    exhaustZ = 2.24;
    wheelBaseZ = { front: -1.56, rear: 1.38 };
    frontWheelSpec = { x: 1.14, r: 0.39, w: 0.38 };
    rearWheelSpec = { x: 1.18, r: 0.42, w: 0.48 };
    mirrorPos = { x: 0.72, y: 0.72, z: -0.45 };
    headY = 0.42;
    tailY = 0.46;
    noseZ = -2.1;
  } else if (carId === 'ronin') {
    // RONIN GT-R: iconic widebody JDM street drift coupe with high twin-deck wing & quad round lamps
    spokes = 6;
    const hullGeo = createSculptedBodyGeometry(
      [
        [-2.18, 0.22],
        [2.14, 0.22],
        [2.24, 0.48],
        [2.16, 0.84],
        [1.16, 0.92],
        [-1.08, 0.92],
        [-2.1, 0.8],
        [-2.24, 0.48],
      ],
      1.06,
      { bevelThickness: 0.2, bevelSize: 0.095, noseTaper: 0.9, tailTaper: 0.95, crownLift: 0.055 },
    );
    const hull = new THREE.Mesh(hullGeo, paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    // Classic angled boxy JDM greenhouse
    const cabGeo = createSculptedBodyGeometry(
      [
        [-1.02, 0.88],
        [1.16, 0.86],
        [0.82, 1.34],
        [0.14, 1.38],
        [-0.4, 1.37],
        [-0.78, 1.16],
      ],
      0.86,
      { bevelThickness: 0.14, bevelSize: 0.05, noseTaper: 0.93, tailTaper: 0.92, crownLift: 0.03 },
    );
    const cab = new THREE.Mesh(cabGeo, glassMat);
    cab.position.z = 0.16;
    cab.castShadow = true;
    bodyGroup.add(cab);

    const roofGeo = createSculptedBodyGeometry(
      [
        [-0.42, 1.34],
        [0.74, 1.32],
        [0.36, 1.4],
        [-0.24, 1.4],
      ],
      0.78,
      { bevelThickness: 0.08, bevelSize: 0.025, crownLift: 0.02 },
    );
    const roof = new THREE.Mesh(roofGeo, carbonMat);
    roof.position.z = 0.16;
    bodyGroup.add(roof);

    // Carbon vented hood + intercooler mouth & front canards
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.03, 1.24), carbonMat);
    hood.position.set(0, 0.9, -1.24);
    hood.rotation.x = -0.07;
    bodyGroup.add(hood);

    const intercooler = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.22, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x9aa6b5, metalness: 0.85, roughness: 0.25 }),
    );
    intercooler.position.set(0, 0.34, -2.2);
    bodyGroup.add(intercooler);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.055, 0.44), carbonMat);
    splitter.position.set(0, 0.2, -2.14);
    bodyGroup.add(splitter);

    // Signature high GT drift wing
    const wBlade = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.05, 0.38), carbonMat);
    wBlade.position.set(0, 1.42, 2.02);
    wBlade.rotation.x = 0.15;
    wBlade.castShadow = true;
    bodyGroup.add(wBlade);
    const wPylonL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 0.2), carbonMat);
    wPylonL.position.set(-0.62, 1.14, 1.98);
    wPylonL.rotation.x = -0.18;
    const wPylonR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 0.2), carbonMat);
    wPylonR.position.set(0.62, 1.14, 1.98);
    wPylonR.rotation.x = -0.18;
    const wEndL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.28, 0.46), stripeMaterial);
    wEndL.position.set(-1.1, 1.38, 2.02);
    const wEndR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.28, 0.46), stripeMaterial);
    wEndR.position.set(1.1, 1.38, 2.02);
    bodyGroup.add(wPylonL, wPylonR, wEndL, wEndR);

    // Classic JDM quad round taillight rings
    const ringGeo = new THREE.TorusGeometry(0.095, 0.024, 8, 18);
    for (const rx of [-0.74, -0.5, 0.5, 0.74]) {
      const ring = new THREE.Mesh(ringGeo, brakeLightMaterial);
      ring.position.set(rx, 0.72, 2.25);
      bodyGroup.add(ring);
    }

    exhaustOffsetX = 0.6;
    exhaustZ = 2.24;
    mirrorPos = { x: 0.98, y: 0.9, z: -0.45 };
    headY = 0.6;
    tailY = 0.72;
    noseZ = -2.18;
  } else if (carId === 'zenith') {
    // ZENITH EV: futuristic smooth glass-teardrop electric hyper-coupe
    spokes = 10;
    const hullGeo = createSculptedBodyGeometry(
      [
        [-2.24, 0.24],
        [2.2, 0.24],
        [2.32, 0.54],
        [2.08, 0.84],
        [1.12, 0.92],
        [-0.95, 0.9],
        [-2.08, 0.78],
        [-2.28, 0.48],
      ],
      1.04,
      { bevelThickness: 0.26, bevelSize: 0.12, noseTaper: 0.84, tailTaper: 0.86, crownLift: 0.09 },
    );
    const hull = new THREE.Mesh(hullGeo, paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    // Full-sweep glass teardrop canopy flowing cleanly to rear deck
    const canopyGeo = createSculptedBodyGeometry(
      [
        [-1.18, 0.82],
        [1.62, 0.8],
        [0.88, 1.24],
        [0.12, 1.38],
        [-0.48, 1.34],
        [-0.96, 1.08],
      ],
      0.86,
      { bevelThickness: 0.22, bevelSize: 0.065, noseTaper: 0.88, tailTaper: 0.8, crownLift: 0.06 },
    );
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.z = 0.12;
    canopy.castShadow = true;
    bodyGroup.add(canopy);

    // Razor full-width futuristic cyan LED front light blade
    const evFrontBarMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    const frontLightBar = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.045, 0.06), evFrontBarMat);
    frontLightBar.position.set(0, 0.58, -2.26);
    bodyGroup.add(frontLightBar);

    // Subtle integrated aero ducktail & glowing cyan side blades
    const duck = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.06, 0.22), carbonMat);
    duck.position.set(0, 0.92, 2.12);
    duck.rotation.x = -0.22;
    bodyGroup.add(duck);

    const sideAccentL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.04, 1.9), evFrontBarMat);
    sideAccentL.position.set(-1.14, 0.34, 0.02);
    const sideAccentR = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.04, 1.9), evFrontBarMat);
    sideAccentR.position.set(1.14, 0.34, 0.02);
    bodyGroup.add(sideAccentL, sideAccentR);

    exhaustOffsetX = 0.34;
    exhaustZ = 2.28;
    mirrorPos = { x: 0.94, y: 0.88, z: -0.5 };
    headY = 0.58;
    tailY = 0.72;
    noseZ = -2.22;
  } else if (carId === 'titan') {
    // TITAN BAJA: lifted desert off-road trophy truck with roof light bar & bed spare tire
    spokes = 6;
    const hullGeo = createSculptedBodyGeometry(
      [
        [-2.24, 0.44],
        [2.26, 0.44],
        [2.32, 0.92],
        [2.18, 1.16],
        [1.12, 1.18],
        [-1.08, 1.16],
        [-2.14, 1.1],
        [-2.28, 0.8],
      ],
      1.1,
      { bevelThickness: 0.19, bevelSize: 0.095, noseTaper: 0.92, tailTaper: 0.96, crownLift: 0.04 },
    );
    const hull = new THREE.Mesh(hullGeo, paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    // Tall muscular truck cab
    const cabGeo = createSculptedBodyGeometry(
      [
        [-0.95, 1.12],
        [0.42, 1.12],
        [0.36, 1.72],
        [-0.68, 1.74],
      ],
      0.92,
      { bevelThickness: 0.15, bevelSize: 0.055, noseTaper: 0.94, tailTaper: 0.96, crownLift: 0.03 },
    );
    const cab = new THREE.Mesh(cabGeo, glassMat);
    cab.position.z = -0.1;
    cab.castShadow = true;
    bodyGroup.add(cab);

    const roofGeo = createSculptedBodyGeometry(
      [
        [-0.68, 1.7],
        [0.36, 1.69],
        [0.12, 1.8],
        [-0.52, 1.8],
      ],
      0.86,
      { bevelThickness: 0.1, bevelSize: 0.03, crownLift: 0.02 },
    );
    const roof = new THREE.Mesh(roofGeo, paintMaterial);
    roof.position.z = -0.1;
    bodyGroup.add(roof);

    // Roof amber rally LED light bar
    const lightBarFrame = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.1, 0.14), carbonMat);
    lightBarFrame.position.set(0, 1.86, -0.58);
    const lightBarGlow = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.065, 0.06), headlightDrlMaterial);
    lightBarGlow.position.set(0, 1.86, -0.65);
    bodyGroup.add(lightBarFrame, lightBarGlow);

    // Armored front steel bull bar + skid plate
    const skid = new THREE.Mesh(
      new THREE.BoxGeometry(1.62, 0.34, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.35 }),
    );
    skid.position.set(0, 0.44, -2.26);
    skid.rotation.x = 0.36;
    const bullBar = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.18, 0.18), carbonMat);
    bullBar.position.set(0, 0.68, -2.32);
    bodyGroup.add(skid, bullBar);

    // Angled rear desert roll cage + mounted spare tire
    const cageL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.9, 8), carbonMat);
    cageL.position.set(-0.76, 1.44, 1.18);
    cageL.rotation.x = 1.24;
    const cageR = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.9, 8), carbonMat);
    cageR.position.set(0.76, 1.44, 1.18);
    cageR.rotation.x = 1.24;
    const spareTire = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.14, 10, 18),
      new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.9 }),
    );
    spareTire.position.set(0, 1.38, 1.35);
    spareTire.rotation.x = 1.15;
    bodyGroup.add(cageL, cageR, spareTire);

    exhaustOffsetX = 0.68;
    exhaustZ = 2.28;
    wheelBaseZ = { front: -1.44, rear: 1.4 };
    frontWheelSpec = { x: 1.12, r: 0.48, w: 0.38 };
    rearWheelSpec = { x: 1.14, r: 0.48, w: 0.42 };
    mirrorPos = { x: 1.06, y: 1.28, z: -0.68 };
    headY = 0.88;
    tailY = 0.94;
    noseZ = -2.22;
  } else if (carId === 'qordgt40') {
    // QORD GT 40: iconic ultra-low 1960s Le Mans endurance racer with sweeping nose, V8 velocity stacks & Kamm tail
    spokes = 8;
    const hullGeo = createSculptedBodyGeometry(
      [
        [-2.2, 0.2],
        [2.08, 0.2],
        [2.24, 0.56],
        [2.16, 0.78],
        [1.15, 0.8],
        [0.12, 0.76],
        [-0.95, 0.76],
        [-1.94, 0.6],
        [-2.28, 0.36],
      ],
      1.04,
      { bevelThickness: 0.25, bevelSize: 0.12, noseTaper: 0.82, tailTaper: 0.92, crownLift: 0.085 },
    );
    const hull = new THREE.Mesh(hullGeo, paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    // Classic bulging low-slung front fender humps arching over the nose
    const humpGeo = createSculptedBodyGeometry(
      [
        [-1.96, 0.32],
        [-0.68, 0.42],
        [-0.86, 0.8],
        [-1.46, 0.82],
        [-1.92, 0.62],
      ],
      0.28,
      { bevelThickness: 0.13, bevelSize: 0.055, noseTaper: 0.84, tailTaper: 0.86, crownLift: 0.04 },
    );
    const hL = new THREE.Mesh(humpGeo, paintMaterial);
    hL.position.set(-0.74, 0, -0.02);
    const hR = new THREE.Mesh(humpGeo, paintMaterial);
    hR.position.set(0.74, 0, -0.02);
    bodyGroup.add(hL, hR);

    // Iconic ultra-low wrap-around Le Mans canopy glass
    const cabGeo = createSculptedBodyGeometry(
      [
        [-1.02, 0.72],
        [1.18, 0.72],
        [0.62, 1.06],
        [0.05, 1.14],
        [-0.42, 1.12],
        [-0.86, 0.9],
      ],
      0.8,
      { bevelThickness: 0.16, bevelSize: 0.055, noseTaper: 0.86, tailTaper: 0.82, crownLift: 0.05 },
    );
    const cab = new THREE.Mesh(cabGeo, glassMat);
    cab.position.z = -0.02;
    cab.castShadow = true;
    bodyGroup.add(cab);

    // Painted roof strip + iconic wide center Le Mans racing stripe nose-to-tail
    const roofGeo = createSculptedBodyGeometry(
      [
        [-0.44, 1.08],
        [0.52, 1.08],
        [0.14, 1.17],
        [-0.28, 1.16],
      ],
      0.66,
      { bevelThickness: 0.09, bevelSize: 0.03, crownLift: 0.025 },
    );
    const roof = new THREE.Mesh(roofGeo, paintMaterial);
    roof.position.z = -0.02;
    bodyGroup.add(roof);

    // Classic wide racing center stripe + twin pinstripes along nose, hood & roof
    const mainStripeNose = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.025, 1.38), stripeMaterial);
    mainStripeNose.position.set(0, 0.71, -1.42);
    mainStripeNose.rotation.x = -0.14;
    const mainStripeRoof = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.022, 0.92), stripeMaterial);
    mainStripeRoof.position.set(0, 1.185, -0.02);
    const mainStripeTail = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.025, 0.86), stripeMaterial);
    mainStripeTail.position.set(0, 0.815, 1.72);
    mainStripeTail.rotation.x = 0.02;
    bodyGroup.add(mainStripeNose, mainStripeRoof, mainStripeTail);

    // Deep twin front hood radiator nostrils
    const nostrilGeo = new THREE.BoxGeometry(0.32, 0.06, 0.42);
    const nL = new THREE.Mesh(nostrilGeo, carbonMat);
    nL.position.set(-0.26, 0.65, -1.58);
    nL.rotation.x = -0.16;
    const nR = new THREE.Mesh(nostrilGeo, carbonMat);
    nR.position.set(0.26, 0.65, -1.58);
    nR.rotation.x = -0.16;
    bodyGroup.add(nL, nR);

    // Rear clamshell engine bay recess with 8 chrome V8 velocity stacks
    const bayRecess = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.74), carbonMat);
    bayRecess.position.set(0, 0.785, 1.18);
    bodyGroup.add(bayRecess);
    const stackGeo = new THREE.CylinderGeometry(0.042, 0.028, 0.14, 12);
    for (const sx of [-0.14, 0.14]) {
      for (const sz of [0.96, 1.1, 1.24, 1.38]) {
        const stack = new THREE.Mesh(stackGeo, chromeMat);
        stack.position.set(sx, 0.85, sz);
        bodyGroup.add(stack);
      }
    }

    // Integrated upward-kicked Le Mans Kamm-tail ducktail spoiler lip
    const duckLip = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.11, 0.18), paintMaterial);
    duckLip.position.set(0, 0.84, 2.15);
    duckLip.rotation.x = -0.42;
    bodyGroup.add(duckLip);

    // Signature retro twin round glowing taillights on rear panel
    const roundLampGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.06, 18);
    roundLampGeo.rotateX(Math.PI / 2);
    const bezelGeo = new THREE.TorusGeometry(0.095, 0.018, 8, 18);
    for (const tx of [-0.74, 0.74]) {
      const lamp = new THREE.Mesh(roundLampGeo, brakeLightMaterial);
      lamp.position.set(tx, 0.58, 2.24);
      const bezel = new THREE.Mesh(bezelGeo, chromeMat);
      bezel.position.set(tx, 0.58, 2.26);
      bodyGroup.add(lamp, bezel);
    }

    // Iconic central "bundle of snakes" inner chrome exhaust tips
    const innerExGeo = new THREE.CylinderGeometry(0.062, 0.068, 0.24, 14);
    innerExGeo.rotateX(Math.PI / 2);
    for (const ix of [-0.14, 0.14]) {
      const pipe = new THREE.Mesh(innerExGeo, chromeMat);
      pipe.position.set(ix, 0.36, 2.24);
      bodyGroup.add(pipe);
    }

    // Classic side fuel-filler cap + vintage door roundel accent
    const capGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12);
    const capL = new THREE.Mesh(capGeo, chromeMat);
    capL.position.set(-0.76, 0.78, -0.78);
    const capR = new THREE.Mesh(capGeo, chromeMat);
    capR.position.set(0.76, 0.78, -0.78);
    bodyGroup.add(capL, capR);

    exhaustOffsetX = 0.28;
    exhaustZ = 2.22;
    wheelBaseZ = { front: -1.36, rear: 1.32 };
    frontWheelSpec = { x: 1.03, r: 0.37, w: 0.33 };
    rearWheelSpec = { x: 1.09, r: 0.4, w: 0.43 };
    mirrorPos = { x: 0.94, y: 0.78, z: -0.58 };
    headY = 0.48;
    tailY = 0.58;
    noseZ = -2.16;
  } else {
    // CORSA GT: smooth sculpted Italian mid-engine supercar
    const hullGeo = createSculptedBodyGeometry(
      [
        [-2.18, 0.22],
        [2.1, 0.22],
        [2.26, 0.46],
        [2.08, 0.72],
        [1.18, 0.85],
        [0.35, 0.88],
        [-0.95, 0.9],
        [-2.04, 0.78],
        [-2.24, 0.5],
      ],
      1.06,
      { bevelThickness: 0.23, bevelSize: 0.115, noseTaper: 0.82, tailTaper: 0.93, crownLift: 0.075 },
    );
    const hull = new THREE.Mesh(hullGeo, paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    // Smooth curved teardrop panoramic glass canopy
    const cabinGeo = createSculptedBodyGeometry(
      [
        [-1.08, 0.78],
        [0.98, 0.78],
        [0.35, 1.24],
        [-0.28, 1.28],
        [-0.78, 1.12],
      ],
      0.8,
      { bevelThickness: 0.18, bevelSize: 0.06, noseTaper: 0.88, tailTaper: 0.84, crownLift: 0.055 },
    );
    const cabin = new THREE.Mesh(cabinGeo, glassMat);
    cabin.position.z = 0.06;
    cabin.castShadow = true;
    bodyGroup.add(cabin);

    // Painted sculpted roof panel
    const roofGeo = createSculptedBodyGeometry(
      [
        [-0.36, 1.23],
        [0.36, 1.22],
        [0.05, 1.32],
        [-0.24, 1.31],
      ],
      0.68,
      { bevelThickness: 0.11, bevelSize: 0.03, crownLift: 0.03 },
    );
    const roof = new THREE.Mesh(roofGeo, paintMaterial);
    roof.position.z = 0.08;
    bodyGroup.add(roof);

    // Center hood racing stripe
    const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 1.42), stripeMaterial);
    hoodStripe.position.set(0, 0.86, -1.24);
    hoodStripe.rotation.x = -0.08;
    bodyGroup.add(hoodStripe);

    // Sculpted rear glass engine cover louvers
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.86 - i * 0.04, 0.025, 0.11), carbonMat);
      slat.position.set(0, 0.99 - i * 0.035, 0.94 + i * 0.18);
      slat.rotation.x = 0.14;
      bodyGroup.add(slat);
    }

    // Swan-neck carbon GT rear wing
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.055, 0.4), carbonMat);
    wingBlade.position.set(0, 1.24, 1.98);
    wingBlade.rotation.x = 0.14;
    wingBlade.castShadow = true;
    bodyGroup.add(wingBlade);
    const pylonGeo = new THREE.BoxGeometry(0.05, 0.36, 0.24);
    const pL = new THREE.Mesh(pylonGeo, carbonMat);
    pL.position.set(-0.56, 1.04, 1.94);
    pL.rotation.x = -0.22;
    const pR = new THREE.Mesh(pylonGeo, carbonMat);
    pR.position.set(0.56, 1.04, 1.94);
    pR.rotation.x = -0.22;
    bodyGroup.add(pL, pR);

    const endL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.48), paintMaterial);
    endL.position.set(-1.07, 1.21, 1.98);
    const endR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.48), paintMaterial);
    endR.position.set(1.07, 1.21, 1.98);
    bodyGroup.add(endL, endR);

    // Carbon front aero splitter
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.055, 0.5), carbonMat);
    splitter.position.set(0, 0.21, -2.06);
    bodyGroup.add(splitter);
  }

  // Visible interior cabin (dashboard, digital cluster, bolstered sport seats & rotating steering wheel)
  let steeringWheel: THREE.Group | null = null;
  if (!skipSideFenders) {
    const cabBaseY = carId === 'titan' ? 1.12 : carId === 'qordgt40' ? 0.68 : 0.78;
    const cabZ = carId === 'titan' ? -0.14 : carId === 'stratos' ? 0.22 : 0.06;
    const cabW = carId === 'qordgt40' ? 0.88 : carId === 'titan' ? 1.06 : 0.94;
    const cabin = createInteriorCabin(cabBaseY, cabZ, cabW, stripeHex, carId === 'titan');
    steeringWheel = cabin.steeringWheel;
    bodyGroup.add(cabin.group);
  }

  // Smooth sculpted wheel arch flares around all 4 corners (skipped on open-wheel F1)
  if (!skipSideFenders) {
    const archPositions = [
      { x: -(frontWheelSpec.x - 0.01), y: frontWheelSpec.r + 0.01, z: wheelBaseZ.front, r: frontWheelSpec.r + 0.07 },
      { x: frontWheelSpec.x - 0.01, y: frontWheelSpec.r + 0.01, z: wheelBaseZ.front, r: frontWheelSpec.r + 0.07 },
      { x: -(rearWheelSpec.x - 0.02), y: rearWheelSpec.r + 0.01, z: wheelBaseZ.rear, r: rearWheelSpec.r + 0.07 },
      { x: rearWheelSpec.x - 0.02, y: rearWheelSpec.r + 0.01, z: wheelBaseZ.rear, r: rearWheelSpec.r + 0.07 },
    ];
    for (const ap of archPositions) {
      const arch = createFenderArch(ap.r, 0.065, paintMaterial);
      arch.position.set(ap.x, ap.y, ap.z);
      bodyGroup.add(arch);
    }
  }

  // Aerodynamic wing mirrors with integrated amber turn-signal repeaters
  const mirL = createWingMirror(-1, paintMaterial, carbonMat);
  mirL.position.set(-mirrorPos.x, mirrorPos.y, mirrorPos.z);
  const mirSigL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.022, 0.03), indicatorLeftMaterial);
  mirSigL.position.set(-0.18, 0.02, 0.065);
  mirL.add(mirSigL);

  const mirR = createWingMirror(1, paintMaterial, carbonMat);
  mirR.position.set(mirrorPos.x, mirrorPos.y, mirrorPos.z);
  const mirSigR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.022, 0.03), indicatorRightMaterial);
  mirSigR.position.set(0.18, 0.02, 0.065);
  mirR.add(mirSigR);
  bodyGroup.add(mirL, mirR);

  // Side intake scoops, carbon skirts, flush door handles & subtle panel shut-line seams
  if (!skipSideFenders) {
    const skirtGeo = new THREE.BoxGeometry(2.26, 0.08, 2.25);
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(0, carId === 'titan' ? 0.44 : 0.24, -0.02);
    bodyGroup.add(skirt);

    const ventGeo = new THREE.BoxGeometry(0.06, 0.28, 0.72);
    const vL = new THREE.Mesh(ventGeo, carbonMat);
    vL.position.set(-1.12, carId === 'titan' ? 0.78 : 0.62, 0.56);
    const vR = new THREE.Mesh(ventGeo, carbonMat);
    vR.position.set(1.12, carId === 'titan' ? 0.78 : 0.62, 0.56);
    bodyGroup.add(vL, vR);

    // Flush aero pop-out door handles
    const handleGeo = new THREE.BoxGeometry(0.03, 0.032, 0.22);
    const handleY = carId === 'titan' ? 1.04 : carId === 'qordgt40' ? 0.68 : 0.79;
    for (const side of [-1, 1]) {
      const h = new THREE.Mesh(handleGeo, carbonMat);
      h.position.set(side * 1.09, handleY, 0.22);
      bodyGroup.add(h);

      // Subtle vertical door shut-line panel seams
      const seamF = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.42, 0.014), seamMat);
      seamF.position.set(side * 1.08, handleY - 0.16, -0.68);
      const seamR = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.42, 0.014), seamMat);
      seamR.position.set(side * 1.08, handleY - 0.16, 0.48);
      bodyGroup.add(seamF, seamR);
    }

    // Subtle hood & rear deck panel gap seams
    const hoodSeam = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.012, 0.016), seamMat);
    hoodSeam.position.set(0, carId === 'titan' ? 1.19 : headY + 0.26, noseZ + 0.26);
    const trunkSeam = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.012, 0.016), seamMat);
    trunkSeam.position.set(0, tailY + 0.16, exhaustZ - 0.18);
    bodyGroup.add(hoodSeam, trunkSeam);

    // Front bumper radiator grille recess + horizontal aero divider
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.18, 0.08), carbonMat);
    grille.position.set(0, carId === 'titan' ? 0.68 : 0.34, noseZ - 0.02);
    const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.025, 0.095), chromeMat);
    grilleBar.position.set(0, carId === 'titan' ? 0.68 : 0.34, noseZ - 0.03);
    bodyGroup.add(grille, grilleBar);
  }

  // Recessed rear carbon diffuser + aero strakes + central F1 rain/fog LED
  const diffW = skipSideFenders ? 1.1 : 1.94;
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(diffW, 0.28, 0.28), carbonMat);
  diffuser.position.set(0, carId === 'titan' ? 0.48 : 0.34, exhaustZ - 0.12);
  bodyGroup.add(diffuser);
  const finSpan = skipSideFenders ? 1 : 2;
  for (let i = -finSpan; i <= finSpan; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.26), carbonMat);
    fin.position.set(i * (skipSideFenders ? 0.26 : 0.32), carId === 'titan' ? 0.45 : 0.31, exhaustZ - 0.05);
    bodyGroup.add(fin);
  }
  const rearFogLed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.048, 0.04), brakeLightMaterial);
  rearFogLed.position.set(0, carId === 'titan' ? 0.46 : 0.3, exhaustZ + 0.035);
  bodyGroup.add(rearFogLed);

  // Rear taillight signature: smoked housing + LED blades + amber turn indicators + white reverse lamps
  const tailHaloMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    color: 0xff1f30,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  if (skipSideFenders) {
    const f1RainLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.06), brakeLightMaterial);
    f1RainLight.position.set(0, 0.42, exhaustZ - 0.02);
    bodyGroup.add(f1RainLight);
  } else if (carId !== 'ronin' && carId !== 'qordgt40') {
    const tailHousing = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.17, 0.09), smokedLensMat);
    tailHousing.position.set(0, tailY, exhaustZ - 0.04);
    bodyGroup.add(tailHousing);

    const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.046, 0.05), brakeLightMaterial);
    tailStrip.position.set(0, tailY + 0.02, exhaustZ - 0.008);
    bodyGroup.add(tailStrip);

    const tailPodGeo = new THREE.CapsuleGeometry(0.045, 0.28, 6, 10);
    tailPodGeo.rotateZ(Math.PI / 2);
    const tL = new THREE.Mesh(tailPodGeo, brakeLightMaterial);
    tL.position.set(-0.7, tailY + 0.01, exhaustZ + 0.004);
    const tR = new THREE.Mesh(tailPodGeo, brakeLightMaterial);
    tR.position.set(0.7, tailY + 0.01, exhaustZ + 0.004);
    bodyGroup.add(tL, tR);

    // Lower amber turn-signal indicator strips
    const indGeo = new THREE.BoxGeometry(0.28, 0.028, 0.05);
    const indL = new THREE.Mesh(indGeo, indicatorLeftMaterial);
    indL.position.set(-0.72, tailY - 0.048, exhaustZ + 0.006);
    const indR = new THREE.Mesh(indGeo, indicatorRightMaterial);
    indR.position.set(0.72, tailY - 0.048, exhaustZ + 0.006);
    bodyGroup.add(indL, indR);

    // Cool-white reverse lamp inserts flanking inner tail housing
    const revGeo = new THREE.BoxGeometry(0.16, 0.032, 0.05);
    const revL = new THREE.Mesh(revGeo, reverseLightMaterial);
    revL.position.set(-0.4, tailY - 0.048, exhaustZ + 0.006);
    const revR = new THREE.Mesh(revGeo, reverseLightMaterial);
    revR.position.set(0.4, tailY - 0.048, exhaustZ + 0.006);
    bodyGroup.add(revL, revR);

    const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 0.5), tailHaloMaterial);
    glowPlane.position.set(0, tailY, exhaustZ + 0.055);
    bodyGroup.add(glowPlane);
  } else {
    // Amber outer indicators & inner white reverse lamps for Ronin / Qord GT 40
    const indGeo = new THREE.BoxGeometry(0.16, 0.034, 0.05);
    const indL = new THREE.Mesh(indGeo, indicatorLeftMaterial);
    indL.position.set(-0.86, tailY - 0.12, exhaustZ + 0.01);
    const indR = new THREE.Mesh(indGeo, indicatorRightMaterial);
    indR.position.set(0.86, tailY - 0.12, exhaustZ + 0.01);
    const revGeo = new THREE.BoxGeometry(0.14, 0.034, 0.05);
    const revL = new THREE.Mesh(revGeo, reverseLightMaterial);
    revL.position.set(-0.38, tailY - 0.14, exhaustZ + 0.01);
    const revR = new THREE.Mesh(revGeo, reverseLightMaterial);
    revR.position.set(0.38, tailY - 0.14, exhaustZ + 0.01);
    bodyGroup.add(indL, indR, revL, revR);

    const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.48), tailHaloMaterial);
    glowPlane.position.set(0, tailY, exhaustZ + 0.06);
    bodyGroup.add(glowPlane);
  }

  // Center high-mount LED brake bar (CHMSL) on non-F1 street/GT cars
  if (!skipSideFenders) {
    const chmslY = carId === 'titan' ? 1.78 : carId === 'qordgt40' ? 1.13 : carId === 'stratos' ? 1.42 : 1.24;
    const chmslZ = carId === 'titan' ? 0.3 : carId === 'stratos' ? 1.38 : 1.02;
    const chmsl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.032, 0.045), brakeLightMaterial);
    chmsl.position.set(0, chmslY, chmslZ);
    bodyGroup.add(chmsl);
  }

  // Crisp textured license plate + metallic manufacturer emblem badge
  if (!skipSideFenders) {
    const plateText =
      carId === 'qordgt40'
        ? 'GT 40'
        : carId === 'vipera'
          ? 'VIPERA 8'
          : carId === 'stratos'
            ? 'RS WRC'
            : carId === 'komet'
              ? 'KOMET X'
              : carId === 'ronin'
                ? 'R34 GTR'
                : carId === 'zenith'
                  ? 'EV ZERO'
                  : carId === 'titan'
                    ? 'BAJA 4X'
                    : 'APEX GT';
    const plateTex = createLicensePlateTexture(plateText, carId === 'qordgt40' ? '#0284c7' : '#2563eb');
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.14, 0.03),
      new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.36, metalness: 0.15 }),
    );
    plate.position.set(0, carId === 'titan' ? 0.68 : 0.51, exhaustZ - 0.015);
    bodyGroup.add(plate);

    const badgeText =
      carId === 'qordgt40' ? 'QORD' : carId === 'vipera' ? 'VIPERA' : carId === 'komet' ? 'KOMET' : carId.toUpperCase();
    const badgeTex = createCarBadgeTexture(badgeText);
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.13),
      new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true }),
    );
    badge.position.set(0, tailY + 0.145, exhaustZ - 0.01);
    bodyGroup.add(badge);
  }

  // Realistic modern dual LED projector headlight hardware (zero oversized glow or fake white cones)
  const headlightX = skipSideFenders ? 0.24 : carId === 'titan' ? 0.76 : 0.72;
  if (!skipSideFenders) {
    const headHousingGeo = new THREE.BoxGeometry(0.54, 0.135, 0.15);
    const shroudGeo = new THREE.TorusGeometry(0.044, 0.0085, 8, 18);
    const emitterGeo = new THREE.CylinderGeometry(0.032, 0.034, 0.045, 14);
    emitterGeo.rotateX(Math.PI / 2);
    const domeGeo = new THREE.SphereGeometry(0.041, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
    domeGeo.rotateX(-Math.PI / 2);
    domeGeo.scale(1, 1, 0.72);
    const outerCoverGeo = new THREE.BoxGeometry(0.52, 0.125, 0.018);

    for (const side of [-1, 1]) {
      const hGroup = new THREE.Group();
      hGroup.position.set(side * headlightX, headY, noseZ);
      hGroup.rotation.y = side * -0.22;

      // Dark metallic smoked projector housing
      const housing = new THREE.Mesh(headHousingGeo, headlightHousingMat);
      hGroup.add(housing);

      // Slim sculpted 5800K LED DRL signature eyebrow blade
      const drlBlade = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.018, 0.028), headlightDrlMaterial);
      drlBlade.position.set(0, 0.042, -0.068);
      hGroup.add(drlBlade);

      // Lower outer amber turn-signal module (cleanly separate from LED projector optics)
      const frontInd = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.022, 0.032),
        side === -1 ? indicatorLeftMaterial : indicatorRightMaterial,
      );
      frontInd.position.set(side * 0.16, -0.044, -0.068);
      hGroup.add(frontInd);

      // Twin recessed LED optical projector barrels (chrome shroud + 5800K LED chip + convex glass lens)
      for (const pxOff of [-0.11, 0.09]) {
        const px = side * pxOff;
        const shroud = new THREE.Mesh(shroudGeo, chromeMat);
        shroud.position.set(px, -0.004, -0.066);
        const emitter = new THREE.Mesh(emitterGeo, headlightMaterial);
        emitter.position.set(px, -0.004, -0.056);
        const lensDome = new THREE.Mesh(domeGeo, projectorDomeMat);
        lensDome.position.set(px, -0.004, -0.072);
        hGroup.add(shroud, emitter, lensDome);
      }

      // Clear glossy outer polycarbonate cover lens flush with nose
      const cover = new THREE.Mesh(outerCoverGeo, headlightLensGlassMat);
      cover.position.set(0, 0, -0.082);
      hGroup.add(cover);

      bodyGroup.add(hGroup);
    }
  } else {
    // Sleek Formula twin nose-pod LED projector units (2 distinct optical sources)
    const f1HousingGeo = new THREE.BoxGeometry(0.14, 0.07, 0.1);
    const f1ShroudGeo = new THREE.TorusGeometry(0.024, 0.005, 8, 14);
    const f1EmitterGeo = new THREE.CylinderGeometry(0.019, 0.02, 0.04, 12);
    f1EmitterGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const pod = new THREE.Group();
      pod.position.set(side * headlightX, 0.36, -2.38);
      pod.add(new THREE.Mesh(f1HousingGeo, headlightHousingMat));
      const shroud = new THREE.Mesh(f1ShroudGeo, chromeMat);
      shroud.position.set(0, 0, -0.048);
      const emitter = new THREE.Mesh(f1EmitterGeo, headlightMaterial);
      emitter.position.set(0, 0, -0.042);
      pod.add(shroud, emitter);
      bodyGroup.add(pod);
    }
  }

  // Two distinct physically attenuated LED low-beam SpotLights with crisp ECE/DOT horizon cutoff
  const headlightTargetBaseX = headlightX * 0.42;
  const headlightTargetBaseY = -0.68;
  const headlightTargetBaseZ = noseZ - 26;

  const headlightSpotLeft = new THREE.SpotLight(0xf4f8ff, 0, 78, 0.62, 0.48, 1.6);
  headlightSpotLeft.position.set(-headlightX, headY + 0.04, noseZ - 0.14);
  if (shared?.headlightPatternMap) headlightSpotLeft.map = shared.headlightPatternMap;
  headlightSpotLeft.castShadow = false;
  headlightSpotLeft.shadow.mapSize.set(512, 512);
  headlightSpotLeft.shadow.camera.near = 1.6;
  headlightSpotLeft.shadow.camera.far = 56;
  headlightSpotLeft.shadow.bias = -0.0008;
  headlightSpotLeft.shadow.normalBias = 0.03;

  const headlightTargetLeft = new THREE.Object3D();
  headlightTargetLeft.position.set(-headlightTargetBaseX, headlightTargetBaseY, headlightTargetBaseZ);
  headlightSpotLeft.target = headlightTargetLeft;

  const headlightSpotRight = new THREE.SpotLight(0xf4f8ff, 0, 78, 0.62, 0.48, 1.6);
  headlightSpotRight.position.set(headlightX, headY + 0.04, noseZ - 0.14);
  if (shared?.headlightPatternMap) headlightSpotRight.map = shared.headlightPatternMap;
  headlightSpotRight.castShadow = false;

  const headlightTargetRight = new THREE.Object3D();
  headlightTargetRight.position.set(headlightTargetBaseX, headlightTargetBaseY, headlightTargetBaseZ);
  headlightSpotRight.target = headlightTargetRight;

  bodyGroup.add(headlightSpotLeft, headlightTargetLeft, headlightSpotRight, headlightTargetRight);

  // Quad/twin titanium exhaust pipes with heat-blued outer rim rings & inner soot core
  const exGeo = new THREE.CylinderGeometry(0.082, 0.092, 0.24, 18);
  exGeo.rotateX(Math.PI / 2);
  const innerPipeGeo = new THREE.CylinderGeometry(0.064, 0.064, 0.26, 14);
  innerPipeGeo.rotateX(Math.PI / 2);
  const heatRingGeo = new THREE.TorusGeometry(0.078, 0.012, 8, 18);
  const sootMat = new THREE.MeshBasicMaterial({ color: 0x050608 });

  for (const sx of [-exhaustOffsetX, exhaustOffsetX]) {
    const tip = new THREE.Mesh(exGeo, chromeMat);
    tip.position.set(sx, 0.34, exhaustZ + 0.02);
    const burntRim = new THREE.Mesh(heatRingGeo, burntTiMat);
    burntRim.position.set(sx, 0.34, exhaustZ + 0.138);
    const hole = new THREE.Mesh(innerPipeGeo, sootMat);
    hole.position.set(sx, 0.34, exhaustZ + 0.03);
    bodyGroup.add(tip, burntRim, hole);
  }

  // Animated nitro afterburner cones
  const nitroFlames = new THREE.Group();
  const flameGeo = new THREE.ConeGeometry(0.115, 1.75, 14);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.88);
  const flameMat = new THREE.MeshBasicMaterial({
    color:
      carId === 'komet' || carId === 'zenith'
        ? 0xa78bfa
        : carId === 'monza' || carId === 'qordgt40'
          ? 0xf59e0b
          : carId === 'titan'
            ? 0xf97316
            : carId === 'ronin'
              ? 0x34d399
              : 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flameCoreGeo = new THREE.ConeGeometry(0.058, 1.05, 10);
  flameCoreGeo.rotateX(Math.PI / 2);
  flameCoreGeo.translate(0, 0, 0.52);
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const flameLeft = new THREE.Mesh(flameGeo, flameMat);
  flameLeft.position.set(-exhaustOffsetX, 0.34, exhaustZ + 0.1);
  flameLeft.add(new THREE.Mesh(flameCoreGeo, flameCoreMat));

  const flameRight = new THREE.Mesh(flameGeo, flameMat);
  flameRight.position.set(exhaustOffsetX, 0.34, exhaustZ + 0.1);
  flameRight.add(new THREE.Mesh(flameCoreGeo, flameCoreMat));

  nitroFlames.add(flameLeft, flameRight);
  nitroFlames.visible = false;
  bodyGroup.add(nitroFlames);

  // Smooth rounded forged wheels with tire tread & drilled brake rotors resting flush at y = 0
  const wheelCoords = [
    { x: -frontWheelSpec.x, y: frontWheelSpec.r, z: wheelBaseZ.front, front: true, r: frontWheelSpec.r, w: frontWheelSpec.w },
    { x: frontWheelSpec.x, y: frontWheelSpec.r, z: wheelBaseZ.front, front: true, r: frontWheelSpec.r, w: frontWheelSpec.w },
    { x: -rearWheelSpec.x, y: rearWheelSpec.r, z: wheelBaseZ.rear, front: false, r: rearWheelSpec.r, w: rearWheelSpec.w },
    { x: rearWheelSpec.x, y: rearWheelSpec.r, z: wheelBaseZ.rear, front: false, r: rearWheelSpec.r, w: rearWheelSpec.w },
  ];
  const caliperHex =
    carId === 'vipera' || carId === 'monza'
      ? 0xef4444
      : carId === 'stratos' || carId === 'zenith'
        ? 0x22d3ee
        : carId === 'ronin'
          ? 0x10b981
          : 0xf59e0b;
  const wheels: THREE.Group[] = [];
  const frontWheelPivots: THREE.Group[] = [];

  for (const wc of wheelCoords) {
    const wGroup = createWheel(wc.r, wc.w, rimMaterial, caliperHex, spokes, shared);
    if (wc.front) {
      const pivot = new THREE.Group();
      pivot.position.set(wc.x, wc.y, wc.z);
      pivot.add(wGroup);
      root.add(pivot);
      frontWheelPivots.push(pivot);
    } else {
      wGroup.position.set(wc.x, wc.y, wc.z);
      root.add(wGroup);
    }
    wheels.push(wGroup);
  }

  return {
    root,
    bodyGroup,
    carId,
    paintMaterial,
    stripeMaterial,
    rimMaterial,
    brakeLightMaterial,
    reverseLightMaterial,
    indicatorLeftMaterial,
    indicatorRightMaterial,
    tailHaloMaterial,
    headlightMaterial,
    headlightDrlMaterial,
    headlightSpotLeft,
    headlightSpotRight,
    headlightTargetLeft,
    headlightTargetRight,
    headlightTargetBaseX,
    headlightTargetBaseY,
    headlightTargetBaseZ,
    underglowMesh,
    steeringWheel,
    wheels,
    frontWheelPivots,
    nitroFlames,
    flameLeft,
    flameRight,
  };
}

export function createNameTagSprite(label: string, accentHex = '#38bdf8'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(9, 13, 22, 0.85)';
  ctx.beginPath();
  ctx.roundRect(14, 10, 228, 44, 10);
  ctx.fill();
  ctx.fillStyle = accentHex;
  ctx.fillRect(24, 10, 208, 4);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px Oxanium, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 14), 128, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.9, 0.72, 1);
  sprite.position.set(0, 2.28, 0);
  return sprite;
}

export function buildTrafficCar(
  kind: TrafficKind,
  colorHex: number,
  shadowTexture: THREE.Texture,
  shared?: VehicleSharedTextures,
  plateLabel = 'APEX 01',
): TrafficCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  bodyGroup.add(detailGroup);
  root.add(bodyGroup);

  const spec = {
    sedan: { w: 1.94, l: 4.55, wheelR: 0.36, tailY: 0.78, headY: 0.65 },
    suv: { w: 2.1, l: 4.72, wheelR: 0.42, tailY: 0.94, headY: 0.82 },
    coupe: { w: 1.98, l: 4.4, wheelR: 0.35, tailY: 0.72, headY: 0.58 },
    van: { w: 2.18, l: 5.2, wheelR: 0.4, tailY: 0.92, headY: 0.82 },
    bus: { w: 2.46, l: 8.4, wheelR: 0.48, tailY: 0.88, headY: 0.82 },
  }[kind];

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: kind === 'van' || kind === 'bus' ? 0.34 : 0.7,
    roughness: kind === 'van' || kind === 'bus' ? 0.32 : 0.18,
    normalMap: shared?.paintNormalMap,
    normalScale: new THREE.Vector2(0.06, 0.06),
    clearcoat: kind === 'van' || kind === 'bus' ? 0.58 : 1.0,
    clearcoatRoughness: 0.055,
    envMapIntensity: 1.4,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: shared?.carbonMap ? 0x9aa2b0 : 0x14181f,
    map: shared?.carbonMap,
    metalness: 0.34,
    roughness: 0.5,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.95,
    roughness: 0.1,
    envMapIntensity: 1.42,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x050c18,
    metalness: 0.34,
    roughness: 0.025,
    clearcoat: 1.0,
    clearcoatRoughness: 0.018,
    envMapIntensity: 1.88,
    transparent: true,
    opacity: kind === 'bus' ? 0.84 : 0.7,
    depthWrite: true,
  });

  const smokedMat = new THREE.MeshPhysicalMaterial({
    color: 0x16090c,
    roughness: 0.1,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const brakeMaterial = new THREE.MeshStandardMaterial({
    color: 0xff2b38,
    emissive: 0xe61928,
    emissiveIntensity: 1.25,
    roughness: 0.18,
  });

  const indicatorLeftMaterial = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xff8c00,
    emissiveIntensity: 0.12,
    roughness: 0.2,
  });

  const indicatorRightMaterial = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xff8c00,
    emissiveIntensity: 0.12,
    roughness: 0.2,
  });

  const reverseMat = new THREE.MeshStandardMaterial({
    color: 0xedf6ff,
    emissive: 0xdbeeff,
    emissiveIntensity: 0.08,
    roughness: 0.2,
  });

  const headMat = new THREE.MeshStandardMaterial({
    color: 0xedf4ff,
    emissive: 0xeef5ff,
    emissiveIntensity: 0.45,
    roughness: 0.1,
    metalness: 0.12,
  });

  const headHousingMat = new THREE.MeshStandardMaterial({
    color: 0x0c1018,
    metalness: 0.62,
    roughness: 0.28,
  });

  const headCoverMat = new THREE.MeshPhysicalMaterial({
    color: 0xeaf4ff,
    roughness: 0.04,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });

  const seamMat = new THREE.MeshBasicMaterial({
    color: 0x0a0d12,
    transparent: true,
    opacity: 0.58,
  });

  // Dual-layer grounded contact shadow (soft penumbra + tight dark underbody AO)
  const shadowGeo = new THREE.PlaneGeometry(spec.w * 1.5, spec.l * 1.25);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  shadow.position.y = 0.02;
  root.add(shadow);

  const coreShadowGeo = new THREE.PlaneGeometry(spec.w * 1.12, spec.l * 1.02);
  coreShadowGeo.rotateX(-Math.PI / 2);
  const coreShadow = new THREE.Mesh(
    coreShadowGeo,
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  coreShadow.position.y = 0.028;
  root.add(coreShadow);

  // Smooth beveled silhouette profiles replacing boxy rectangles
  if (kind === 'bus') {
    const busBody = createSculptedBodyGeometry(
      [
        [-4.15, 0.36],
        [4.15, 0.36],
        [4.22, 1.4],
        [4.15, 3.05],
        [-3.95, 3.05],
        [-4.2, 2.2],
        [-4.22, 0.9],
      ],
      1.18,
      { bevelThickness: 0.2, bevelSize: 0.09, noseTaper: 0.96, tailTaper: 0.96, crownLift: 0.06 },
    );
    const body = new THREE.Mesh(busBody, bodyMaterial);
    body.castShadow = true;
    body.receiveShadow = true;
    bodyGroup.add(body);

    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.96, 7.82), glassMat);
    glassBand.position.set(0, 2.22, -0.04);
    bodyGroup.add(glassBand);

    const accent = new THREE.Mesh(
      new THREE.BoxGeometry(2.48, 0.2, 8.22),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.3 }),
    );
    accent.position.set(0, 1.38, 0);
    bodyGroup.add(accent);

    const acPod = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 2.3, 6, 12), darkTrimMat);
    acPod.rotation.x = Math.PI / 2;
    acPod.scale.set(2.1, 1, 0.6);
    acPod.position.set(0, 3.16, -0.3);
    bodyGroup.add(acPod);
  } else if (kind === 'van') {
    const vanBody = createSculptedBodyGeometry(
      [
        [-2.55, 0.3],
        [2.5, 0.3],
        [2.58, 1.15],
        [2.45, 2.15],
        [-1.08, 2.18],
        [-1.82, 1.32],
        [-2.58, 1.05],
      ],
      1.04,
      { bevelThickness: 0.2, bevelSize: 0.09, noseTaper: 0.92, tailTaper: 0.96, crownLift: 0.05 },
    );
    const body = new THREE.Mesh(vanBody, bodyMaterial);
    body.castShadow = true;
    body.receiveShadow = true;
    bodyGroup.add(body);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.72, 1.18), glassMat);
    windshield.position.set(0, 1.68, -1.35);
    windshield.rotation.x = 0.56;
    bodyGroup.add(windshield);
  } else if (kind === 'suv') {
    const suvBody = createSculptedBodyGeometry(
      [
        [-2.3, 0.34],
        [2.28, 0.34],
        [2.34, 0.95],
        [2.16, 1.2],
        [-0.95, 1.2],
        [-2.16, 1.08],
        [-2.36, 0.76],
      ],
      1.02,
      { bevelThickness: 0.22, bevelSize: 0.1, noseTaper: 0.89, tailTaper: 0.94, crownLift: 0.055 },
    );
    const body = new THREE.Mesh(suvBody, bodyMaterial);
    body.castShadow = true;
    body.receiveShadow = true;
    bodyGroup.add(body);

    const cabGeo = createSculptedBodyGeometry(
      [
        [-0.96, 1.08],
        [2.02, 1.08],
        [1.82, 1.76],
        [-0.36, 1.76],
      ],
      0.86,
      { bevelThickness: 0.16, bevelSize: 0.055, crownLift: 0.04 },
    );
    const cab = new THREE.Mesh(cabGeo, glassMat);
    cab.castShadow = true;
    bodyGroup.add(cab);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 2.25), bodyMaterial);
    roof.position.set(0, 1.82, 0.72);
    bodyGroup.add(roof);

    // Brushed aluminum SUV roof rails
    const railGeo = new THREE.CapsuleGeometry(0.032, 1.9, 4, 8);
    railGeo.rotateX(Math.PI / 2);
    const rL = new THREE.Mesh(railGeo, chromeMat);
    rL.position.set(-0.68, 1.89, 0.74);
    const rR = new THREE.Mesh(railGeo, chromeMat);
    rR.position.set(0.68, 1.89, 0.74);
    bodyGroup.add(rL, rR);
  } else if (kind === 'coupe') {
    const cBody = createSculptedBodyGeometry(
      [
        [-2.18, 0.24],
        [2.14, 0.24],
        [2.24, 0.56],
        [2.08, 0.86],
        [-0.88, 0.92],
        [-2.04, 0.78],
        [-2.22, 0.5],
      ],
      0.96,
      { bevelThickness: 0.22, bevelSize: 0.1, noseTaper: 0.84, tailTaper: 0.92, crownLift: 0.065 },
    );
    const body = new THREE.Mesh(cBody, bodyMaterial);
    body.castShadow = true;
    body.receiveShadow = true;
    bodyGroup.add(body);

    const cabGeo = createSculptedBodyGeometry(
      [
        [-0.86, 0.8],
        [1.22, 0.78],
        [0.44, 1.3],
        [-0.28, 1.3],
      ],
      0.76,
      { bevelThickness: 0.16, bevelSize: 0.055, crownLift: 0.045 },
    );
    const cab = new THREE.Mesh(cabGeo, glassMat);
    cab.position.z = 0.16;
    cab.castShadow = true;
    bodyGroup.add(cab);

    // Subtle coupe lip spoiler
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.06, 0.18), darkTrimMat);
    lip.position.set(0, 0.9, 2.08);
    lip.rotation.x = -0.2;
    bodyGroup.add(lip);
  } else {
    // Smooth modern sedan
    const sBody = createSculptedBodyGeometry(
      [
        [-2.24, 0.28],
        [2.2, 0.28],
        [2.28, 0.64],
        [2.1, 0.94],
        [-0.96, 0.96],
        [-2.1, 0.84],
        [-2.28, 0.58],
      ],
      0.96,
      { bevelThickness: 0.22, bevelSize: 0.1, noseTaper: 0.87, tailTaper: 0.92, crownLift: 0.06 },
    );
    const body = new THREE.Mesh(sBody, bodyMaterial);
    body.castShadow = true;
    body.receiveShadow = true;
    bodyGroup.add(body);

    const cabGeo = createSculptedBodyGeometry(
      [
        [-0.92, 0.88],
        [1.34, 0.88],
        [0.82, 1.44],
        [-0.36, 1.44],
      ],
      0.8,
      { bevelThickness: 0.16, bevelSize: 0.055, crownLift: 0.045 },
    );
    const cab = new THREE.Mesh(cabGeo, glassMat);
    cab.position.z = 0.14;
    cab.castShadow = true;
    bodyGroup.add(cab);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.07, 1.32), bodyMaterial);
    roof.position.set(0, 1.49, 0.22);
    bodyGroup.add(roof);
  }

  const zOff = spec.l * (kind === 'bus' ? 0.33 : 0.3);
  const xOff = spec.w * 0.48;

  // Close-range LOD interior cabin silhouette (dashboard + twin seat headrests) on cars/SUVs/coupes
  if (kind !== 'bus' && kind !== 'van') {
    const cabY = kind === 'suv' ? 1.1 : 0.86;
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x131720, roughness: 0.92 });
    const dash = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.68, 0.2, 0.36), seatMat);
    dash.position.set(0, cabY + 0.14, -0.45);
    detailGroup.add(dash);
    for (const sx of [-0.34, 0.34]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.1), seatMat);
      seat.position.set(sx, cabY + 0.18, 0.28);
      seat.rotation.x = -0.2;
      const hr = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.08), seatMat);
      hr.position.set(sx, cabY + 0.42, 0.34);
      detailGroup.add(seat, hr);
    }
  }

  // Sculpted side mirrors, door handles, subtle panel gaps & fender wheel-arch flares on cars/SUVs
  if (kind !== 'bus') {
    const ml = createWingMirror(-1, bodyMaterial, darkTrimMat);
    ml.position.set(-spec.w * 0.49, spec.tailY + 0.22, -spec.l * 0.12);
    ml.scale.setScalar(0.84);
    const mr = createWingMirror(1, bodyMaterial, darkTrimMat);
    mr.position.set(spec.w * 0.49, spec.tailY + 0.22, -spec.l * 0.12);
    mr.scale.setScalar(0.84);
    detailGroup.add(ml, mr);

    const handleGeo = new THREE.BoxGeometry(0.03, 0.032, 0.2);
    for (const side of [-1, 1]) {
      const h = new THREE.Mesh(handleGeo, darkTrimMat);
      h.position.set(side * (spec.w * 0.502), spec.tailY + 0.08, 0.18);
      const seamF = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.42, 0.014), seamMat);
      seamF.position.set(side * (spec.w * 0.5), spec.tailY - 0.08, -0.62);
      const seamR = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.42, 0.014), seamMat);
      seamR.position.set(side * (spec.w * 0.5), spec.tailY - 0.08, 0.56);
      detailGroup.add(h, seamF, seamR);
    }

    for (const [ax, az] of [
      [-xOff + 0.03, -zOff],
      [xOff - 0.03, -zOff],
      [-xOff + 0.03, zOff],
      [xOff - 0.03, zOff],
    ]) {
      const arch = createFenderArch(spec.wheelR + 0.06, 0.052, darkTrimMat);
      arch.position.set(ax, spec.wheelR + 0.01, az);
      bodyGroup.add(arch);
    }
  }

  // Contoured lower bumpers, rear diffuser strakes & front radiator grille with chrome trim bar
  const bumperGeo = new THREE.BoxGeometry(spec.w * 0.94, 0.2, 0.18);
  const fBump = new THREE.Mesh(bumperGeo, darkTrimMat);
  fBump.position.set(0, spec.wheelR * 0.72, -spec.l * 0.49);
  const rBump = new THREE.Mesh(bumperGeo, darkTrimMat);
  rBump.position.set(0, spec.wheelR * 0.72, spec.l * 0.49);
  bodyGroup.add(fBump, rBump);

  if (kind !== 'bus') {
    for (let f = -1; f <= 1; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.12), darkTrimMat);
      fin.position.set(f * 0.28, spec.wheelR * 0.64, spec.l * 0.502);
      detailGroup.add(fin);
    }
  }

  const grille = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.56, kind === 'bus' ? 0.34 : 0.22, 0.08), darkTrimMat);
  grille.position.set(0, spec.headY - 0.08, -spec.l * 0.5);
  const grilleTrim = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.5, 0.03, 0.095), chromeMat);
  grilleTrim.position.set(0, spec.headY - 0.04, -spec.l * 0.502);
  detailGroup.add(grille, grilleTrim);

  // Smoked full-width rear taillight housing + LED blades + amber turn indicators + reverse lamps + CHMSL
  const tailHousing = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.88, 0.17, 0.075), smokedMat);
  tailHousing.position.set(0, spec.tailY, spec.l * 0.495);
  bodyGroup.add(tailHousing);

  const tailBridge = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.74, 0.032, 0.04), brakeMaterial);
  tailBridge.position.set(0, spec.tailY + 0.02, spec.l * 0.503);
  bodyGroup.add(tailBridge);

  const lampGeo = new THREE.CapsuleGeometry(0.05, kind === 'bus' ? 0.34 : 0.26, 6, 10);
  lampGeo.rotateZ(Math.PI / 2);

  const tailL = new THREE.Mesh(lampGeo, brakeMaterial);
  tailL.position.set(-spec.w * 0.33, spec.tailY + 0.015, spec.l * 0.506);
  const tailR = new THREE.Mesh(lampGeo, brakeMaterial);
  tailR.position.set(spec.w * 0.33, spec.tailY + 0.015, spec.l * 0.506);
  bodyGroup.add(tailL, tailR);

  // Amber rear turn signals & cool-white reverse lamps
  const indGeo = new THREE.BoxGeometry(0.2, 0.028, 0.045);
  const indL = new THREE.Mesh(indGeo, indicatorLeftMaterial);
  indL.position.set(-spec.w * 0.34, spec.tailY - 0.05, spec.l * 0.506);
  const indR = new THREE.Mesh(indGeo, indicatorRightMaterial);
  indR.position.set(spec.w * 0.34, spec.tailY - 0.05, spec.l * 0.506);
  const revGeo = new THREE.BoxGeometry(0.14, 0.028, 0.045);
  const revL = new THREE.Mesh(revGeo, reverseMat);
  revL.position.set(-spec.w * 0.16, spec.tailY - 0.05, spec.l * 0.506);
  const revR = new THREE.Mesh(revGeo, reverseMat);
  revR.position.set(spec.w * 0.16, spec.tailY - 0.05, spec.l * 0.506);
  detailGroup.add(indL, indR, revL, revR);

  if (kind !== 'bus') {
    const chmsl = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.036, 0.05), brakeMaterial);
    chmsl.position.set(0, kind === 'suv' || kind === 'van' ? 1.72 : 1.32, kind === 'suv' ? 1.98 : kind === 'van' ? 2.46 : 1.24);
    detailGroup.add(chmsl);
  }

  const plateTex = createLicensePlateTexture(plateLabel, '#334155');
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.13, 0.03),
    new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.4, metalness: 0.12 }),
  );
  plate.position.set(0, spec.tailY - 0.22, spec.l * 0.502);
  detailGroup.add(plate);

  // Dual metallic exhaust tips with dark soot interiors
  const exGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.18, 12);
  exGeo.rotateX(Math.PI / 2);
  const exL = new THREE.Mesh(exGeo, chromeMat);
  exL.position.set(-spec.w * 0.28, spec.wheelR * 0.68, spec.l * 0.505);
  const exR = new THREE.Mesh(exGeo, chromeMat);
  exR.position.set(spec.w * 0.28, spec.wheelR * 0.68, spec.l * 0.505);
  detailGroup.add(exL, exR);

  // Two clearly separated recessed LED projector headlights on every traffic vehicle
  const tHeadHousingGeo = new THREE.BoxGeometry(kind === 'bus' ? 0.56 : 0.46, 0.12, 0.12);
  const tShroudGeo = new THREE.TorusGeometry(0.038, 0.007, 6, 14);
  const tEmitterGeo = new THREE.CylinderGeometry(0.028, 0.03, 0.04, 12);
  tEmitterGeo.rotateX(Math.PI / 2);
  const tCoverGeo = new THREE.BoxGeometry(kind === 'bus' ? 0.54 : 0.44, 0.11, 0.015);
  for (const side of [-1, 1]) {
    const hGrp = new THREE.Group();
    hGrp.position.set(side * (spec.w * 0.34), spec.headY, -spec.l * 0.495);
    hGrp.rotation.y = side * (kind === 'bus' ? -0.05 : -0.18);
    hGrp.add(new THREE.Mesh(tHeadHousingGeo, headHousingMat));
    const drl = new THREE.Mesh(new THREE.BoxGeometry(kind === 'bus' ? 0.46 : 0.38, 0.016, 0.024), headMat);
    drl.position.set(0, 0.036, -0.052);
    hGrp.add(drl);
    for (const px of [-0.085, 0.085]) {
      const sh = new THREE.Mesh(tShroudGeo, chromeMat);
      sh.position.set(px, -0.006, -0.052);
      const em = new THREE.Mesh(tEmitterGeo, headMat);
      em.position.set(px, -0.006, -0.045);
      hGrp.add(sh, em);
    }
    const cov = new THREE.Mesh(tCoverGeo, headCoverMat);
    cov.position.set(0, 0, -0.064);
    hGrp.add(cov);
    bodyGroup.add(hGrp);
  }

  // Smooth treaded LatheGeometry wheels with drilled brake rotors & alloy spoke rims
  const wheelGeo = createSmoothTireGeometry(spec.wheelR, 0.29, 22);
  const wheelMat = new THREE.MeshStandardMaterial({
    color: shared?.tireTreadMap ? 0xffffff : 0x16191e,
    map: shared?.tireTreadMap,
    normalMap: shared?.tireTreadNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.88,
  });
  const rotorGeo = new THREE.CylinderGeometry(spec.wheelR * 0.48, spec.wheelR * 0.48, 0.24, 16);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotorMat = new THREE.MeshStandardMaterial({
    color: shared?.brakeRotorMap ? 0xcfd8e3 : 0x8994a6,
    map: shared?.brakeRotorMap,
    metalness: 0.88,
    roughness: 0.3,
  });
  const rimGeo = new THREE.CylinderGeometry(spec.wheelR * 0.6, spec.wheelR * 0.6, 0.3, 18, 1, true);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d7e2, metalness: 0.92, roughness: 0.18 });
  const spokeBarGeo = new THREE.BoxGeometry(0.315, spec.wheelR * 1.12, 0.056);
  const hubGeo = new THREE.CylinderGeometry(spec.wheelR * 0.14, spec.wheelR * 0.16, 0.32, 12);
  hubGeo.rotateZ(Math.PI / 2);

  const wheels: THREE.Object3D[] = [];
  for (const [wx, wz] of [
    [-xOff, -zOff],
    [xOff, -zOff],
    [-xOff, zOff],
    [xOff, zOff],
  ]) {
    const wg = new THREE.Group();
    wg.position.set(wx, spec.wheelR, wz);
    wg.add(new THREE.Mesh(wheelGeo, wheelMat));
    wg.add(new THREE.Mesh(rimGeo, darkTrimMat));
    wg.add(new THREE.Mesh(rotorGeo, rotorMat));
    wg.add(new THREE.Mesh(hubGeo, rimMat));
    for (let s = 0; s < 5; s++) {
      const sp = new THREE.Mesh(spokeBarGeo, rimMat);
      sp.rotation.x = (s * Math.PI) / 5;
      wg.add(sp);
    }
    root.add(wg);
    wheels.push(wg);
  }

  return {
    root,
    bodyGroup,
    detailGroup,
    kind,
    wheels,
    bodyMaterial,
    brakeMaterial,
    headlightMaterial: headMat,
    indicatorLeftMaterial,
    indicatorRightMaterial,
    halfWidth: spec.w * 0.5,
    halfLength: spec.l * 0.5,
  };
}

export function buildNitroPickup(): THREE.Group {
  const group = new THREE.Group();

  const coreMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.55,
    roughness: 0.12,
    metalness: 0.45,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const capMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.88,
    roughness: 0.22,
  });

  const core = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.72, 10, 18), coreMat);
  core.position.y = 1.05;
  group.add(core);

  const ringTop = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 10, 20), capMat);
  ringTop.rotation.x = Math.PI / 2;
  ringTop.position.y = 1.38;
  const ringBot = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 10, 20), capMat);
  ringBot.rotation.x = Math.PI / 2;
  ringBot.position.y = 0.72;
  group.add(ringTop, ringBot);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.7, 0.048, 12, 32),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.88 }),
  );
  halo.position.y = 1.05;
  halo.rotation.x = Math.PI / 2;
  group.add(halo);

  return group;
}
