import * as THREE from 'three';
import type { CarId } from './types';
import type { PlayerCarRig, VehicleSharedTextures } from './vehicles';
import { createLicensePlateTexture } from './textures';

export function isBikeId(carId: CarId): boolean {
  return carId === 'apex_rr' || carId === 'ducato_v4' || carId === 'cruiser_x' || carId === 'ninja_ev';
}

function createMotoTireGeometry(radius: number, width: number, radialSegs = 28): THREE.BufferGeometry {
  const hw = width * 0.5;
  const innerR = radius * 0.68;
  // Motorcycles have a rounded sport-profile carcass crown for leaning corners
  const pts = [
    new THREE.Vector2(innerR, -hw * 0.85),
    new THREE.Vector2(radius * 0.82, -hw * 0.96),
    new THREE.Vector2(radius * 0.91, -hw * 0.88),
    new THREE.Vector2(radius * 0.97, -hw * 0.58),
    new THREE.Vector2(radius * 1.004, -hw * 0.24),
    new THREE.Vector2(radius * 1.01, 0),
    new THREE.Vector2(radius * 1.004, hw * 0.24),
    new THREE.Vector2(radius * 0.97, hw * 0.58),
    new THREE.Vector2(radius * 0.91, hw * 0.88),
    new THREE.Vector2(radius * 0.82, hw * 0.96),
    new THREE.Vector2(innerR, hw * 0.85),
    new THREE.Vector2(innerR, -hw * 0.85),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createMotoWheel(
  radius: number,
  width: number,
  rimMat: THREE.MeshStandardMaterial,
  caliperColor: number,
  spokes: number,
  aeroDisc: boolean,
  dualRotor: boolean,
  shared?: VehicleSharedTextures,
): THREE.Group {
  const wheel = new THREE.Group();

  const tireMat = new THREE.MeshStandardMaterial({
    color: shared?.tireTreadMap ? 0xffffff : 0x14171c,
    map: shared?.tireTreadMap,
    normalMap: shared?.tireTreadNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.9,
    metalness: 0.04,
  });
  const tire = new THREE.Mesh(createMotoTireGeometry(radius, width), tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);

  const rimR = radius * 0.69;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR, rimR, width * 0.72, 24, 1, true),
    rimMat,
  );
  barrel.rotation.z = Math.PI / 2;
  wheel.add(barrel);

  // Outer lip accent rings
  const lipGeo = new THREE.TorusGeometry(rimR * 0.99, radius * 0.025, 8, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lipL = new THREE.Mesh(lipGeo, rimMat);
  lipL.position.x = -width * 0.36;
  const lipR = new THREE.Mesh(lipGeo, rimMat);
  lipR.position.x = width * 0.36;
  wheel.add(lipL, lipR);

  // Hub
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x1c212b, metalness: 0.85, roughness: 0.3 });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.14, radius * 0.14, width * 0.85, 14), hubMat);
  hub.rotation.z = Math.PI / 2;
  wheel.add(hub);

  if (aeroDisc) {
    const discMat = new THREE.MeshStandardMaterial({
      color: shared?.carbonMap ? 0xffffff : 0x171c24,
      map: shared?.carbonMap,
      metalness: 0.52,
      roughness: 0.3,
    });
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.92, rimR * 0.92, width * 0.32, 22), discMat);
    cover.rotation.z = Math.PI / 2;
    wheel.add(cover);
  } else {
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.24, radius * 0.055, rimR * 1.05),
        rimMat,
      );
      spoke.position.set(0, Math.sin(a) * (rimR * 0.48), Math.cos(a) * (rimR * 0.48));
      spoke.rotation.x = -a;
      wheel.add(spoke);
    }
  }

  // Drilled stainless brake rotor(s) & radial caliper(s)
  const rotorMat = new THREE.MeshStandardMaterial({
    color: shared?.brakeRotorMap ? 0xffffff : 0x9aa4b2,
    map: shared?.brakeRotorMap,
    metalness: 0.9,
    roughness: 0.24,
  });
  const rotorSides = dualRotor ? [-1, 1] : [1];
  const rotorGeo = new THREE.RingGeometry(radius * 0.22, radius * 0.49, 24);
  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperColor,
    metalness: 0.65,
    roughness: 0.26,
  });
  for (const s of rotorSides) {
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    rotor.position.x = s * (width * 0.42 + 0.015);
    wheel.add(rotor);

    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.075), caliperMat);
    cal.position.set(s * (width * 0.42 + 0.02), radius * 0.14, -radius * 0.36);
    wheel.add(cal);
  }

  return wheel;
}

function addBikeRider(
  parent: THREE.Group,
  style: 'tuck' | 'street' | 'cruiser' | 'hyper',
  accentHex: number,
  jacketMat: THREE.MeshPhysicalMaterial,
  helmetPaintMat: THREE.MeshPhysicalMaterial,
): void {
  const rider = new THREE.Group();
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.62, metalness: 0.12 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.48, metalness: 0.22 });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: style === 'hyper' ? 0x0b2238 : 0x080c14,
    emissive: style === 'hyper' ? 0x0c4a6e : 0x000000,
    emissiveIntensity: style === 'hyper' ? 0.55 : 0,
    metalness: 0.68,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.32, metalness: 0.55 });

  // Posture parameters tailored per bike archetype
  const hipY = style === 'cruiser' ? 0.72 : style === 'street' ? 0.88 : 0.91;
  const hipZ = style === 'cruiser' ? 0.34 : style === 'street' ? 0.24 : 0.3;
  const torsoTilt = style === 'cruiser' ? -0.14 : style === 'street' ? 0.48 : style === 'tuck' ? 0.92 : 1.0;
  const torsoY = style === 'cruiser' ? 0.98 : style === 'street' ? 1.12 : 1.08;
  const torsoZ = style === 'cruiser' ? 0.38 : style === 'street' ? 0.12 : 0.06;
  const headY = style === 'cruiser' ? 1.29 : style === 'street' ? 1.38 : 1.28;
  const headZ = style === 'cruiser' ? 0.34 : style === 'street' ? -0.04 : -0.22;
  const gripY = style === 'cruiser' ? 1.02 : style === 'street' ? 1.06 : 0.9;
  const gripZ = style === 'cruiser' ? -0.2 : style === 'street' ? -0.34 : -0.44;
  const gripX = style === 'cruiser' ? 0.34 : style === 'street' ? 0.35 : 0.26;
  const pegY = style === 'cruiser' ? 0.42 : 0.46;
  const pegZ = style === 'cruiser' ? -0.16 : style === 'street' ? 0.26 : 0.34;

  // Pelvis
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.28), leatherMat);
  pelvis.position.set(0, hipY, hipZ);
  pelvis.castShadow = true;
  rider.add(pelvis);

  // Armored Torso with race hump on sport/hyper bikes
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, torsoY, torsoZ);
  torsoGroup.rotation.x = -torsoTilt;

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.28, 6, 12), jacketMat);
  torso.scale.set(1.18, 1.0, 0.8);
  torso.castShadow = true;
  torsoGroup.add(torso);

  // Back protector stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.04), accentMat);
  stripe.position.set(0, 0.02, 0.13);
  torsoGroup.add(stripe);

  if (style === 'tuck' || style === 'hyper') {
    const aeroHump = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.18, 5, 10), accentMat);
    aeroHump.position.set(0, 0.1, 0.145);
    aeroHump.scale.set(0.95, 1.0, 0.72);
    torsoGroup.add(aeroHump);
  }
  rider.add(torsoGroup);

  // Full-face aero helmet
  const helmetGroup = new THREE.Group();
  helmetGroup.position.set(0, headY, headZ);
  helmetGroup.rotation.x = style === 'cruiser' ? 0.04 : 0.24;

  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.148, 16, 14), helmetPaintMat);
  shell.scale.set(0.92, 0.96, 1.12);
  shell.castShadow = true;
  helmetGroup.add(shell);

  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.142, 14, 10, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.28, Math.PI * 0.32),
    visorMat,
  );
  visor.rotation.y = Math.PI;
  visor.position.set(0, 0.01, -0.02);
  helmetGroup.add(visor);

  if (style === 'tuck' || style === 'hyper') {
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.11), accentMat);
    spoiler.position.set(0, 0.05, 0.16);
    spoiler.rotation.x = -0.2;
    helmetGroup.add(spoiler);
  }
  rider.add(helmetGroup);

  // Arms gripping handlebars + Legs hugging tank down to footpegs
  for (const side of [-1, 1]) {
    // Upper shoulder pad
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), jacketMat);
    shoulder.position.set(side * 0.21, torsoY + (style === 'cruiser' ? 0.13 : 0.04), torsoZ - (style === 'cruiser' ? 0.02 : 0.12));
    rider.add(shoulder);

    // Arm tube from shoulder to handlebar grip
    const pStart = shoulder.position.clone();
    const pEnd = new THREE.Vector3(side * gripX, gripY, gripZ);
    const pMid = pStart.clone().lerp(pEnd, 0.52);
    pMid.x += side * 0.06;
    pMid.y -= 0.04;
    const armCurve = new THREE.CatmullRomCurve3([pStart, pMid, pEnd]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 10, 0.052, 8, false), jacketMat);
    arm.castShadow = true;
    rider.add(arm);

    // Glove
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), leatherMat);
    glove.position.copy(pEnd);
    rider.add(glove);

    // Knee/leg curve from pelvis to footpeg
    const legStart = new THREE.Vector3(side * 0.14, hipY - 0.02, hipZ - 0.04);
    const knee = new THREE.Vector3(side * 0.24, style === 'cruiser' ? 0.62 : 0.67, style === 'cruiser' ? 0.0 : -0.02);
    const foot = new THREE.Vector3(side * 0.21, pegY, pegZ);
    const legCurve = new THREE.CatmullRomCurve3([legStart, knee, foot]);
    const leg = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 10, 0.068, 8, false), leatherMat);
    leg.castShadow = true;
    rider.add(leg);

    const kneeSlider = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.07, 0.08), accentMat);
    kneeSlider.position.copy(knee).add(new THREE.Vector3(side * 0.052, -0.01, 0));
    rider.add(kneeSlider);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.095, 0.22), bootMat);
    boot.position.copy(foot).add(new THREE.Vector3(0, -0.02, -0.04));
    boot.castShadow = true;
    rider.add(boot);
  }

  parent.add(rider);
}

export function buildPlayerBike(
  carId: CarId,
  paintHex: number,
  stripeHex: number,
  rimHex: number,
  underglowHex: number,
  shadowTexture: THREE.Texture,
  shared?: VehicleSharedTextures,
): PlayerCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const isCruiser = carId === 'cruiser_x';
  const isNaked = carId === 'ducato_v4';
  const isHyperEv = carId === 'ninja_ev';
  const isSuper = carId === 'apex_rr';

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: 0.76,
    roughness: 0.16,
    normalMap: shared?.paintNormalMap,
    normalScale: new THREE.Vector2(0.08, 0.08),
    clearcoat: 1.0,
    clearcoatRoughness: 0.045,
    envMapIntensity: 1.48,
  });

  const stripeMaterial = new THREE.MeshStandardMaterial({
    color: stripeHex,
    metalness: 0.45,
    roughness: 0.22,
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: rimHex,
    metalness: 0.94,
    roughness: 0.16,
    envMapIntensity: 1.5,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: shared?.carbonMap ? 0xffffff : 0x151920,
    map: shared?.carbonMap,
    metalness: 0.46,
    roughness: 0.34,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: isNaked ? 0xcf1f32 : isHyperEv ? 0x1e293b : 0x222730,
    metalness: 0.82,
    roughness: 0.28,
  });

  const goldForkMat = new THREE.MeshStandardMaterial({
    color: isCruiser ? 0xdde5ee : isHyperEv ? 0x38bdf8 : 0xd4a448,
    metalness: 0.94,
    roughness: 0.16,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf5,
    metalness: 0.96,
    roughness: 0.09,
  });

  const burntTiMat = new THREE.MeshStandardMaterial({
    color: 0x6788c8,
    metalness: 0.94,
    roughness: 0.16,
  });

  const darkEngineMat = new THREE.MeshStandardMaterial({
    color: 0x1f242e,
    metalness: 0.72,
    roughness: 0.42,
  });

  const seatMat = new THREE.MeshStandardMaterial({
    color: isCruiser ? 0x452617 : 0x181a20,
    roughness: 0.88,
    metalness: 0.04,
  });

  const windscreenMat = new THREE.MeshPhysicalMaterial({
    color: isHyperEv ? 0x0a2540 : 0x080d18,
    metalness: 0.22,
    roughness: 0.03,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.62,
  });

  const brakeLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xff2233,
    emissive: 0xff1e2d,
    emissiveIntensity: 1.6,
    roughness: 0.16,
  });

  const reverseLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xf8fafc,
    emissiveIntensity: 0.1,
    roughness: 0.2,
  });

  const indicatorLeftMaterial = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xff9f0a,
    emissiveIntensity: 0.14,
    roughness: 0.22,
  });

  const indicatorRightMaterial = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xff9f0a,
    emissiveIntensity: 0.14,
    roughness: 0.22,
  });

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: 0xf8fbff,
    emissive: 0xeef5ff,
    emissiveIntensity: 1.5,
    roughness: 0.08,
    metalness: 0.15,
  });

  const headlightDrlMaterial = new THREE.MeshStandardMaterial({
    color: isHyperEv ? 0xbae6fd : 0xf4f8ff,
    emissive: isHyperEv ? 0x38bdf8 : 0xeef5ff,
    emissiveIntensity: 1.15,
    roughness: 0.12,
  });

  // Wheel & wheelbase geometry per bike archetype
  const frontR = isCruiser ? 0.34 : 0.32;
  const frontW = isCruiser ? 0.14 : 0.125;
  const rearR = isCruiser ? 0.34 : 0.33;
  const rearW = isCruiser ? 0.24 : 0.195;
  const frontZ = isCruiser ? -0.96 : -0.78;
  const rearZ = isCruiser ? 0.88 : 0.78;

  const wheels: THREE.Group[] = [];
  const frontWheelPivots: THREE.Group[] = [];

  // Rear wheel + cast swingarm
  const rearWheel = createMotoWheel(
    rearR,
    rearW,
    rimMaterial,
    isSuper ? 0xe11d48 : isHyperEv ? 0x38bdf8 : 0xd97706,
    isCruiser ? 5 : 6,
    isHyperEv,
    false,
    shared,
  );
  rearWheel.position.set(0, rearR, rearZ);
  rearWheel.castShadow = true;
  bodyGroup.add(rearWheel);
  wheels.push(rearWheel);

  // Swingarm arms connecting frame pivot to rear axle
  const swingLen = rearZ - 0.18;
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.08, swingLen), isHyperEv ? carbonMat : frameMat);
    arm.position.set(side * (rearW * 0.5 + 0.055), rearR + 0.02, 0.18 + swingLen * 0.5);
    arm.rotation.x = 0.08;
    arm.castShadow = true;
    bodyGroup.add(arm);
  }
  // Rear monoshock coil
  const shock = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.28, 10),
    new THREE.MeshStandardMaterial({ color: isNaked ? 0xf59e0b : 0xef4444, roughness: 0.3, metalness: 0.6 }),
  );
  shock.position.set(0, 0.52, 0.38);
  shock.rotation.x = -0.58;
  bodyGroup.add(shock);

  // Rear tire hugger fender
  const hugger = new THREE.Mesh(
    new THREE.CylinderGeometry(rearR + 0.035, rearR + 0.035, rearW * 0.9, 16, 1, true, Math.PI * 0.1, Math.PI * 0.58),
    carbonMat,
  );
  hugger.rotation.z = Math.PI / 2;
  hugger.position.set(0, rearR, rearZ);
  bodyGroup.add(hugger);

  // Front steering assembly (forks + handlebars + front wheel turn together!)
  const steerPivot = new THREE.Group();
  steerPivot.position.set(0, isCruiser ? 0.88 : 0.84, frontZ + (isCruiser ? 0.34 : 0.22));
  bodyGroup.add(steerPivot);
  frontWheelPivots.push(steerPivot);

  const forkLen = isCruiser ? 0.72 : 0.62;
  const forkRake = isCruiser ? 0.44 : 0.34;
  const forkGroup = new THREE.Group();
  forkGroup.rotation.x = forkRake;
  steerPivot.add(forkGroup);

  for (const side of [-1, 1]) {
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, forkLen * 0.56, 10), goldForkMat);
    upper.position.set(side * 0.115, -forkLen * 0.2, 0);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, forkLen * 0.54, 10), chromeMat);
    lower.position.set(side * 0.115, -forkLen * 0.62, 0);
    forkGroup.add(upper, lower);
  }
  // Upper & lower triple clamps
  const clampTop = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.036, 0.11), carbonMat);
  clampTop.position.set(0, 0.02, 0);
  const clampBot = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.038, 0.12), frameMat);
  clampBot.position.set(0, -0.18, 0);
  forkGroup.add(clampTop, clampBot);

  // Handlebars / clip-ons + lever grips + digital TFT dash
  const barWidth = isCruiser ? 0.74 : isNaked ? 0.74 : 0.56;
  const barY = isCruiser ? 0.16 : isNaked ? 0.12 : 0.05;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, barWidth, 10), darkEngineMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, barY, 0.04);
  steerPivot.add(bar);

  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.12, 8), seatMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(side * (barWidth * 0.44), barY, 0.04);
    steerPivot.add(grip);

    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.11, 0.016), darkEngineMat);
    mirrorStem.position.set(side * (barWidth * 0.36), barY + 0.07, 0.0);
    mirrorStem.rotation.z = -side * 0.4;
    const mirrorHead = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.048, 0.025), carbonMat);
    mirrorHead.position.set(side * (barWidth * 0.42), barY + 0.12, -0.02);
    steerPivot.add(mirrorStem, mirrorHead);
  }

  // Digital cockpit TFT cluster
  const tft = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.085, 0.025),
    new THREE.MeshStandardMaterial({
      color: 0x0b1526,
      emissive: isHyperEv ? 0x38bdf8 : 0xf59e0b,
      emissiveIntensity: 0.75,
      roughness: 0.15,
    }),
  );
  tft.position.set(0, barY + 0.05, -0.1);
  tft.rotation.x = -0.65;
  steerPivot.add(tft);

  // Front wheel placed cleanly at the bottom of the forks at y = frontR in world space
  const frontWheel = createMotoWheel(
    frontR,
    frontW,
    rimMaterial,
    isSuper ? 0xe11d48 : isHyperEv ? 0x38bdf8 : 0xd97706,
    isCruiser ? 5 : 6,
    false,
    true,
    shared,
  );
  frontWheel.position.set(0, -(isCruiser ? 0.88 - frontR : 0.84 - frontR), isCruiser ? -0.34 : -0.22);
  frontWheel.castShadow = true;
  steerPivot.add(frontWheel);
  wheels.push(frontWheel);

  // Front wheel mudguard fender
  const fFender = new THREE.Mesh(
    new THREE.CylinderGeometry(frontR + 0.028, frontR + 0.028, frontW * 1.15, 14, 1, true, Math.PI * 0.25, Math.PI * 0.48),
    paintMaterial,
  );
  fFender.rotation.z = Math.PI / 2;
  fFender.position.copy(frontWheel.position);
  steerPivot.add(fFender);

  // Engine core / Battery core + Radiator + Frame
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.46), darkEngineMat);
  engineBlock.position.set(0, isCruiser ? 0.45 : 0.5, 0.04);
  engineBlock.castShadow = true;
  bodyGroup.add(engineBlock);

  if (isCruiser) {
    // Bold air-cooled V-twin cylinders with machined cooling fins
    for (const ang of [-0.42, 0.42]) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.28, 12), chromeMat);
      cyl.position.set(0, 0.56, 0.04 + Math.sin(ang) * 0.18);
      cyl.rotation.x = ang;
      bodyGroup.add(cyl);
    }
  } else if (isHyperEv) {
    // Brushed aluminum ribbed EV battery pack
    for (let i = -2; i <= 2; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.032, 0.48), chromeMat);
      rib.position.set(0, 0.5 + i * 0.068, 0.02);
      bodyGroup.add(rib);
    }
  } else {
    // Exposed radiator + oil cooler
    const rad = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.24, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.78, roughness: 0.38 }),
    );
    rad.position.set(0, 0.54, -0.34);
    rad.rotation.x = 0.2;
    bodyGroup.add(rad);
  }

  // Sculpted tubular trellis frame for streetfighter / superbike
  if (isNaked || isSuper) {
    for (const side of [-1, 1]) {
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.055, 0.72), frameMat);
      spar.position.set(side * 0.185, 0.73, -0.05);
      spar.rotation.x = 0.22;
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.034, 0.48), frameMat);
      strut.position.set(side * 0.18, 0.62, 0.12);
      strut.rotation.x = -0.36;
      bodyGroup.add(spar, strut);
    }
  }

  // Sculpted fuel tank + side fairings per archetype
  if (isSuper || isHyperEv) {
    // Full aerodynamic fairing body
    const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.34, 6, 14), paintMaterial);
    nose.rotation.x = Math.PI / 2 - 0.18;
    nose.scale.set(1.08, 1.0, 0.88);
    nose.position.set(0, 0.84, -0.52);
    nose.castShadow = true;
    bodyGroup.add(nose);

    const screen = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), windscreenMat);
    screen.scale.set(0.95, 0.78, 1.65);
    screen.position.set(0, 0.99, -0.45);
    screen.rotation.x = 0.58;
    bodyGroup.add(screen);

    for (const side of [-1, 1]) {
      // Sculpted side fairing panels
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.72), paintMaterial);
      panel.position.set(side * 0.21, 0.66, -0.18);
      panel.rotation.x = 0.12;
      panel.castShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.09, 0.58), stripeMaterial);
      stripe.position.set(side * 0.212, 0.62, -0.2);
      stripe.rotation.x = -0.22;
      // MotoGP aerodynamic front winglet canards
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.14), carbonMat);
      wing.position.set(side * 0.27, 0.76, -0.48);
      wing.rotation.z = side * -0.18;
      bodyGroup.add(panel, stripe, wing);
    }

    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.36, 6, 14), paintMaterial);
    tank.rotation.x = Math.PI / 2;
    tank.scale.set(1.12, 1.0, 0.88);
    tank.position.set(0, 0.9, -0.02);
    tank.castShadow = true;
    bodyGroup.add(tank);

    const bellyPan = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.62), carbonMat);
    bellyPan.position.set(0, 0.34, -0.02);
    bodyGroup.add(bellyPan);
  } else if (isNaked) {
    // Muscular exposed streetfighter fuel tank + sharp side shrouds
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.34, 6, 14), paintMaterial);
    tank.rotation.x = Math.PI / 2;
    tank.scale.set(1.18, 1.0, 0.88);
    tank.position.set(0, 0.91, -0.04);
    tank.castShadow = true;
    bodyGroup.add(tank);

    for (const side of [-1, 1]) {
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.26, 0.38), stripeMaterial);
      shroud.position.set(side * 0.22, 0.78, -0.26);
      shroud.rotation.x = -0.3;
      bodyGroup.add(shroud);
    }
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.2), carbonMat);
    mask.position.set(0, 0.86, -0.58);
    mask.rotation.x = -0.24;
    bodyGroup.add(mask);
  } else {
    // Teardrop glossy cruiser tank + chrome badge
    const tank = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), paintMaterial);
    tank.scale.set(0.95, 0.72, 1.48);
    tank.position.set(0, 0.84, -0.14);
    tank.castShadow = true;
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.045, 0.14), chromeMat);
    badge.position.set(0.23, 0.86, -0.16);
    const badgeL = badge.clone();
    badgeL.position.x = -0.23;
    bodyGroup.add(tank, badge, badgeL);
  }

  // Stepped rider seat + tail cowl + rear subframe
  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(isCruiser ? 0.32 : 0.26, 0.08, isCruiser ? 0.42 : 0.36),
    seatMat,
  );
  seat.position.set(0, isCruiser ? 0.68 : 0.82, isCruiser ? 0.34 : 0.32);
  seat.castShadow = true;
  bodyGroup.add(seat);

  const tailY = isCruiser ? 0.71 : 0.94;
  const tailZ = isCruiser ? 0.78 : 0.78;
  const tailCowl = new THREE.Mesh(
    new THREE.BoxGeometry(isCruiser ? 0.28 : 0.22, isCruiser ? 0.09 : 0.13, isCruiser ? 0.42 : 0.5),
    paintMaterial,
  );
  tailCowl.position.set(0, tailY, tailZ);
  tailCowl.rotation.x = isCruiser ? -0.16 : 0.28;
  tailCowl.castShadow = true;
  bodyGroup.add(tailCowl);

  // License plate under tail tidy
  const plateTex = createLicensePlateTexture('APEX 01');
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.4, metalness: 0.2 });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.11), plateMat);
  plate.position.set(0, tailY - 0.13, tailZ + 0.18);
  plate.rotation.x = 0.32;
  bodyGroup.add(plate);

  // Exhaust pipe(s) + nitro flame anchors
  const flameMatOuter = new THREE.MeshBasicMaterial({
    color: isHyperEv ? 0x38bdf8 : 0x38bdf8,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameGeo = new THREE.ConeGeometry(0.065, 0.72, 8);
  flameGeo.rotateX(Math.PI / 2);
  const nitroFlames = new THREE.Group();
  nitroFlames.visible = false;
  const flameLeft = new THREE.Mesh(flameGeo, flameMatOuter);
  const flameRight = new THREE.Mesh(flameGeo, flameMatOuter);

  if (isCruiser) {
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.92, 10), side > 0 ? chromeMat : burntTiMat);
      pipe.rotation.x = Math.PI / 2 - 0.05;
      pipe.position.set(side * 0.21, 0.36 + (side > 0 ? 0.06 : 0), 0.48);
      pipe.castShadow = true;
      bodyGroup.add(pipe);
    }
    flameLeft.position.set(-0.21, 0.36, 1.3);
    flameRight.position.set(0.21, 0.42, 1.3);
  } else {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.44, 12), burntTiMat);
    can.rotation.x = Math.PI / 2 - 0.26;
    can.position.set(0.19, 0.56, 0.62);
    can.castShadow = true;
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.06, 12), carbonMat);
    tip.rotation.x = Math.PI / 2 - 0.26;
    tip.position.set(0.19, 0.62, 0.84);
    bodyGroup.add(can, tip);

    flameLeft.position.set(0.19, 0.64, 1.2);
    flameRight.position.set(0.19, 0.64, 1.2);
    flameRight.scale.set(0.65, 0.65, 1.15);
  }
  nitroFlames.add(flameLeft, flameRight);
  bodyGroup.add(nitroFlames);

  // Rear LED tail light + amber indicators + subtle tail halo
  const tailLed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.04), brakeLightMaterial);
  tailLed.position.set(0, tailY + 0.03, tailZ + 0.25);
  const indL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.025, 0.03), indicatorLeftMaterial);
  indL.position.set(-0.15, tailY - 0.04, tailZ + 0.2);
  const indR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.025, 0.03), indicatorRightMaterial);
  indR.position.set(0.15, tailY - 0.04, tailZ + 0.2);
  bodyGroup.add(tailLed, indL, indR);

  const tailHaloMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    color: 0xff1f30,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const tailHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.45), tailHaloMaterial);
  tailHalo.position.set(0, tailY + 0.02, tailZ + 0.29);
  bodyGroup.add(tailHalo);

  // Front Dual LED Projector Headlights (5800K) + ECE Cutoff SpotLights
  const headY = isCruiser ? 0.84 : 0.86;
  const headZ = isCruiser ? -0.68 : -0.69;
  const headOffsetX = isCruiser ? 0.055 : 0.095;
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x11151d, metalness: 0.82, roughness: 0.25 });

  if (isCruiser) {
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.095, 0.13, 16), housingMat);
    bucket.rotation.x = Math.PI / 2;
    bucket.position.set(0, headY, headZ + 0.04);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.012, 8, 22), headlightDrlMaterial);
    haloRing.position.set(0, headY, headZ - 0.025);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.088, 16), headlightMaterial);
    lens.rotation.y = Math.PI;
    lens.position.set(0, headY, headZ - 0.026);
    bodyGroup.add(bucket, haloRing, lens);
  } else {
    for (const side of [-1, 1]) {
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.058, 0.06), housingMat);
      bezel.position.set(side * headOffsetX, headY, headZ);
      const proj = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), headlightMaterial);
      proj.position.set(side * headOffsetX, headY, headZ - 0.025);
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.015, 0.02), headlightDrlMaterial);
      drl.position.set(side * (headOffsetX + 0.01), headY + 0.032, headZ - 0.024);
      drl.rotation.z = side * 0.22;
      bodyGroup.add(bezel, proj, drl);
    }
  }

  const headlightTargetBaseX = 0.85;
  const headlightTargetBaseY = -0.35;
  const headlightTargetBaseZ = -34;
  const headlightSpotLeft = new THREE.SpotLight(0xf4f8ff, 0, 78, 0.62, 0.48, 1.6);
  headlightSpotLeft.position.set(-headOffsetX, headY + 0.02, headZ - 0.08);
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
  headlightSpotRight.position.set(headOffsetX, headY + 0.02, headZ - 0.08);
  if (shared?.headlightPatternMap) headlightSpotRight.map = shared.headlightPatternMap;
  headlightSpotRight.castShadow = false;

  const headlightTargetRight = new THREE.Object3D();
  headlightTargetRight.position.set(headlightTargetBaseX, headlightTargetBaseY, headlightTargetBaseZ);
  headlightSpotRight.target = headlightTargetRight;

  bodyGroup.add(headlightSpotLeft, headlightTargetLeft, headlightSpotRight, headlightTargetRight);

  // Add articulated rider!
  const riderJacketMat = new THREE.MeshPhysicalMaterial({
    color: isCruiser ? 0x291c15 : isNaked ? 0x1e2430 : 0x1a1d24,
    roughness: 0.55,
    metalness: 0.14,
    clearcoat: 0.25,
  });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: 0.68,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  addBikeRider(
    bodyGroup,
    isCruiser ? 'cruiser' : isNaked ? 'street' : isHyperEv ? 'hyper' : 'tuck',
    isHyperEv ? 0x38bdf8 : stripeHex,
    riderJacketMat,
    helmetMat,
  );

  // Grounded contact shadow & optional underglow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 2.55),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      color: 0x04070d,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  const underglowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 2.15),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      color: underglowHex || 0x38bdf8,
      transparent: true,
      opacity: underglowHex ? 0.55 : 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  underglowMesh.rotation.x = -Math.PI / 2;
  underglowMesh.position.y = 0.025;
  underglowMesh.visible = underglowHex !== 0;
  root.add(underglowMesh);

  return {
    root,
    bodyGroup,
    carId,
    isBike: true,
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
    steeringWheel: null,
    wheels,
    frontWheelPivots,
    nitroFlames,
    flameLeft,
    flameRight,
  };
}
