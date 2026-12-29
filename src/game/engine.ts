import * as THREE from 'three';
import { RacingAudio } from './audio';
import {
  createAtmosphericSkyMaterial,
  createBushClusterGeometry,
  createCurvedLampPoleGeometry,
  createGrassTuftGeometry,
  createOceanWaterMaterial,
  createOrganicMountainRange,
  createPineFoliageGeometry,
  createPineTrunkGeometry,
  createSmoothBoulderGeometry,
  createUmbrellaPineFoliageGeometry,
  createUmbrellaPineTrunkGeometry,
} from './geometry';
import {
  createBarkTextures,
  createBrakeRotorTexture,
  createCarbonWeaveTexture,
  createCarPaintNormalTexture,
  createChevronSignTexture,
  createCliffTextures,
  createCoastalShrubTexture,
  createContactShadowTexture,
  createGantryBannerTexture,
  createGlowSpriteTexture,
  createGrassTuftTexture,
  createHeadlightPatternTexture,
  createHighwaySignTexture,
  createLampPoolTexture,
  createPineBranchTexture,
  createReflectionEnvTexture,
  createRoadTextures,
  createSandTextures,
  createTireTreadTextures,
  createUmbrellaCrownTexture,
} from './textures';
import {
  CAR_PAINTS,
  CAR_SPECS,
  LANE_CENTERS,
  MAPS,
  MAX_PLAYER_LATERAL,
  RIM_OPTIONS,
  ROAD_WIDTH,
  TIME_THEMES,
  UNDERGLOW_OPTIONS,
  VISIBLE_DISTANCE,
  type CameraMode,
  type CarId,
  type CarSpec,
  type GameMode,
  type GamePhase,
  type HudSnapshot,
  type MapId,
  type QualitySetting,
  type RaceStanding,
  type ResolvedQuality,
  type RimId,
  type RivalPlayerState,
  type RunSummaryStats,
  type TimeOfDay,
  type TrafficDensity,
  type UnderglowId,
  type WeatherMode,
} from './types';
import {
  buildNitroPickup,
  buildPlayerCar,
  buildTrafficCar,
  createNameTagSprite,
  type PlayerCarRig,
  type TrafficCarRig,
  type TrafficKind,
  type VehicleSharedTextures,
} from './vehicles';

interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onWebGLUnavailable?: () => void;
  onBestUpdate?: (bestScore: number, bestDistanceKm: number) => void;
  onRunComplete?: (stats: RunSummaryStats) => void;
  onMultiplayerState?: (state: {
    worldZ: number;
    x: number;
    speed: number;
    steer: number;
    nitroActive: boolean;
    score: number;
  }) => void;
}

interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  nitro: boolean;
  touchMode: boolean;
}

interface TrafficEntity {
  active: boolean;
  lane: number;
  x: number;
  z: number;
  speed: number;
  nearMissed: boolean;
  rig: TrafficCarRig;
}

interface PickupEntity {
  active: boolean;
  lane: number;
  x: number;
  z: number;
  phase: number;
  mesh: THREE.Group;
}

interface RivalEntity {
  id: string;
  name: string;
  carId: CarId;
  paintId: string;
  rimId: RimId;
  underglowId: UnderglowId;
  targetWorldZ: number;
  targetX: number;
  targetSpeed: number;
  targetSteer: number;
  smoothWorldZ: number;
  smoothX: number;
  smoothSteer: number;
  nitroActive: boolean;
  finished: boolean;
  finishTime: number | null;
  rig: PlayerCarRig;
  tagSprite: THREE.Sprite;
  // Optional fields for solo Racing mode AI opponents
  isAi?: boolean;
  lane?: number;
  baseSpeedMs?: number;
  nitroTimer?: number;
  nitroBurstLeft?: number;
  laneCooldown?: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface RoadsideProp {
  distOffset: number;
  side: -1 | 1;
  lateralOffset: number;
  yOffset: number;
  scale: number;
}

const ROAD_SEGMENTS = 64;
const ROAD_NEAR_Z = 22;
const ROAD_FAR_Z = -VISIBLE_DISTANCE;
const ROAD_TOTAL_Z = ROAD_NEAR_Z - ROAD_FAR_Z;

const TRAFFIC_COLORS = [
  0xe2e8f0,
  0x2563eb,
  0x334155,
  0xd97706,
  0x0f766e,
  0x991b1b,
  0xfef3c7,
  0x1f2937,
];

// Pre-allocated math helpers for zero GC inside render loop
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ApexRacingEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private audio = new RacingAudio();
  private isSoftwareGl: boolean;

  private frameId = 0;
  private isTimeoutId = false;
  private disposed = false;
  private lastTimestamp = 0;
  private lastHudPush = 0;
  private contextLost = false;

  // Quality & adaptive scaling
  private qualitySetting: QualitySetting = 'auto';
  private activeQuality: ResolvedQuality = 'high';
  private fpsAccum = 0;
  private fpsFrames = 0;
  private lowFpsTimer = 0;

  // Environment config
  private timeOfDay: TimeOfDay = 'golden';
  private weather: WeatherMode = 'clear';
  private trafficDensity: TrafficDensity = 'normal';

  // Lighting & Sky
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private skyDome!: THREE.Mesh;
  private skyMaterial!: THREE.ShaderMaterial;
  private godRaysGroup!: THREE.Group;
  private fog!: THREE.Fog;
  private pmremGenerator!: THREE.PMREMGenerator;
  private pmremEnv: THREE.Texture | null = null;
  private envSourceTex: THREE.CanvasTexture | null = null;

  // Road & scenery meshes
  private roadGeo!: THREE.BufferGeometry;
  private roadMat!: THREE.MeshPhysicalMaterial;
  private roadTex!: THREE.CanvasTexture;
  private roadNormalTex!: THREE.CanvasTexture;
  private roadRoughTex!: THREE.CanvasTexture;
  private oceanGeo!: THREE.BufferGeometry;
  private oceanMat!: THREE.ShaderMaterial;
  private foamGeo!: THREE.BufferGeometry;
  private foamMat!: THREE.MeshBasicMaterial;
  private cliffGeo!: THREE.BufferGeometry;
  private cliffMat!: THREE.MeshStandardMaterial;
  private cliffTex!: THREE.CanvasTexture;
  private cliffNormalTex!: THREE.CanvasTexture;
  private cliffRoughTex!: THREE.CanvasTexture;
  private sandTex!: THREE.CanvasTexture;
  private sandNormalTex!: THREE.CanvasTexture;
  private barkTex!: THREE.CanvasTexture;
  private barkNormalTex!: THREE.CanvasTexture;
  private pineBranchTex!: THREE.CanvasTexture;
  private umbrellaCrownTex!: THREE.CanvasTexture;
  private shrubTex!: THREE.CanvasTexture;
  private grassTex!: THREE.CanvasTexture;
  private lampPoolTex!: THREE.CanvasTexture;
  private chevronTex!: THREE.CanvasTexture;
  private highwaySignTex!: THREE.CanvasTexture;
  private vehicleTextures!: VehicleSharedTextures;
  private railLeftGeo!: THREE.BufferGeometry;
  private railRightGeo!: THREE.BufferGeometry;
  private railMat!: THREE.MeshStandardMaterial;
  private sandGeo!: THREE.BufferGeometry;
  private sandMat!: THREE.MeshStandardMaterial;
  private contactShadowTex!: THREE.CanvasTexture;
  private glowSpriteTex!: THREE.CanvasTexture;
  private impactFlashLight!: THREE.PointLight;
  private impactFlashIntensity = 0;

  // Instanced realistic details
  private cypressTrunkInst!: THREE.InstancedMesh;
  private cypressCrownInst!: THREE.InstancedMesh;
  private pineTrunkInst!: THREE.InstancedMesh;
  private pineCrownInst!: THREE.InstancedMesh;
  private trunkMat!: THREE.MeshStandardMaterial;
  private pineFoliageMat!: THREE.MeshStandardMaterial;
  private umbrellaFoliageMat!: THREE.MeshStandardMaterial;
  private bushMat!: THREE.MeshStandardMaterial;
  private grassMat!: THREE.MeshStandardMaterial;
  private villaBodyMat!: THREE.MeshStandardMaterial;
  private villaRoofMat!: THREE.MeshStandardMaterial;
  private rockMat!: THREE.MeshStandardMaterial;
  private bushInst!: THREE.InstancedMesh;
  private grassInst!: THREE.InstancedMesh;
  private rockInst!: THREE.InstancedMesh;
  private postInst!: THREE.InstancedMesh;
  private railPostInst!: THREE.InstancedMesh;
  private chevronInst!: THREE.InstancedMesh;
  private chevronPostInst!: THREE.InstancedMesh;
  private signInst!: THREE.InstancedMesh;
  private signPostInst!: THREE.InstancedMesh;
  private studInst!: THREE.InstancedMesh;
  private studMat!: THREE.MeshBasicMaterial;
  private villaInst!: THREE.InstancedMesh;
  private villaRoofInst!: THREE.InstancedMesh;
  private lampPoleInst!: THREE.InstancedMesh;
  private lampBulbInst!: THREE.InstancedMesh;
  private lampPoolInst!: THREE.InstancedMesh;
  private lampBulbMat!: THREE.MeshBasicMaterial;
  private lampPoolMat!: THREE.MeshBasicMaterial;
  private mountainGroup!: THREE.Group;
  private mountainMatFront!: THREE.MeshStandardMaterial;
  private mountainMatBack!: THREE.MeshStandardMaterial;
  private lighthouseGroup!: THREE.Group;
  private lhBeamGroup!: THREE.Group;
  private gullInst!: THREE.InstancedMesh;
  private gantryBannerMat!: THREE.MeshBasicMaterial;

  private cypressProps: RoadsideProp[] = [];
  private pineProps: RoadsideProp[] = [];
  private bushProps: RoadsideProp[] = [];
  private grassProps: RoadsideProp[] = [];
  private rockProps: RoadsideProp[] = [];
  private postProps: RoadsideProp[] = [];
  private railPostProps: RoadsideProp[] = [];
  private chevronProps: RoadsideProp[] = [];
  private signProps: RoadsideProp[] = [];
  private villaProps: RoadsideProp[] = [];
  private lampProps: RoadsideProp[] = [];
  private studOffsets: Array<{ distOffset: number; x: number }> = [];
  private gulls: Array<{ baseX: number; y: number; z: number; phase: number; speed: number }> = [];

  // Overhead arches
  private gantryGroup!: THREE.Group;
  private checkpointGroup!: THREE.Group;
  private finishGroup!: THREE.Group;
  private gantryZ = -180;
  private checkpointZ = -750;
  private nextCheckpointDist = 750;

  // Vehicles & multiplayer rivals
  private playerCar!: PlayerCarRig;
  private carId: CarId = 'corsa';
  private paintId = 'crimson';
  private rimId: RimId = 'silver';
  private underglowId: UnderglowId = 'off';
  private carSpec: CarSpec = CAR_SPECS[0];
  private trafficPool: TrafficEntity[] = [];
  private pickupPool: PickupEntity[] = [];
  private rivals = new Map<string, RivalEntity>();
  private localPlayerId: string | null = null;
  private localDriverName = 'Driver';

  // Particle pools
  private sparkInst!: THREE.InstancedMesh;
  private sparkData: Particle[] = [];
  private debrisInst!: THREE.InstancedMesh;
  private debrisData: Particle[] = [];
  private smokeInst!: THREE.InstancedMesh;
  private smokeData: Particle[] = [];
  private speedLineInst!: THREE.InstancedMesh;
  private speedLines: Array<{ x: number; y: number; z: number; len: number; speed: number }> = [];
  private rainInst!: THREE.InstancedMesh;
  private rainDrops: Array<{ x: number; y: number; z: number; speed: number }> = [];
  private ambientInst!: THREE.InstancedMesh;
  private ambientMat!: THREE.MeshBasicMaterial;
  private ambientMotes: Array<{ x: number; y: number; z: number; speed: number; phase: number; size: number }> = [];

  // Game state
  private phase: GamePhase = 'menu';
  private mode: GameMode = 'endless';
  private mapId: MapId = 'coastal';
  private cameraMode: CameraMode = 'chase';
  private autoAccelerate = false;
  private input: InputState = { left: false, right: false, up: false, down: false, nitro: false, touchMode: false };

  private worldZ = 0;
  private speed = 38;
  private playerX = 1.8;
  private playerVelX = 0;
  private steerAngle = 0;
  private bodyRoll = 0;
  private wheelSpin = 0;
  private menuOrbitAngle = 0;

  private score = 0;
  private bestScore = 0;
  private bestDistanceKm = 0;
  private raceDistanceM = 3500;
  private raceSeed = 4219;
  private raceTimeSec = 0;
  private countdownValue = 0;
  private nitro = 65;
  private nitroActive = false;
  private drafting = false;
  private combo = 1;
  private comboTimer = 0;
  private health = 3;
  private maxHealth = 3;
  private invulnTimer = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private timeLeft = 60;
  private nearMissCount = 0;
  private maxSpeedKmh = 0;
  private pickupsCollected = 0;
  private lastCoinsEarned = 0;
  private finishReason: 'crash' | 'time' | 'finish' | null = null;
  private eventSeq = 0;
  private lastEvent: HudSnapshot['lastEvent'] = null;
  private lastEventClear = 0;
  private trafficSpawnTimer = 0;
  private pickupSpawnTimer = 2.4;
  private curCurve = 0;
  private curHill = 0;
  private targetCurve = 0;
  private targetHill = 0;
  private curveChangeTimer = 4;
  private roadRngState = 4219;

  // Dynamic camera damping values
  private camPos = new THREE.Vector3(1.8, 4.1, 11.2);
  private camLook = new THREE.Vector3(1.8, 1.2, -16);
  private camFov = 54;

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onResizeBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(
    container: HTMLElement,
    initialPrefs: {
      driverName: string;
      carId: CarId;
      paintId: string;
      rimId: RimId;
      underglowId: UnderglowId;
      mapId?: MapId;
      timeOfDay: TimeOfDay;
      weather: WeatherMode;
      trafficDensity: TrafficDensity;
      cameraMode: CameraMode;
      quality: QualitySetting;
      mode: GameMode;
      autoAccelerate?: boolean;
      bestScore: number;
      bestDistanceKm: number;
      muted: boolean;
    },
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.localDriverName = initialPrefs.driverName;
    this.carId = initialPrefs.carId;
    this.paintId = initialPrefs.paintId;
    this.rimId = initialPrefs.rimId;
    this.underglowId = initialPrefs.underglowId;
    this.carSpec = CAR_SPECS.find((c) => c.id === this.carId) ?? CAR_SPECS[0];
    this.mapId = initialPrefs.mapId && initialPrefs.mapId in MAPS ? initialPrefs.mapId : 'coastal';
    this.timeOfDay = initialPrefs.timeOfDay;
    this.weather = initialPrefs.weather;
    this.trafficDensity = initialPrefs.trafficDensity;
    this.cameraMode = initialPrefs.cameraMode;
    this.qualitySetting = initialPrefs.quality;
    this.mode = initialPrefs.mode;
    this.autoAccelerate = Boolean(initialPrefs.autoAccelerate);
    this.bestScore = initialPrefs.bestScore;
    this.bestDistanceKm = initialPrefs.bestDistanceKm;
    this.audio.setMuted(initialPrefs.muted);
    this.audio.setSoundProfile(this.carSpec.soundProfile);
    this.audio.setRainActive(this.weather === 'rain');

    this.isSoftwareGl = detectSoftwareGl();
    this.activeQuality = this.resolveInitialQuality(initialPrefs.quality);

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onResizeBound = this.handleResize.bind(this);
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.handleResize();
    };

    const ok = this.initThree();
    if (!ok) {
      callbacks.onWebGLUnavailable?.();
      return;
    }

    this.buildEnvironment();
    this.buildPlayerAndTraffic();
    this.buildParticles();
    this.applyMap(this.mapId);
    this.applyQuality(this.activeQuality);
    this.seedInitialTraffic();
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.pushHud(true);
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private resolveInitialQuality(setting: QualitySetting): ResolvedQuality {
    if (setting !== 'auto') return setting;
    if (this.isSoftwareGl) return 'low';
    const isSmallScreen = Math.min(window.innerWidth, window.innerHeight) < 700;
    const lowCores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4;
    if (isSmallScreen || lowCores) return 'medium';
    return 'high';
  }

  private nextSeededRand(): number {
    this.roadRngState = (this.roadRngState * 1664525 + 1013904223) >>> 0;
    return this.roadRngState / 4294967296;
  }

  private initThree(): boolean {
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl && this.activeQuality !== 'low',
        powerPreference: 'high-performance',
      });
    } catch {
      return false;
    }

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = TIME_THEMES[this.timeOfDay].exposure;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.Fog(TIME_THEMES[this.timeOfDay].fogHex, 88, 290);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(56, width / Math.max(1, height), 0.35, 620);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Theme-reactive PMREM reflection generator for authentic sky reflections on cars & ocean
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    // Balanced 3-point outdoor global illumination rig
    this.hemiLight = new THREE.HemisphereLight(0x9bc1ee, 0x7c5038, 1.12);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffc97d, 3.0);
    this.sunLight.position.set(-40, 26, -60);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 180;
    this.sunLight.shadow.camera.left = -26;
    this.sunLight.shadow.camera.right = 26;
    this.sunLight.shadow.camera.top = 32;
    this.sunLight.shadow.camera.bottom = -18;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.022;
    this.sunLight.shadow.radius = 3.2;
    this.sunLight.target.position.set(0, 0, -18);
    this.scene.add(this.sunLight.target);
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0xffae64, 1.45);
    this.rimLight.position.set(22, 13, 24);
    this.scene.add(this.rimLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const roadTexPack = createRoadTextures(maxAniso);
    this.roadTex = roadTexPack.map;
    this.roadNormalTex = roadTexPack.normalMap;
    this.roadRoughTex = roadTexPack.roughnessMap;

    const cliffPack = createCliffTextures(maxAniso);
    this.cliffTex = cliffPack.map;
    this.cliffNormalTex = cliffPack.normalMap;
    this.cliffRoughTex = cliffPack.roughnessMap;

    const sandPack = createSandTextures(maxAniso);
    this.sandTex = sandPack.map;
    this.sandNormalTex = sandPack.normalMap;

    const barkPack = createBarkTextures(maxAniso);
    this.barkTex = barkPack.map;
    this.barkNormalTex = barkPack.normalMap;

    this.pineBranchTex = createPineBranchTexture();
    this.umbrellaCrownTex = createUmbrellaCrownTexture();
    this.shrubTex = createCoastalShrubTexture();
    this.grassTex = createGrassTuftTexture();
    this.lampPoolTex = createLampPoolTexture();
    this.chevronTex = createChevronSignTexture();
    this.highwaySignTex = createHighwaySignTexture('APEX', '240');
    const tirePack = createTireTreadTextures(maxAniso);
    this.vehicleTextures = {
      tireTreadMap: tirePack.map,
      tireTreadNormal: tirePack.normalMap,
      paintNormalMap: createCarPaintNormalTexture(maxAniso),
      carbonMap: createCarbonWeaveTexture(maxAniso),
      brakeRotorMap: createBrakeRotorTexture(),
      headlightPatternMap: createHeadlightPatternTexture(),
    };
    this.contactShadowTex = createContactShadowTexture();
    this.glowSpriteTex = createGlowSpriteTexture();

    // Dynamic impact flash light (fires briefly on crashes & intense nitro bursts)
    this.impactFlashLight = new THREE.PointLight(0xffb454, 0, 22, 1.8);
    this.impactFlashLight.position.set(0, 1.6, 0);
    this.scene.add(this.impactFlashLight);

    // Slightly bump near plane to eliminate distant z-fighting artifacts
    this.camera.near = 0.35;
    this.camera.updateProjectionMatrix();

    return true;
  }

  private createStripGeometry(segments: number): THREE.BufferGeometry {
    const vertCount = (segments + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      uvs[i * 4 + 0] = 0;
      uvs[i * 4 + 1] = 1 - t;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = 1 - t;
      if (i < segments) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private buildEnvironment(): void {
    // Atmospheric GLSL Sky Dome with volumetric animated clouds & Mie sun glow
    this.skyMaterial = createAtmosphericSkyMaterial();
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(480, 44, 28), this.skyMaterial);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // Subtle volumetric sun god-ray shafts near the horizon
    this.godRaysGroup = new THREE.Group();
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0xffd194,
      transparent: true,
      opacity: 0.065,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    for (let i = 0; i < 4; i++) {
      const cone = new THREE.ConeGeometry(28 + i * 10, 220, 12, 1, true);
      const mesh = new THREE.Mesh(cone, rayMat);
      mesh.position.set((i - 1.5) * 18, 22, -260);
      mesh.rotation.z = -0.32 + (i - 1.5) * 0.14;
      mesh.rotation.x = 0.25;
      this.godRaysGroup.add(mesh);
    }
    this.scene.add(this.godRaysGroup);

    // Curved highway ribbon with subtle dry-to-satin PBR asphalt
    this.roadGeo = this.createStripGeometry(ROAD_SEGMENTS);
    this.roadMat = new THREE.MeshPhysicalMaterial({
      map: this.roadTex,
      normalMap: this.roadNormalTex,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughnessMap: this.roadRoughTex,
      roughness: 0.9,
      metalness: 0.04,
      clearcoat: 0.06,
      clearcoatRoughness: 0.55,
      envMapIntensity: 0.72,
    });
    const roadMesh = new THREE.Mesh(this.roadGeo, this.roadMat);
    roadMesh.receiveShadow = true;
    roadMesh.frustumCulled = false;
    this.scene.add(roadMesh);

    // Guardrails (brushed galvanized steel)
    this.railLeftGeo = this.createStripGeometry(ROAD_SEGMENTS);
    this.railRightGeo = this.createStripGeometry(ROAD_SEGMENTS);
    this.railMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.46,
      metalness: 0.58,
      side: THREE.DoubleSide,
    });
    const railL = new THREE.Mesh(this.railLeftGeo, this.railMat);
    railL.frustumCulled = false;
    const railR = new THREE.Mesh(this.railRightGeo, this.railMat);
    railR.frustumCulled = false;
    this.scene.add(railL, railR);

    // Left sandy coastal berm with pebble/ripple normal map
    this.sandGeo = this.createStripGeometry(ROAD_SEGMENTS);
    this.sandMat = new THREE.MeshStandardMaterial({
      map: this.sandTex,
      normalMap: this.sandNormalTex,
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: 0xcba06e,
      roughness: 0.96,
      metalness: 0.01,
    });
    const sandMesh = new THREE.Mesh(this.sandGeo, this.sandMat);
    sandMesh.receiveShadow = true;
    sandMesh.frustumCulled = false;
    this.scene.add(sandMesh);

    // Shoreline lacy white foam accent ribbon (subtle polygonOffset prevents flicker)
    this.foamGeo = this.createStripGeometry(ROAD_SEGMENTS);
    this.foamMat = new THREE.MeshBasicMaterial({
      color: 0xeaf6fc,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const foamMesh = new THREE.Mesh(this.foamGeo, this.foamMat);
    foamMesh.frustumCulled = false;
    this.scene.add(foamMesh);

    // Left ocean ribbon with single-draw-call GLSL Fresnel water shader & golden sun glint
    this.oceanGeo = this.createStripGeometry(40);
    this.oceanMat = createOceanWaterMaterial();
    const oceanMesh = new THREE.Mesh(this.oceanGeo, this.oceanMat);
    oceanMesh.frustumCulled = false;
    this.scene.add(oceanMesh);

    // Right natural rocky cliff embankment with tileable fBM rock + moss & roughness maps
    this.cliffGeo = this.createStripGeometry(ROAD_SEGMENTS);
    this.cliffMat = new THREE.MeshStandardMaterial({
      map: this.cliffTex,
      normalMap: this.cliffNormalTex,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: this.cliffRoughTex,
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const cliffMesh = new THREE.Mesh(this.cliffGeo, this.cliffMat);
    cliffMesh.receiveShadow = true;
    cliffMesh.frustumCulled = false;
    this.scene.add(cliffMesh);

    // Smooth organic multi-layered distant mountain ranges with rocky terrain maps
    this.mountainGroup = new THREE.Group();
    const frontGeo = createOrganicMountainRange(248, -Math.PI * 0.96, -Math.PI * 0.06, 92, 14, 62);
    this.mountainMatFront = new THREE.MeshStandardMaterial({
      map: this.cliffTex,
      normalMap: this.cliffNormalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.02,
      fog: true,
    });
    const frontRange = new THREE.Mesh(frontGeo, this.mountainMatFront);
    this.mountainGroup.add(frontRange);

    const backGeo = createOrganicMountainRange(312, -Math.PI * 0.98, Math.PI * 0.02, 84, 12, 86);
    this.mountainMatBack = new THREE.MeshStandardMaterial({
      map: this.cliffTex,
      normalMap: this.cliffNormalTex,
      normalScale: new THREE.Vector2(0.55, 0.55),
      vertexColors: true,
      color: 0xbcb0c4,
      roughness: 0.97,
      metalness: 0.0,
      fog: true,
    });
    const backRange = new THREE.Mesh(backGeo, this.mountainMatBack);
    backRange.position.set(16, -2, -26);
    this.mountainGroup.add(backRange);
    this.scene.add(this.mountainGroup);

    // Smooth high-segment coastal headland lighthouse with rotating lantern beam
    this.lighthouseGroup = new THREE.Group();
    const lhTower = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.95, 14, 20),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 }),
    );
    lhTower.position.y = 7;
    const lhStripe = new THREE.Mesh(
      new THREE.CylinderGeometry(1.34, 1.56, 3.6, 20),
      new THREE.MeshStandardMaterial({ color: 0xd93838, roughness: 0.58 }),
    );
    lhStripe.position.y = 9.5;
    const lhGallery = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.4, 0.5, 20),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 }),
    );
    lhGallery.position.y = 13.9;
    const lhCap = new THREE.Mesh(
      new THREE.SphereGeometry(1.22, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.6 }),
    );
    lhCap.position.y = 15.15;
    const lhBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.92, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0 }),
    );
    lhBeacon.position.y = 14.5;

    this.lhBeamGroup = new THREE.Group();
    this.lhBeamGroup.position.y = 14.5;
    const lhConeGeo = new THREE.ConeGeometry(4.2, 34, 16, 1, true);
    lhConeGeo.rotateZ(-Math.PI / 2);
    lhConeGeo.translate(17, 0, 0);
    const lhConeMat = new THREE.MeshBasicMaterial({
      color: 0xfff4c2,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.lhBeamGroup.add(new THREE.Mesh(lhConeGeo, lhConeMat));
    this.lighthouseGroup.add(lhTower, lhStripe, lhGallery, lhCap, lhBeacon, this.lhBeamGroup);
    this.lighthouseGroup.position.set(-105, -2.5, -210);
    this.scene.add(this.lighthouseGroup);

    // Realistic layered trees (biome-tinted for Coastline, Jungle, Ice Mountain, Desert, Volcano)
    this.trunkMat = new THREE.MeshStandardMaterial({
      map: this.barkTex,
      normalMap: this.barkNormalTex,
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: 0xffffff,
      roughness: 0.94,
    });
    const pineTrunkGeo = createPineTrunkGeometry();
    const pineFoliageGeo = createPineFoliageGeometry();
    this.pineFoliageMat = new THREE.MeshStandardMaterial({
      map: this.pineBranchTex,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.02,
    });

    const cypressCount = 34;
    this.cypressTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, this.trunkMat, cypressCount);
    this.cypressCrownInst = new THREE.InstancedMesh(pineFoliageGeo, this.pineFoliageMat, cypressCount);
    this.cypressTrunkInst.frustumCulled = false;
    this.cypressCrownInst.frustumCulled = false;
    const tint = new THREE.Color();
    for (let i = 0; i < cypressCount; i++) {
      const shade = 0.82 + (i % 5) * 0.08;
      tint.setRGB(0.84 * shade, 0.98 * shade, 0.82 * shade);
      this.cypressCrownInst.setColorAt(i, tint);
      this.cypressProps.push({
        distOffset: (i / cypressCount) * ROAD_TOTAL_Z,
        side: i % 4 === 0 ? -1 : 1,
        lateralOffset: i % 4 === 0 ? 12.2 + (i % 3) * 1.6 : 12.2 + (i % 4) * 2.8,
        yOffset: i % 4 === 0 ? -1.1 : 0.4 + (i % 4) * 1.15,
        scale: 0.82 + ((i * 37) % 10) * 0.05,
      });
    }
    this.scene.add(this.cypressTrunkInst, this.cypressCrownInst);

    // Tall ridge Mediterranean Umbrella/Stone Pines with dedicated rounded crown foliage texture
    const umbTrunkGeo = createUmbrellaPineTrunkGeometry();
    const umbFoliageGeo = createUmbrellaPineFoliageGeometry();
    this.umbrellaFoliageMat = new THREE.MeshStandardMaterial({
      map: this.umbrellaCrownTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.02,
    });
    const pineCount = 26;
    this.pineTrunkInst = new THREE.InstancedMesh(umbTrunkGeo, this.trunkMat, pineCount);
    this.pineCrownInst = new THREE.InstancedMesh(umbFoliageGeo, this.umbrellaFoliageMat, pineCount);
    this.pineTrunkInst.frustumCulled = false;
    this.pineCrownInst.frustumCulled = false;
    for (let i = 0; i < pineCount; i++) {
      const shade = 0.8 + (i % 4) * 0.1;
      tint.setRGB(0.92 * shade, 1.0 * shade, 0.82 * shade);
      this.pineCrownInst.setColorAt(i, tint);
      this.pineProps.push({
        distOffset: (i / pineCount) * ROAD_TOTAL_Z + 4,
        side: i % 5 === 0 ? -1 : 1,
        lateralOffset: i % 5 === 0 ? 14.5 + (i % 3) * 1.8 : 16.2 + (i % 3) * 4.4,
        yOffset: i % 5 === 0 ? -1.4 : 2.1 + (i % 3) * 1.8,
        scale: 0.92 + ((i * 29) % 10) * 0.055,
      });
    }
    this.scene.add(this.pineTrunkInst, this.pineCrownInst);

    // Lush roadside coastal olive/rosemary shrubs (with distance LOD!)
    const bushCount = 46;
    const bushGeo = createBushClusterGeometry();
    this.bushMat = new THREE.MeshStandardMaterial({
      map: this.shrubTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.01,
    });
    this.bushInst = new THREE.InstancedMesh(bushGeo, this.bushMat, bushCount);
    this.bushInst.frustumCulled = false;
    for (let i = 0; i < bushCount; i++) {
      const shade = 0.82 + (i % 4) * 0.08;
      tint.setRGB(0.9 * shade, 0.98 * shade, 0.82 * shade);
      this.bushInst.setColorAt(i, tint);
      this.bushProps.push({
        distOffset: (i / bushCount) * ROAD_TOTAL_Z + 2,
        side: i % 3 === 0 ? -1 : 1,
        lateralOffset: i % 3 === 0 ? 9.8 + (i % 3) * 2.2 : 9.4 + (i % 4) * 1.9,
        yOffset: i % 3 === 0 ? -0.95 : -0.05 + (i % 3) * 0.6,
        scale: 0.72 + ((i * 23) % 10) * 0.075,
      });
    }
    this.scene.add(this.bushInst);

    // Golden coastal dune grass tufts lining road verge (aggressive LOD on Low/Med!)
    const grassCount = 60;
    const grassGeo = createGrassTuftGeometry();
    this.grassMat = new THREE.MeshStandardMaterial({
      map: this.grassTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.92,
      metalness: 0,
    });
    this.grassInst = new THREE.InstancedMesh(grassGeo, this.grassMat, grassCount);
    this.grassInst.frustumCulled = false;
    for (let i = 0; i < grassCount; i++) {
      this.grassProps.push({
        distOffset: (i / grassCount) * ROAD_TOTAL_Z,
        side: i % 2 === 0 ? -1 : 1,
        lateralOffset: ROAD_WIDTH * 0.5 + 1.35 + (i % 4) * 1.05,
        yOffset: i % 2 === 0 ? -0.25 : -0.05,
        scale: 0.78 + ((i * 17) % 10) * 0.06,
      });
    }
    this.scene.add(this.grassInst);

    // Biome cliffside architecture (villas, jungle lodges, alpine chalets, adobe homes, caldera outposts)
    const villaCount = 10;
    const villaBodyGeo = new THREE.BoxGeometry(7.2, 4.2, 6.2);
    villaBodyGeo.translate(0, 2.1, 0);
    this.villaBodyMat = new THREE.MeshStandardMaterial({ color: 0xf1e8dc, roughness: 0.8 });
    const villaRoofGeo = new THREE.ConeGeometry(5.8, 2.2, 4);
    villaRoofGeo.rotateY(Math.PI / 4);
    villaRoofGeo.translate(0, 5.15, 0);
    this.villaRoofMat = new THREE.MeshStandardMaterial({ color: 0xb85a3a, roughness: 0.72 });
    this.villaInst = new THREE.InstancedMesh(villaBodyGeo, this.villaBodyMat, villaCount);
    this.villaRoofInst = new THREE.InstancedMesh(villaRoofGeo, this.villaRoofMat, villaCount);
    this.villaInst.frustumCulled = false;
    this.villaRoofInst.frustumCulled = false;
    for (let i = 0; i < villaCount; i++) {
      this.villaProps.push({
        distOffset: (i / villaCount) * ROAD_TOTAL_Z + 12,
        side: 1,
        lateralOffset: 29 + (i % 3) * 6,
        yOffset: 6.2 + (i % 3) * 2.4,
        scale: 0.85 + (i % 3) * 0.25,
      });
    }
    this.scene.add(this.villaInst, this.villaRoofInst);

    // Smooth naturally weathered boulders
    const rockCount = 26;
    const rockGeo = createSmoothBoulderGeometry();
    this.rockMat = new THREE.MeshStandardMaterial({
      map: this.cliffTex,
      normalMap: this.cliffNormalTex,
      normalScale: new THREE.Vector2(0.9, 0.9),
      color: 0xd0b8a0,
      roughness: 0.92,
    });
    this.rockInst = new THREE.InstancedMesh(rockGeo, this.rockMat, rockCount);
    this.rockInst.frustumCulled = false;
    for (let i = 0; i < rockCount; i++) {
      this.rockProps.push({
        distOffset: (i / rockCount) * ROAD_TOTAL_Z,
        side: i % 3 === 0 ? -1 : 1,
        lateralOffset: i % 3 === 0 ? 11.4 + (i % 3) * 2.1 : 10.6 + (i % 4) * 1.8,
        yOffset: i % 3 === 0 ? -1.4 : 0.2 + (i % 3) * 0.8,
        scale: 0.72 + ((i * 19) % 10) * 0.095,
      });
    }
    this.scene.add(this.rockInst);

    // Reflective shoulder posts
    const postCount = 52;
    const postGeo = new THREE.CapsuleGeometry(0.085, 0.72, 4, 8);
    postGeo.translate(0, 0.44, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42 });
    this.postInst = new THREE.InstancedMesh(postGeo, postMat, postCount);
    this.postInst.frustumCulled = false;
    for (let i = 0; i < postCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const idx = Math.floor(i / 2);
      this.postProps.push({
        distOffset: (idx / (postCount / 2)) * ROAD_TOTAL_Z,
        side,
        lateralOffset: ROAD_WIDTH * 0.5 + 0.55,
        yOffset: 0,
        scale: 1,
      });
    }
    this.scene.add(this.postInst);

    // Galvanized steel guardrail support posts anchored along both barriers
    const railPostCount = 64;
    const railPostGeo = new THREE.BoxGeometry(0.16, 0.92, 0.16);
    railPostGeo.translate(0, 0.46, 0);
    const railPostMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.52, metalness: 0.68 });
    this.railPostInst = new THREE.InstancedMesh(railPostGeo, railPostMat, railPostCount);
    this.railPostInst.frustumCulled = false;
    for (let i = 0; i < railPostCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const idx = Math.floor(i / 2);
      this.railPostProps.push({
        distOffset: (idx / (railPostCount / 2)) * ROAD_TOTAL_Z,
        side,
        lateralOffset: ROAD_WIDTH * 0.5 + 0.66,
        yOffset: 0,
        scale: 1,
      });
    }
    this.scene.add(this.railPostInst);

    // Reflective amber/black curve chevron signs along the right cliff shoulder
    const chevronCount = 14;
    const chevronGeo = new THREE.BoxGeometry(0.72, 0.72, 0.06);
    chevronGeo.translate(0, 1.52, 0);
    const chevronMat = new THREE.MeshStandardMaterial({
      map: this.chevronTex,
      roughness: 0.36,
      metalness: 0.25,
      emissive: new THREE.Color(0x553000),
      emissiveIntensity: 0.22,
    });
    const chevronPostGeo = new THREE.BoxGeometry(0.09, 1.48, 0.09);
    chevronPostGeo.translate(0, 0.74, -0.05);
    this.chevronInst = new THREE.InstancedMesh(chevronGeo, chevronMat, chevronCount);
    this.chevronPostInst = new THREE.InstancedMesh(chevronPostGeo, railPostMat, chevronCount);
    this.chevronInst.frustumCulled = false;
    this.chevronPostInst.frustumCulled = false;
    for (let i = 0; i < chevronCount; i++) {
      this.chevronProps.push({
        distOffset: (i / chevronCount) * ROAD_TOTAL_Z + 11,
        side: 1,
        lateralOffset: ROAD_WIDTH * 0.5 + 1.48,
        yOffset: 0,
        scale: 1,
      });
    }
    this.scene.add(this.chevronInst, this.chevronPostInst);

    // Green highway marker/speed signs tucked past the right shoulder
    const signCount = 6;
    const signGeo = new THREE.BoxGeometry(1.75, 1.15, 0.08);
    signGeo.translate(0, 2.72, 0);
    const signMat = new THREE.MeshStandardMaterial({
      map: this.highwaySignTex,
      roughness: 0.42,
      metalness: 0.18,
    });
    const signPostGeo = new THREE.BoxGeometry(0.14, 2.55, 0.14);
    signPostGeo.translate(0, 1.275, -0.07);
    this.signInst = new THREE.InstancedMesh(signGeo, signMat, signCount);
    this.signPostInst = new THREE.InstancedMesh(signPostGeo, railPostMat, signCount);
    this.signInst.frustumCulled = false;
    this.signPostInst.frustumCulled = false;
    for (let i = 0; i < signCount; i++) {
      this.signProps.push({
        distOffset: (i / signCount) * ROAD_TOTAL_Z + 28,
        side: 1,
        lateralOffset: ROAD_WIDTH * 0.5 + 2.65,
        yOffset: 0,
        scale: 1,
      });
    }
    this.scene.add(this.signInst, this.signPostInst);

    // Glowing Cat's-Eye road reflector studs down the center & lane dividers
    const studGeo = new THREE.BoxGeometry(0.18, 0.055, 0.28);
    this.studMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    const rows = 26;
    const lanes = [0, -3.6, 3.6];
    for (let r = 0; r < rows; r++) {
      for (const lx of lanes) {
        this.studOffsets.push({ distOffset: (r / rows) * ROAD_TOTAL_Z, x: lx });
      }
    }
    this.studInst = new THREE.InstancedMesh(studGeo, this.studMat, this.studOffsets.length);
    this.studInst.frustumCulled = false;
    this.scene.add(this.studInst);

    // Curved swan-neck coastal streetlamps
    const lampCount = 24;
    const lampPoleGeo = createCurvedLampPoleGeometry();
    const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x2d3748, metalness: 0.72, roughness: 0.34 });
    this.lampPoleInst = new THREE.InstancedMesh(lampPoleGeo, lampPoleMat, lampCount);
    this.lampPoleInst.frustumCulled = false;
    const lampBulbGeo = new THREE.CapsuleGeometry(0.14, 0.65, 6, 10);
    lampBulbGeo.rotateZ(Math.PI / 2);
    this.lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffd18a });
    this.lampBulbInst = new THREE.InstancedMesh(lampBulbGeo, this.lampBulbMat, lampCount);
    this.lampBulbInst.frustumCulled = false;
    // Warm radial asphalt light pools projected under each streetlamp
    const poolGeo = new THREE.PlaneGeometry(11.5, 11.5);
    poolGeo.rotateX(-Math.PI / 2);
    this.lampPoolMat = new THREE.MeshBasicMaterial({
      map: this.lampPoolTex,
      color: 0xffc878,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.lampPoolInst = new THREE.InstancedMesh(poolGeo, this.lampPoolMat, lampCount);
    this.lampPoolInst.frustumCulled = false;

    for (let i = 0; i < lampCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const idx = Math.floor(i / 2);
      this.lampProps.push({
        distOffset: (idx / (lampCount / 2)) * ROAD_TOTAL_Z,
        side,
        lateralOffset: ROAD_WIDTH * 0.5 + 1.15,
        yOffset: 0,
        scale: 1,
      });
    }
    this.scene.add(this.lampPoleInst, this.lampBulbInst, this.lampPoolInst);

    // Soaring sculpted coastal seagulls (V-wing silhouette)
    const gullGeo = new THREE.BufferGeometry();
    gullGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          0, 0, -0.35, -0.95, 0.16, 0.15, 0, 0, 0.25,
          0, 0, -0.35, 0, 0, 0.25, 0.95, 0.16, 0.15,
        ],
        3,
      ),
    );
    gullGeo.computeVertexNormals();
    const gullMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
    for (let i = 0; i < 8; i++) {
      this.gulls.push({
        baseX: -32 + i * 7,
        y: 16 + (i % 4) * 4.5,
        z: -55 - i * 18,
        phase: i * 1.1,
        speed: 4 + (i % 3) * 1.4,
      });
    }
    this.gullInst = new THREE.InstancedMesh(gullGeo, gullMat, this.gulls.length);
    this.gullInst.frustumCulled = false;
    this.scene.add(this.gullInst);

    // Overhead gantries
    const mapCfg = MAPS[this.mapId];
    this.gantryGroup = this.buildGantryArch(mapCfg.gantryLabel, mapCfg.accentHex, true);
    this.scene.add(this.gantryGroup);

    this.checkpointGroup = this.buildGantryArch('CHECKPOINT +15s', '#06b6d4');
    this.checkpointGroup.visible = false;
    this.scene.add(this.checkpointGroup);

    this.finishGroup = this.buildGantryArch('FINISH LINE', '#f8fafc');
    this.finishGroup.visible = false;
    this.scene.add(this.finishGroup);

    this.updateRoadMeshes(0);
  }

  private buildGantryArch(label: string, accentHex: string, storeBannerMat = false): THREE.Group {
    const group = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.38 });
    const span = ROAD_WIDTH + 3.4;

    const pillarGeo = new THREE.CylinderGeometry(0.32, 0.4, 8.2, 8);
    pillarGeo.translate(0, 4.1, 0);
    const pL = new THREE.Mesh(pillarGeo, steelMat);
    pL.position.x = -span * 0.5;
    const pR = new THREE.Mesh(pillarGeo, steelMat);
    pR.position.x = span * 0.5;
    group.add(pL, pR);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.55, 0.65), steelMat);
    beam.position.y = 8.1;
    group.add(beam);

    const bannerMat = new THREE.MeshBasicMaterial({
      map: createGantryBannerTexture(label, accentHex),
      side: THREE.DoubleSide,
    });
    if (storeBannerMat) this.gantryBannerMat = bannerMat;
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 1.95), bannerMat);
    banner.position.set(0, 7.2, 0.36);
    group.add(banner);
    return group;
  }

  private getPaintHexes(paintId: string): { hex: number; stripeHex: number } {
    const p = CAR_PAINTS.find((c) => c.id === paintId) ?? CAR_PAINTS[0];
    return { hex: p.hex, stripeHex: p.stripeHex };
  }

  private getRimHex(rimId: RimId): number {
    return (RIM_OPTIONS.find((r) => r.id === rimId) ?? RIM_OPTIONS[0]).hex;
  }

  private getUnderglowHex(underglowId: UnderglowId): number {
    return (UNDERGLOW_OPTIONS.find((u) => u.id === underglowId) ?? UNDERGLOW_OPTIONS[0]).hex;
  }

  private createCarMesh(
    carId: CarId,
    paintId: string,
    rimId: RimId,
    underglowId: UnderglowId,
  ): PlayerCarRig {
    const paint = this.getPaintHexes(paintId);
    const rim = this.getRimHex(rimId);
    const glow = this.getUnderglowHex(underglowId);
    return buildPlayerCar(
      carId,
      paint.hex,
      paint.stripeHex,
      rim,
      glow,
      this.contactShadowTex,
      this.isSoftwareGl,
      this.vehicleTextures,
    );
  }

  private buildPlayerAndTraffic(): void {
    this.playerCar = this.createCarMesh(this.carId, this.paintId, this.rimId, this.underglowId);
    this.scene.add(this.playerCar.root);

    // Pre-allocate pool of 16 diverse traffic vehicles including Coastal Tour Bus!
    const kinds: TrafficKind[] = ['sedan', 'suv', 'coupe', 'van', 'bus', 'sedan', 'coupe', 'suv'];
    const trafficPlates = [
      'CA 482A', 'CST 901', 'APX 247', 'SUN 552', 'BUS 01', 'BAY 319', 'GT 774', 'MTR 608',
      'PCH 114', 'VLY 820', 'KNG 405', 'OAK 963', 'BUS 02', 'RIV 228', 'HWY 510', 'SLR 734',
    ];
    for (let i = 0; i < 16; i++) {
      const kind = kinds[i % kinds.length];
      const color = kind === 'bus' ? 0xf8fafc : TRAFFIC_COLORS[i % TRAFFIC_COLORS.length];
      const rig = buildTrafficCar(
        kind,
        color,
        this.contactShadowTex,
        this.vehicleTextures,
        trafficPlates[i % trafficPlates.length],
      );
      rig.root.visible = false;
      this.scene.add(rig.root);
      this.trafficPool.push({
        active: false,
        lane: 0,
        x: 0,
        z: -200,
        speed: 22,
        nearMissed: false,
        rig,
      });
    }

    for (let i = 0; i < 4; i++) {
      const mesh = buildNitroPickup();
      mesh.visible = false;
      this.scene.add(mesh);
      this.pickupPool.push({ active: false, lane: 1, x: 0, z: -160, phase: i * 1.4, mesh });
    }
  }

  private buildParticles(): void {
    // Sparks (bright hot orange/gold elongated streaks)
    const sparkCount = 64;
    this.sparkInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.085, 0.085, 0.62),
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      sparkCount,
    );
    this.sparkInst.frustumCulled = false;
    for (let i = 0; i < sparkCount; i++) {
      this.sparkData.push({ active: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4, scale: 1 });
      _mat4.makeScale(0, 0, 0);
      this.sparkInst.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.sparkInst);

    // Metallic/carbon collision debris shards
    const debrisCount = 24;
    this.debrisInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.24, 0.08, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.4, metalness: 0.72 }),
      debrisCount,
    );
    this.debrisInst.frustumCulled = false;
    for (let i = 0; i < debrisCount; i++) {
      this.debrisData.push({ active: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.85, scale: 1 });
      _mat4.makeScale(0, 0, 0);
      this.debrisInst.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.debrisInst);

    // Tire drift / rain spray smoke puffs
    const smokeCount = 36;
    this.smokeInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.28, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xdbe3ec, transparent: true, opacity: 0.36, depthWrite: false }),
      smokeCount,
    );
    this.smokeInst.frustumCulled = false;
    for (let i = 0; i < smokeCount; i++) {
      this.smokeData.push({ active: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.55, scale: 1 });
      _mat4.makeScale(0, 0, 0);
      this.smokeInst.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.smokeInst);

    // High-speed wind lines
    const lineCount = 32;
    this.speedLineInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.045, 0.045, 4.6),
      new THREE.MeshBasicMaterial({ color: 0xdbeeff, transparent: true, opacity: 0.38, depthWrite: false }),
      lineCount,
    );
    this.speedLineInst.frustumCulled = false;
    for (let i = 0; i < lineCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this.speedLines.push({
        x: side * (3.6 + ((i * 19) % 10) * 0.85),
        y: 0.9 + ((i * 13) % 7) * 0.65,
        z: -((i / lineCount) * 85),
        len: 0.7 + ((i * 11) % 5) * 0.25,
        speed: 1.0 + (i % 4) * 0.14,
      });
      _mat4.makeScale(0, 0, 0);
      this.speedLineInst.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.speedLineInst);

    // Diagonal rain streaks (visible in rain weather)
    const rainCount = 90;
    this.rainInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.025, 1.35, 0.025),
      new THREE.MeshBasicMaterial({ color: 0xcbe3ff, transparent: true, opacity: 0.42, depthWrite: false }),
      rainCount,
    );
    this.rainInst.frustumCulled = false;
    for (let i = 0; i < rainCount; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 34,
        y: Math.random() * 18,
        z: -Math.random() * 58 + 8,
        speed: 22 + Math.random() * 14,
      });
      _mat4.makeScale(0, 0, 0);
      this.rainInst.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.rainInst);

    // Biome atmospheric particles (snow flurries, volcano embers, desert dust, jungle spores)
    const ambientCount = 68;
    this.ambientMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.ambientInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), this.ambientMat, ambientCount);
    this.ambientInst.frustumCulled = false;
    for (let i = 0; i < ambientCount; i++) {
      this.ambientMotes.push({
        x: (Math.random() - 0.5) * 44,
        y: Math.random() * 14,
        z: -Math.random() * 68 + 8,
        speed: 1.5 + Math.random() * 3.2,
        phase: Math.random() * Math.PI * 2,
        size: 0.55 + Math.random() * 1.15,
      });
      _mat4.makeScale(0, 0, 0);
      this.ambientInst.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.ambientInst);
  }

  private seedInitialTraffic(): void {
    for (const t of this.trafficPool) {
      t.active = false;
      t.rig.root.visible = false;
    }
    const starts =
      this.mode === 'traffic'
        ? [
            { lane: 0, z: -48, speed: 20 },
            { lane: 2, z: -72, speed: 24 },
            { lane: 1, z: -102, speed: 21 },
            { lane: 3, z: -128, speed: 26 },
            { lane: 0, z: -158, speed: 22 },
            { lane: 2, z: -186, speed: 25 },
            { lane: 1, z: -214, speed: 21 },
          ]
        : [
            { lane: 0, z: -56, speed: 20 },
            { lane: 2, z: -92, speed: 24 },
            { lane: 1, z: -130, speed: 21 },
            { lane: 3, z: -164, speed: 26 },
            { lane: 0, z: -202, speed: 22 },
          ];
    for (let i = 0; i < starts.length; i++) {
      const t = this.trafficPool[i];
      if (!t) break;
      t.active = true;
      t.lane = starts[i].lane;
      t.x = LANE_CENTERS[t.lane];
      t.z = starts[i].z;
      t.speed = starts[i].speed;
      t.nearMissed = false;
      t.rig.root.visible = true;
    }
  }

  private roadCurveX(z: number): number {
    const d = Math.max(0, -z);
    return this.curCurve * d * d * 0.00145;
  }

  private roadCurveSlope(z: number): number {
    const d = Math.max(0, -z);
    return this.curCurve * d * 0.0029;
  }

  private roadHillY(z: number): number {
    const d = Math.max(0, -z);
    return this.curHill * d * d * 0.00072;
  }

  private updateRoadMeshes(timeSec: number): void {
    const halfW = ROAD_WIDTH * 0.5;
    const rPos = this.roadGeo.attributes.position as THREE.BufferAttribute;
    const rlPos = this.railLeftGeo.attributes.position as THREE.BufferAttribute;
    const rrPos = this.railRightGeo.attributes.position as THREE.BufferAttribute;
    const sPos = this.sandGeo.attributes.position as THREE.BufferAttribute;
    const fPos = this.foamGeo.attributes.position as THREE.BufferAttribute;
    const cPos = this.cliffGeo.attributes.position as THREE.BufferAttribute;

    const foamWave = Math.sin(timeSec * 1.9) * 0.85;

    for (let i = 0; i <= ROAD_SEGMENTS; i++) {
      const t = i / ROAD_SEGMENTS;
      const z = ROAD_NEAR_Z - t * ROAD_TOTAL_Z;
      const cx = this.roadCurveX(z);
      const cy = this.roadHillY(z);
      const vi = i * 2;

      rPos.setXYZ(vi, cx - halfW, cy, z);
      rPos.setXYZ(vi + 1, cx + halfW, cy, z);

      rlPos.setXYZ(vi, cx - halfW - 0.55, cy, z);
      rlPos.setXYZ(vi + 1, cx - halfW - 0.55, cy + 0.72, z);

      rrPos.setXYZ(vi, cx + halfW + 0.55, cy, z);
      rrPos.setXYZ(vi + 1, cx + halfW + 0.55, cy + 0.72, z);

      sPos.setXYZ(vi, cx - halfW - 22, cy - 2.35, z);
      sPos.setXYZ(vi + 1, cx - halfW, cy - 0.06, z);

      const waveOff = Math.sin(z * 0.06 + timeSec * 1.8) * 1.1 + foamWave;
      fPos.setXYZ(vi, cx - halfW - 24 + waveOff, cy - 2.08, z);
      fPos.setXYZ(vi + 1, cx - halfW - 18.5 + waveOff, cy - 2.08, z);

      const cliffWave = Math.sin(z * 0.045 + this.worldZ * 0.03) * 2.2;
      cPos.setXYZ(vi, cx + halfW, cy - 0.08, z);
      cPos.setXYZ(vi + 1, cx + halfW + 46, cy + 16 + cliffWave, z);
    }

    rPos.needsUpdate = true;
    rlPos.needsUpdate = true;
    rrPos.needsUpdate = true;
    sPos.needsUpdate = true;
    fPos.needsUpdate = true;
    cPos.needsUpdate = true;
    this.roadGeo.computeVertexNormals();
    this.cliffGeo.computeVertexNormals();

    const oPos = this.oceanGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i <= 36; i++) {
      const t = i / 36;
      const z = ROAD_NEAR_Z - t * (ROAD_TOTAL_Z + 110);
      const cx = this.roadCurveX(z);
      const cy = this.roadHillY(z) - 2.15;
      oPos.setXYZ(i * 2, cx - 340, cy, z);
      oPos.setXYZ(i * 2 + 1, cx - halfW - 10, cy, z);
    }
    oPos.needsUpdate = true;
    this.oceanGeo.computeVertexNormals();
  }

  private updateScenery(timeSec: number): void {
    const lodBushDist = this.activeQuality === 'low' ? -105 : this.activeQuality === 'medium' ? -155 : -225;
    const lodGrassDist = this.activeQuality === 'low' ? -62 : this.activeQuality === 'medium' ? -105 : -160;
    const lodPoolDist = this.activeQuality === 'low' ? -80 : -180;
    const lodSignDist = this.activeQuality === 'low' ? -150 : -260;

    const mapCfg = MAPS[this.mapId];
    const updateList = (
      props: RoadsideProp[],
      instA: THREE.InstancedMesh,
      instB?: THREE.InstancedMesh,
      kind: 'normal' | 'lampPole' | 'lampBulb' | 'lampPool' | 'tree' | 'villa' | 'roadSign' = 'normal',
      lodFarZ = -VISIBLE_DISTANCE - 40,
      fadeBand = 0,
    ) => {
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        const traveled = (this.worldZ + p.distOffset) % ROAD_TOTAL_Z;
        const z = ROAD_FAR_Z + traveled;
        const treeHidden =
          kind === 'tree' && mapCfg.treeDensity < 0.99 && ((i * 37 + 13) % 100) / 100 > mapCfg.treeDensity;
        if (z < lodFarZ || treeHidden) {
          _mat4.makeScale(0, 0, 0);
          instA.setMatrixAt(i, _mat4);
          if (instB) instB.setMatrixAt(i, _mat4);
          continue;
        }
        let lodFade = 1;
        if (fadeBand > 0) {
          const f = THREE.MathUtils.clamp((z - lodFarZ) / fadeBand, 0, 1);
          lodFade = f * f * (3 - 2 * f);
        }
        const cx = this.roadCurveX(z);
        const cy = this.roadHillY(z);
        const x = cx + p.side * p.lateralOffset;

        _pos.set(x, cy + p.yOffset, z);
        if (kind === 'lampBulb') {
          _pos.x -= p.side * 1.56;
          _pos.y += 7.66;
          _euler.set(0, 0, 0);
        } else if (kind === 'lampPool') {
          _pos.x -= p.side * 2.2;
          _pos.y += 0.04;
          _euler.set(0, 0, 0);
        } else if (kind === 'lampPole') {
          // Rotate left-side curved poles by PI so both sides arch inward over the highway
          _euler.set(0, p.side === -1 ? Math.PI : 0, 0);
        } else if (kind === 'roadSign') {
          _euler.set(0, p.side === 1 ? -0.14 : 0.14, 0);
        } else {
          _euler.set(0, (i * 0.7) % (Math.PI * 2), 0);
        }
        _quat.setFromEuler(_euler);
        const scaleMult = kind === 'tree' ? mapCfg.treeScale : kind === 'villa' ? mapCfg.villaScale : 1.0;
        const sc = p.scale * scaleMult * lodFade;
        _scale.set(sc, sc, sc);
        _mat4.compose(_pos, _quat, _scale);
        instA.setMatrixAt(i, _mat4);
        if (instB) instB.setMatrixAt(i, _mat4);
      }
      instA.instanceMatrix.needsUpdate = true;
      if (instB) instB.instanceMatrix.needsUpdate = true;
    };

    updateList(this.cypressProps, this.cypressTrunkInst, this.cypressCrownInst, 'tree');
    updateList(this.pineProps, this.pineTrunkInst, this.pineCrownInst, 'tree');
    updateList(this.bushProps, this.bushInst, undefined, 'normal', lodBushDist, 34);
    updateList(this.grassProps, this.grassInst, undefined, 'normal', lodGrassDist, 28);
    updateList(this.villaProps, this.villaInst, this.villaRoofInst, 'villa');
    updateList(this.rockProps, this.rockInst);
    updateList(this.postProps, this.postInst, undefined, 'normal', lodSignDist, 34);
    updateList(this.railPostProps, this.railPostInst, undefined, 'roadSign', lodSignDist, 34);
    updateList(this.chevronProps, this.chevronInst, this.chevronPostInst, 'roadSign', lodSignDist, 34);
    updateList(this.signProps, this.signInst, this.signPostInst, 'roadSign', lodSignDist, 34);
    updateList(this.lampProps, this.lampPoleInst, undefined, 'lampPole');
    updateList(this.lampProps, this.lampBulbInst, undefined, 'lampBulb');
    updateList(this.lampProps, this.lampPoolInst, undefined, 'lampPool', lodPoolDist, 34);

    // Road cat's-eye studs
    for (let i = 0; i < this.studOffsets.length; i++) {
      const s = this.studOffsets[i];
      const traveled = (this.worldZ + s.distOffset) % ROAD_TOTAL_Z;
      const z = ROAD_FAR_Z + traveled;
      _pos.set(this.roadCurveX(z) + s.x, this.roadHillY(z) + 0.03, z);
      _quat.identity();
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      this.studInst.setMatrixAt(i, _mat4);
    }
    this.studInst.instanceMatrix.needsUpdate = true;

    // Soaring coastal seagulls (only on coastal/jungle maps during clear daylight/sunset)
    const showGulls = mapCfg.gullsVisible && !TIME_THEMES[this.timeOfDay].isNight && this.weather !== 'rain';
    for (let i = 0; i < this.gulls.length; i++) {
      if (!showGulls) {
        _mat4.makeScale(0, 0, 0);
      } else {
        const g = this.gulls[i];
        const x = g.baseX + Math.sin(timeSec * 0.4 + g.phase) * 18 - this.curCurve * 8;
        const y = g.y + Math.sin(timeSec * 2.2 + g.phase) * 1.1;
        const z = g.z + Math.cos(timeSec * 0.3 + g.phase) * 12;
        const flap = Math.sin(timeSec * 6.5 + g.phase) * 0.32;
        _pos.set(x, y, z);
        _euler.set(0, Math.sin(timeSec * 0.5 + g.phase) * 0.4, flap);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
      }
      this.gullInst.setMatrixAt(i, _mat4);
    }
    this.gullInst.instanceMatrix.needsUpdate = true;

    this.mountainGroup.position.x = -this.curCurve * 8;
    this.lighthouseGroup.visible = this.mapId === 'coastal';
    this.lighthouseGroup.position.x = -102 - this.curCurve * 14;
    this.lhBeamGroup.rotation.y = timeSec * 0.85;
    this.skyMaterial.uniforms.uTime.value = timeSec;
    this.oceanMat.uniforms.uTime.value = timeSec;
    this.oceanMat.uniforms.uScrollZ.value = this.worldZ * 0.35;
    this.godRaysGroup.position.x = TIME_THEMES[this.timeOfDay].sunAzimuth * 120 - this.curCurve * 10;

    this.gantryGroup.position.set(this.roadCurveX(this.gantryZ), this.roadHillY(this.gantryZ), this.gantryZ);
    this.gantryGroup.rotation.y = Math.atan(this.roadCurveSlope(this.gantryZ)) * -0.5;
    this.gantryGroup.visible = this.gantryZ < 16 && this.gantryZ > -VISIBLE_DISTANCE;

    if (this.mode === 'timetrial') {
      this.checkpointGroup.position.set(
        this.roadCurveX(this.checkpointZ),
        this.roadHillY(this.checkpointZ),
        this.checkpointZ,
      );
      this.checkpointGroup.rotation.y = Math.atan(this.roadCurveSlope(this.checkpointZ)) * -0.5;
      this.checkpointGroup.visible = this.checkpointZ < 16 && this.checkpointZ > -VISIBLE_DISTANCE;
    } else {
      this.checkpointGroup.visible = false;
    }

    if (this.mode === 'multiplayer' || this.mode === 'racing') {
      const finishZ = -(this.raceDistanceM - this.worldZ);
      this.finishGroup.position.set(this.roadCurveX(finishZ), this.roadHillY(finishZ), finishZ);
      this.finishGroup.rotation.y = Math.atan(this.roadCurveSlope(finishZ)) * -0.5;
      this.finishGroup.visible = finishZ < 20 && finishZ > -VISIBLE_DISTANCE;
    } else {
      this.finishGroup.visible = false;
    }
  }

  public applyMap(mapId: MapId): void {
    this.mapId = mapId in MAPS ? mapId : 'coastal';
    const m = MAPS[this.mapId];

    // Swap overhead highway gantry banner cleanly
    if (this.gantryBannerMat) {
      if (this.gantryBannerMat.map) this.gantryBannerMat.map.dispose();
      this.gantryBannerMat.map = createGantryBannerTexture(m.gantryLabel, m.accentHex);
      this.gantryBannerMat.needsUpdate = true;
    }

    // Update foliage, bark, shrub, grass, rock, and architecture materials
    this.trunkMat.color.setHex(m.trunkColor);
    this.pineFoliageMat.color.setHex(0xffffff);
    this.umbrellaFoliageMat.color.setHex(0xffffff);
    this.bushMat.color.setHex(m.bushColor);
    this.grassMat.color.setHex(m.grassColor);
    this.rockMat.color.setHex(m.rockColor);
    this.villaBodyMat.color.setHex(m.villaBody);
    this.villaRoofMat.color.setHex(m.villaRoof);
    this.foamMat.color.setHex(m.waterFoam);
    this.foamMat.opacity = m.foamOpacity;

    // Retint instanced tree crowns & shrubs for rich natural biome variation
    const baseC = new THREE.Color(m.foliageBase);
    const altC = new THREE.Color(m.foliageAlt);
    const workC = new THREE.Color();
    for (let i = 0; i < this.cypressProps.length; i++) {
      const shade = 0.86 + (i % 5) * 0.065;
      workC.copy(i % 2 === 0 ? baseC : altC).multiplyScalar(shade);
      this.cypressCrownInst.setColorAt(i, workC);
    }
    if (this.cypressCrownInst.instanceColor) this.cypressCrownInst.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.pineProps.length; i++) {
      const shade = 0.88 + (i % 4) * 0.07;
      workC.copy(i % 3 === 0 ? baseC : altC).multiplyScalar(shade);
      this.pineCrownInst.setColorAt(i, workC);
    }
    if (this.pineCrownInst.instanceColor) this.pineCrownInst.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.bushProps.length; i++) {
      const shade = 0.82 + (i % 4) * 0.09;
      workC.setRGB(shade, shade * 1.02, shade * 0.96);
      this.bushInst.setColorAt(i, workC);
    }
    if (this.bushInst.instanceColor) this.bushInst.instanceColor.needsUpdate = true;

    // Configure ambient atmospheric particles (snow / embers / dust / spores)
    if (this.ambientMat) {
      this.ambientMat.color.setHex(m.ambientColor);
      this.ambientMat.opacity = m.ambientParticles === 'embers' ? 0.92 : m.ambientParticles === 'snow' ? 0.84 : 0.48;
      this.ambientMat.blending =
        m.ambientParticles === 'embers' || m.ambientParticles === 'spores'
          ? THREE.AdditiveBlending
          : THREE.NormalBlending;
      this.ambientMat.needsUpdate = true;
    }

    // Re-harmonize lighting, sky, water shader & fog with the active biome
    this.applyTheme(this.timeOfDay);
  }

  public applyTheme(themeId: TimeOfDay): void {
    this.timeOfDay = themeId;
    const t = TIME_THEMES[themeId];
    const m = MAPS[this.mapId];

    // Update atmospheric GLSL sky shader uniforms (blended gently with biome mood)
    const u = this.skyMaterial.uniforms;
    u.uZenithColor.value.set(t.skyTop);
    u.uMidColor.value.set(t.skyMid);
    u.uHorizonColor.value.set(t.skyHorizon);
    if (m.fogTintStrength > 0) {
      u.uHorizonColor.value.lerp(new THREE.Color(m.fogTintHex), m.fogTintStrength * (t.isNight ? 0.45 : 0.65));
    }
    u.uSunColor.value.set(t.sunColor);
    u.uSunDir.value.set(t.sunAzimuth * 0.9, Math.max(0.08, t.sunElevation * 0.65), -0.88).normalize();
    if (themeId === 'golden') {
      u.uCloudColor.value.set(m.id === 'volcano' ? '#ff9d6b' : m.id === 'alpine' ? '#fce8e6' : '#ffd0a6');
      u.uCloudShadowColor.value.set(m.id === 'volcano' ? '#2e1616' : '#6b415a');
      u.uCloudOpacity.value = 0.78;
      u.uStarStrength.value = 0.0;
    } else if (themeId === 'day') {
      u.uCloudColor.value.set(m.id === 'volcano' ? '#7a6360' : '#ffffff');
      u.uCloudShadowColor.value.set(m.id === 'volcano' ? '#2e2220' : '#96adc7');
      u.uCloudOpacity.value = m.id === 'desert' ? 0.35 : 0.62;
      u.uStarStrength.value = 0.0;
    } else {
      u.uCloudColor.value.set(m.id === 'volcano' ? '#4a2420' : '#2c3c63');
      u.uCloudShadowColor.value.set('#0b1021');
      u.uCloudOpacity.value = 0.52;
      u.uStarStrength.value = 0.95;
    }

    // Rebuild theme-matched equirectangular sky reflection environment
    if (this.envSourceTex) this.envSourceTex.dispose();
    if (this.pmremEnv) this.pmremEnv.dispose();
    this.envSourceTex = createReflectionEnvTexture(t);
    this.pmremEnv = this.pmremGenerator.fromEquirectangular(this.envSourceTex).texture;
    this.scene.environment = this.pmremEnv;

    this.hemiLight.color.setHex(t.hemiSky);
    if (m.id === 'alpine' && !t.isNight) this.hemiLight.color.lerp(new THREE.Color(0xdbeafe), 0.4);
    if (m.id === 'volcano') this.hemiLight.color.lerp(new THREE.Color(0xff7847), 0.32);
    if (m.id === 'jungle' && !t.isNight) this.hemiLight.color.lerp(new THREE.Color(0x9ae6b4), 0.25);
    this.hemiLight.groundColor.setHex(m.id === 'volcano' ? 0x6b2010 : m.id === 'alpine' ? 0x8da4ba : t.hemiGround);
    this.hemiLight.intensity = m.id === 'alpine' ? t.hemiIntensity * 1.12 : t.hemiIntensity;
    this.sunLight.color.setHex(t.sunHex);
    this.sunLight.intensity = t.sunIntensity;
    this.sunLight.position.set(t.sunAzimuth * 120, Math.max(14, t.sunElevation * 115), -72);
    this.rimLight.color.setHex(m.id === 'volcano' ? 0xff6b2b : m.id === 'alpine' ? 0x93c5fd : t.rimColor);
    this.rimLight.intensity = t.rimIntensity;

    // Update GLSL water/dune/magma shader colors matching active biome + lighting theme
    const ou = this.oceanMat.uniforms;
    const biomeDeep = new THREE.Color(m.waterDeep);
    if (t.isNight && m.id !== 'volcano') biomeDeep.multiplyScalar(0.45);
    ou.uDeepColor.value.copy(biomeDeep);
    const biomeShallow = new THREE.Color(m.waterShallow);
    if (t.isNight && m.id !== 'volcano') biomeShallow.multiplyScalar(0.5);
    ou.uShallowColor.value.copy(biomeShallow);
    ou.uSkyColor.value.copy(u.uHorizonColor.value);
    ou.uSkyZenithColor.value.copy(u.uZenithColor.value);
    ou.uLavaMode.value = m.id === 'volcano' ? 1.0 : 0.0;
    ou.uDesertMode.value = m.id === 'desert' ? 1.0 : 0.0;
    ou.uSunColor.value.set(m.id === 'volcano' ? '#ff9842' : t.sunColor);
    ou.uSunDir.value.copy(u.uSunDir.value);

    const blendedFog = new THREE.Color(t.fogHex);
    if (m.fogTintStrength > 0) {
      blendedFog.lerp(new THREE.Color(m.fogTintHex), m.fogTintStrength * (t.isNight ? 0.55 : 0.78));
    }
    ou.uFogColor.value.copy(blendedFog);

    this.cliffMat.color.setHex(t.isNight ? m.cliffNight : m.cliffColor);
    this.sandMat.color.setHex(t.isNight ? m.sandNight : m.sandColor);
    const roadC = new THREE.Color(t.roadTint).multiply(new THREE.Color(m.roadTintMult));
    this.roadMat.color.copy(roadC);
    this.lampBulbMat.color.setHex(t.lampGlow);
    this.lampPoolMat.color.setHex(t.lampGlow);
    this.lampPoolMat.opacity = t.isNight ? 0.62 : themeId === 'golden' ? 0.34 : 0.0;
    this.studMat.color.setHex(m.studOverride ?? t.studGlow);
    this.mountainMatFront.color.setHex(t.isNight ? m.mountainFrontNight : m.mountainFront);
    this.mountainMatBack.color.setHex(t.isNight ? m.mountainBackNight : m.mountainBack);
    this.renderer.toneMappingExposure =
      m.id === 'alpine' && themeId === 'day' ? 0.96 : themeId === 'golden' ? 1.04 : t.exposure;

    this.applyWeather(this.weather);
    this.updateHeadlights();
  }

  public applyWeather(weather: WeatherMode): void {
    this.weather = weather;
    const t = TIME_THEMES[this.timeOfDay];
    const m = MAPS[this.mapId];
    const qualityFogScale = this.activeQuality === 'low' ? 0.86 : 1.05;
    const u = this.skyMaterial.uniforms;
    const ou = this.oceanMat.uniforms;

    const biomeFog = new THREE.Color(t.fogHex);
    if (m.fogTintStrength > 0) {
      biomeFog.lerp(new THREE.Color(m.fogTintHex), m.fogTintStrength * (t.isNight ? 0.55 : 0.78));
    }

    if (weather === 'rain') {
      const fHex = t.isNight ? 0x0b1526 : 0x5c6d82;
      const rainFog = new THREE.Color(fHex).lerp(biomeFog, 0.25);
      this.fog.color.copy(rainFog);
      this.fog.near = 42 * qualityFogScale;
      this.fog.far = 195 * qualityFogScale;
      ou.uFogColor.value.copy(rainFog);
      ou.uFogNear.value = this.fog.near;
      ou.uFogFar.value = this.fog.far;
      // Glistening wet asphalt reflections in rain (rich without mirror glare)
      this.roadMat.roughness = 0.28;
      this.roadMat.metalness = 0.22;
      this.roadMat.clearcoat = 0.78;
      this.roadMat.clearcoatRoughness = 0.14;
      this.roadMat.envMapIntensity = 1.35;
      this.lampPoolMat.opacity = t.isNight ? 0.72 : 0.42;
      u.uCloudOpacity.value = 0.92;
      u.uCloudColor.value.set(t.isNight ? '#1e293b' : '#7c8b9e');
      u.uCloudShadowColor.value.set(t.isNight ? '#060a14' : '#3a4654');
      this.godRaysGroup.visible = false;
      this.sunLight.intensity = t.sunIntensity * 0.52;
      this.audio.setRainActive(m.id !== 'alpine');
    } else if (weather === 'mist') {
      const mistBase = new THREE.Color(t.isNight ? 0x16243d : 0xd2d9e0).lerp(biomeFog, 0.45);
      this.fog.color.copy(mistBase);
      this.fog.near = 36 * qualityFogScale;
      this.fog.far = 180 * qualityFogScale;
      ou.uFogColor.value.copy(mistBase);
      ou.uFogNear.value = this.fog.near;
      ou.uFogFar.value = this.fog.far;
      this.roadMat.roughness = 0.62;
      this.roadMat.metalness = 0.08;
      this.roadMat.clearcoat = 0.22;
      this.roadMat.clearcoatRoughness = 0.32;
      this.roadMat.envMapIntensity = 0.95;
      u.uCloudOpacity.value = 0.84;
      this.godRaysGroup.visible = false;
      this.sunLight.intensity = t.sunIntensity * 0.72;
      this.audio.setRainActive(false);
    } else {
      this.fog.color.copy(biomeFog);
      this.fog.near = t.fogNear * qualityFogScale;
      this.fog.far = t.fogFar * qualityFogScale;
      ou.uFogColor.value.copy(biomeFog);
      ou.uFogNear.value = this.fog.near;
      ou.uFogFar.value = this.fog.far;
      this.roadMat.roughness = m.id === 'alpine' ? 0.64 : 0.9;
      this.roadMat.metalness = m.id === 'alpine' ? 0.14 : 0.04;
      this.roadMat.clearcoat = m.id === 'alpine' ? 0.34 : 0.06;
      this.roadMat.clearcoatRoughness = m.id === 'alpine' ? 0.28 : 0.55;
      this.roadMat.envMapIntensity = m.id === 'alpine' ? 0.96 : 0.72;
      this.lampPoolMat.opacity = t.isNight ? 0.62 : this.timeOfDay === 'golden' ? 0.34 : 0.0;
      u.uCloudOpacity.value = this.timeOfDay === 'golden' ? 0.78 : this.timeOfDay === 'day' ? 0.62 : 0.52;
      this.godRaysGroup.visible = !t.isNight && m.id !== 'volcano';
      this.sunLight.intensity = t.sunIntensity;
      this.audio.setRainActive(false);
    }

    this.updateHeadlights();
  }

  private updateHeadlights(): void {
    const t = TIME_THEMES[this.timeOfDay];
    const m = MAPS[this.mapId];
    const isNight = t.isNight;
    const isGolden = this.timeOfDay === 'golden';
    const isRain = this.weather === 'rain';
    const isMist = this.weather === 'mist';
    const isVolcano = m.id === 'volcano';

    // Physically balanced 5800K LED low-beam intensity (with decay=1.6, gobo cutoff map)
    let spotIntensity = 0;
    let emitterGlow = 0.38;
    let drlGlow = 0.72;
    let trafficHeadGlow = 0.42;

    if (isNight) {
      spotIntensity = isRain ? 76 : isMist ? 66 : 68;
      emitterGlow = 2.45;
      drlGlow = 1.45;
      trafficHeadGlow = 1.95;
    } else if (isVolcano) {
      spotIntensity = isRain ? 42 : 34;
      emitterGlow = 2.05;
      drlGlow = 1.3;
      trafficHeadGlow = 1.65;
    } else if (isRain) {
      spotIntensity = isGolden ? 34 : 24;
      emitterGlow = 1.85;
      drlGlow = 1.25;
      trafficHeadGlow = 1.4;
    } else if (isMist) {
      spotIntensity = isGolden ? 26 : 18;
      emitterGlow = 1.65;
      drlGlow = 1.15;
      trafficHeadGlow = 1.25;
    } else if (isGolden) {
      spotIntensity = 14;
      emitterGlow = 1.25;
      drlGlow = 1.05;
      trafficHeadGlow = 0.95;
    }

    if (this.playerCar) {
      this.playerCar.headlightMaterial.emissiveIntensity = emitterGlow;
      this.playerCar.headlightDrlMaterial.emissiveIntensity = drlGlow;
      this.playerCar.headlightSpotLeft.intensity = spotIntensity;
      this.playerCar.headlightSpotRight.intensity = spotIntensity;
      // Enable controlled headlight shadow casting only on High hardware GPU at night
      const castHeadShadow = !this.isSoftwareGl && this.activeQuality === 'high' && isNight;
      this.playerCar.headlightSpotLeft.castShadow = castHeadShadow;
      this.playerCar.headlightSpotRight.castShadow = false;
    }

    for (const tc of this.trafficPool) {
      tc.rig.headlightMaterial.emissiveIntensity = trafficHeadGlow;
    }
  }

  public setTrafficDensity(density: TrafficDensity): void {
    this.trafficDensity = density;
  }

  public setDriverName(name: string): void {
    this.localDriverName = name || 'Driver';
  }

  public setCarConfig(cfg: {
    carId: CarId;
    paintId: string;
    rimId: RimId;
    underglowId: UnderglowId;
  }): void {
    const needsRebuild = cfg.carId !== this.carId;
    this.carId = cfg.carId;
    this.paintId = cfg.paintId;
    this.rimId = cfg.rimId;
    this.underglowId = cfg.underglowId;
    this.carSpec = CAR_SPECS.find((c) => c.id === cfg.carId) ?? CAR_SPECS[0];
    this.audio.setSoundProfile(this.carSpec.soundProfile);

    if (needsRebuild) {
      this.playerCar.headlightSpotLeft.shadow.map?.dispose();
      this.scene.remove(this.playerCar.root);
      this.playerCar = this.createCarMesh(cfg.carId, cfg.paintId, cfg.rimId, cfg.underglowId);
      this.scene.add(this.playerCar.root);
      this.updateHeadlights();
    } else {
      const paint = this.getPaintHexes(cfg.paintId);
      this.playerCar.paintMaterial.color.setHex(paint.hex);
      this.playerCar.stripeMaterial.color.setHex(paint.stripeHex);
      this.playerCar.rimMaterial.color.setHex(this.getRimHex(cfg.rimId));
      const glowHex = this.getUnderglowHex(cfg.underglowId);
      this.playerCar.underglowMesh.visible = glowHex !== 0;
      if (glowHex) {
        (this.playerCar.underglowMesh.material as THREE.MeshBasicMaterial).color.setHex(glowHex);
        (this.playerCar.underglowMesh.material as THREE.MeshBasicMaterial).opacity = 0.55;
      }
    }
  }

  public setQuality(setting: QualitySetting): void {
    this.qualitySetting = setting;
    this.lowFpsTimer = 0;
    this.applyQuality(this.resolveInitialQuality(setting));
    this.pushHud(true);
  }

  private applyQuality(tier: ResolvedQuality): void {
    this.activeQuality = tier;
    const dpr = window.devicePixelRatio || 1;
    let targetRatio = 1;
    let shadows = false;
    let shadowSize = 1024;

    if (this.isSoftwareGl) {
      targetRatio = 1;
      shadows = false;
    } else if (tier === 'low') {
      targetRatio = Math.min(dpr, 0.85);
      shadows = false;
    } else if (tier === 'medium') {
      targetRatio = Math.min(dpr, 1.25);
      shadows = true;
      shadowSize = 1024;
    } else {
      targetRatio = Math.min(dpr, 2.0);
      shadows = true;
      shadowSize = 2048;
    }

    this.renderer.setPixelRatio(targetRatio);
    this.renderer.shadowMap.enabled = shadows;
    this.sunLight.castShadow = shadows;
    if (shadows && this.sunLight.shadow.mapSize.width !== shadowSize) {
      this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    this.applyWeather(this.weather);
    this.handleResize();
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    if (mode !== 'racing' && mode !== 'multiplayer' && this.rivals.size > 0) {
      this.clearRivals();
    }
    this.pushHud(true);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  public cycleCamera(): CameraMode {
    const order: CameraMode[] = ['chase', 'low', 'hood'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    return this.cameraMode;
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public playUiClick(): void {
    this.audio.unlock();
    this.audio.playClick();
  }

  public setAutoAccelerate(enabled: boolean): void {
    this.autoAccelerate = enabled;
    this.pushHud(true);
  }

  public setTouchInput(control: keyof InputState, active: boolean): void {
    if (control !== 'touchMode') {
      this.input[control] = active;
    }
    this.input.touchMode = true;
    if (active) this.audio.unlock();
    if (control === 'up' || control === 'down' || control === 'nitro') {
      this.pushHud(true);
    }
  }

  // Multiplayer room synchronization
  public syncRoomPlayers(players: RivalPlayerState[], localId: string | null, raceDistanceM: number): void {
    this.localPlayerId = localId;
    this.raceDistanceM = raceDistanceM;

    const keepIds = new Set<string>();
    for (const p of players) {
      if (p.id === localId) continue;
      keepIds.add(p.id);

      const existing = this.rivals.get(p.id);
      if (existing) {
        existing.targetWorldZ = p.worldZ;
        existing.targetX = p.x;
        existing.targetSpeed = p.speed;
        existing.targetSteer = p.steer;
        existing.nitroActive = p.nitroActive;
        existing.finished = p.finished;
        existing.finishTime = p.finishTime;
      } else {
        const carId = (CAR_SPECS.some((c) => c.id === p.carId) ? p.carId : 'corsa') as CarId;
        const rimId = (RIM_OPTIONS.some((r) => r.id === p.rimId) ? p.rimId : 'silver') as RimId;
        const glowId = (UNDERGLOW_OPTIONS.some((u) => u.id === p.underglowId) ? p.underglowId : 'off') as UnderglowId;
        const rig = this.createCarMesh(carId, p.paintId, rimId, glowId);
        const tagSprite = createNameTagSprite(p.name, '#38bdf8');
        rig.root.add(tagSprite);
        rig.root.visible = false;
        this.scene.add(rig.root);

        this.rivals.set(p.id, {
          id: p.id,
          name: p.name,
          carId,
          paintId: p.paintId,
          rimId,
          underglowId: glowId,
          targetWorldZ: p.worldZ,
          targetX: p.x,
          targetSpeed: p.speed,
          targetSteer: p.steer,
          smoothWorldZ: p.worldZ,
          smoothX: p.x,
          smoothSteer: p.steer,
          nitroActive: p.nitroActive,
          finished: p.finished,
          finishTime: p.finishTime,
          rig,
          tagSprite,
        });
      }
    }

    for (const [id, ent] of this.rivals.entries()) {
      if (!keepIds.has(id)) {
        this.scene.remove(ent.rig.root);
        this.rivals.delete(id);
      }
    }
  }

  public updateRivalDelta(delta: Partial<RivalPlayerState> & { id: string }): void {
    const ent = this.rivals.get(delta.id);
    if (!ent) return;
    if (typeof delta.worldZ === 'number') ent.targetWorldZ = delta.worldZ;
    if (typeof delta.x === 'number') ent.targetX = delta.x;
    if (typeof delta.speed === 'number') ent.targetSpeed = delta.speed;
    if (typeof delta.steer === 'number') ent.targetSteer = delta.steer;
    if (typeof delta.nitroActive === 'boolean') ent.nitroActive = delta.nitroActive;
    if (typeof delta.finished === 'boolean') ent.finished = delta.finished;
    if (delta.finishTime !== undefined) ent.finishTime = delta.finishTime;
  }

  public clearRivals(): void {
    for (const ent of this.rivals.values()) {
      this.scene.remove(ent.rig.root);
      ent.rig.headlightSpotLeft.shadow.map?.dispose();
      ent.rig.headlightSpotRight.shadow.map?.dispose();
      const spriteMat = ent.tagSprite.material as THREE.SpriteMaterial;
      spriteMat.map?.dispose();
      spriteMat.dispose();
    }
    this.rivals.clear();
  }

  private seedRacingRivals(): void {
    const candidateCars: CarId[] = ['vipera', 'komet', 'qordgt40', 'monza', 'zenith', 'ronin'].filter(
      (id) => id !== this.carId,
    ) as CarId[];
    const aiPresets: Array<{
      id: string;
      name: string;
      paintId: string;
      rimId: RimId;
      glow: UnderglowId;
      tagHex: string;
      lane: number;
      startZ: number;
      paceOffset: number;
    }> = [
      {
        id: 'ai-marco',
        name: 'Marco',
        paintId: 'cobalt',
        rimId: 'silver',
        glow: 'cyan',
        tagHex: '#38bdf8',
        lane: 0,
        startZ: 14,
        paceOffset: 0.96,
      },
      {
        id: 'ai-elena',
        name: 'Elena',
        paintId: 'emerald',
        rimId: 'bronze',
        glow: 'amber',
        tagHex: '#fbbf24',
        lane: 3,
        startZ: 24,
        paceOffset: 1.0,
      },
      {
        id: 'ai-kenji',
        name: 'Kenji',
        paintId: 'crimson',
        rimId: 'obsidian',
        glow: 'red',
        tagHex: '#fb7185',
        lane: 1,
        startZ: 34,
        paceOffset: 1.03,
      },
    ];

    const basePlayerMax = this.carSpec.physics.maxSpeedMs;
    for (let i = 0; i < aiPresets.length; i++) {
      const preset = aiPresets[i];
      const carId = candidateCars[i % candidateCars.length] ?? 'vipera';
      const rig = this.createCarMesh(carId, preset.paintId, preset.rimId, preset.glow);
      rig.headlightSpotLeft.intensity = 0;
      rig.headlightSpotRight.intensity = 0;
      rig.headlightSpotLeft.castShadow = false;
      rig.headlightSpotRight.castShadow = false;
      const tagSprite = createNameTagSprite(preset.name, preset.tagHex);
      rig.root.add(tagSprite);
      rig.root.visible = true;
      this.scene.add(rig.root);

      const startX = LANE_CENTERS[preset.lane];
      const baseSpeedMs = THREE.MathUtils.clamp(basePlayerMax * preset.paceOffset, 56, 78);
      this.rivals.set(preset.id, {
        id: preset.id,
        name: preset.name,
        carId,
        paintId: preset.paintId,
        rimId: preset.rimId,
        underglowId: preset.glow,
        targetWorldZ: preset.startZ,
        targetX: startX,
        targetSpeed: 32,
        targetSteer: 0,
        smoothWorldZ: preset.startZ,
        smoothX: startX,
        smoothSteer: 0,
        nitroActive: false,
        finished: false,
        finishTime: null,
        rig,
        tagSprite,
        isAi: true,
        lane: preset.lane,
        baseSpeedMs,
        nitroTimer: 4.5 + i * 2.8,
        nitroBurstLeft: 0,
        laneCooldown: 0.4 + i * 0.25,
      });
    }
  }

  public startMultiplayerCountdown(value: number, seed: number): void {
    this.audio.unlock();
    this.mode = 'multiplayer';
    this.phase = 'countdown';
    this.countdownValue = value;
    this.raceSeed = seed;
    this.roadRngState = seed;
    this.worldZ = 0;
    this.speed = 0;
    this.playerVelX = 0;
    this.score = 0;
    this.raceTimeSec = 0;
    this.nitro = 80;
    this.nitroActive = false;
    this.combo = 1;
    this.health = this.maxHealth;
    this.nearMissCount = 0;
    this.maxSpeedKmh = 0;
    this.finishReason = null;
    this.lastEvent = null;
    this.curCurve = 0;
    this.curHill = 0;
    this.targetCurve = 0;
    this.targetHill = 0;
    this.seedInitialTraffic();
    this.audio.playCountdown(value);
    this.pushHud(true);
  }

  public startMultiplayerRace(seed: number): void {
    this.audio.unlock();
    this.mode = 'multiplayer';
    this.phase = 'playing';
    this.countdownValue = 0;
    this.raceSeed = seed;
    this.roadRngState = seed;
    this.speed = 24;
    this.raceTimeSec = 0;
    this.audio.playCountdown(0);
    this.emitEvent('GO!', `${(this.raceDistanceM / 1000).toFixed(1)} km Sprint`, 'cyan');
    this.pushHud(true);
  }

  public startGame(): void {
    this.audio.unlock();
    this.clearRivals();
    this.phase = 'playing';
    this.countdownValue = 0;
    this.worldZ = 0;
    this.speed = 32;
    this.playerX = 1.8;
    this.playerVelX = 0;
    this.steerAngle = 0;
    this.bodyRoll = 0;
    this.score = 0;
    this.raceTimeSec = 0;
    this.nitro = 70;
    this.nitroActive = false;
    this.drafting = false;
    this.combo = 1;
    this.comboTimer = 0;
    this.health = this.maxHealth;
    this.invulnTimer = 0;
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.timeLeft = 60;
    this.nearMissCount = 0;
    this.maxSpeedKmh = 0;
    this.pickupsCollected = 0;
    this.lastCoinsEarned = 0;
    this.finishReason = null;
    this.lastEvent = null;
    this.gantryZ = -180;
    this.nextCheckpointDist = 750;
    this.checkpointZ = -this.nextCheckpointDist;
    this.trafficSpawnTimer = 0.8;
    this.pickupSpawnTimer = 3.2;
    this.curCurve = 0;
    this.curHill = 0;
    this.targetCurve = 0;
    this.targetHill = 0;
    this.roadRngState = Math.floor(Math.random() * 999999) + 1;

    for (const p of this.pickupPool) {
      p.active = false;
      p.mesh.visible = false;
    }
    this.seedInitialTraffic();

    if (this.mode === 'racing') {
      this.raceDistanceM = 3500;
      this.seedRacingRivals();
      this.emitEvent('RACE START', '3.5 km vs 3 AI', 'cyan');
    } else if (this.mode === 'traffic') {
      this.emitEvent('TRAFFIC RUSH', '×1.5 Near Miss', 'amber');
    } else if (this.mode === 'timeless') {
      this.emitEvent('TIMELESS CRUISE', 'No Timer · No Limit', 'cyan');
    }
    this.pushHud(true);
  }

  public togglePause(): void {
    if (this.mode === 'multiplayer') return; // Live multiplayer runs in real time
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.audio.updateContinuous({
        active: false,
        speedRatio: 0,
        rpmRatio: 0,
        gear: 1,
        steerAmount: 0,
        nitroActive: false,
      });
      this.pushHud(true);
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastTimestamp = performance.now();
      this.pushHud(true);
    }
  }

  public playRewardChime(): void {
    this.audio.unlock();
    this.audio.playPickup();
  }

  public returnToMenu(): void {
    if ((this.phase === 'playing' || this.phase === 'paused') && this.worldZ > 60) {
      this.reportRunProgress(false);
    }
    this.phase = 'menu';
    this.finishReason = null;
    this.nitroActive = false;
    this.drafting = false;
    this.input.left = false;
    this.input.right = false;
    this.input.up = false;
    this.input.down = false;
    this.input.nitro = false;
    this.playerCar.root.visible = true;
    this.clearRivals();
    this.audio.updateContinuous({
      active: false,
      speedRatio: 0,
      rpmRatio: 0,
      gear: 1,
      steerAmount: 0,
      nitroActive: false,
    });
    this.pushHud(true);
  }

  private emitEvent(label: string, points: string, tone: 'amber' | 'cyan' | 'red'): void {
    this.eventSeq += 1;
    this.lastEvent = { id: this.eventSeq, label, points, tone };
    this.lastEventClear = performance.now() + 1150;
  }

  private spawnSparks(x: number, y: number, z: number, count: number): void {
    const budget = this.activeQuality === 'low' ? Math.ceil(count * 0.5) : count;
    let spawned = 0;
    for (const s of this.sparkData) {
      if (s.active) continue;
      s.active = true;
      s.x = x + (Math.random() - 0.5) * 0.8;
      s.y = y + Math.random() * 0.6;
      s.z = z + (Math.random() - 0.5) * 1.0;
      s.vx = (Math.random() - 0.5) * 14;
      s.vy = 2.5 + Math.random() * 7;
      s.vz = 4 + Math.random() * 14;
      s.maxLife = 0.28 + Math.random() * 0.26;
      s.life = s.maxLife;
      s.scale = 0.8 + Math.random() * 0.8;
      spawned += 1;
      if (spawned >= budget) break;
    }
  }

  private spawnSmoke(x: number, z: number): void {
    if (this.activeQuality === 'low') return;
    const s = this.smokeData.find((p) => !p.active);
    if (!s) return;
    s.active = true;
    s.x = x + (Math.random() - 0.5) * 0.25;
    s.y = 0.2;
    s.z = z;
    s.vx = (Math.random() - 0.5) * 1.6;
    s.vy = 0.9 + Math.random() * 1.0;
    s.vz = 6 + this.speed * 0.22;
    s.maxLife = 0.42 + Math.random() * 0.2;
    s.life = s.maxLife;
    s.scale = 0.7 + Math.random() * 0.6;
  }

  private spawnTrafficCar(): void {
    const inactive = this.trafficPool.filter((t) => !t.active);
    if (inactive.length === 0) return;

    const occupiedLanes = new Set<number>();
    for (const t of this.trafficPool) {
      if (t.active && t.z < -VISIBLE_DISTANCE + 78 && t.z > -VISIBLE_DISTANCE - 30) {
        occupiedLanes.add(t.lane);
      }
    }
    if (occupiedLanes.size >= 3) return;
    const freeLanes = [0, 1, 2, 3].filter((l) => !occupiedLanes.has(l));
    if (freeLanes.length === 0) return;

    const rng = this.mode === 'multiplayer' ? () => this.nextSeededRand() : Math.random;
    const lane = freeLanes[Math.floor(rng() * freeLanes.length)];
    const entity = inactive[Math.floor(rng() * inactive.length)];
    entity.active = true;
    entity.lane = lane;
    entity.x = LANE_CENTERS[lane];
    entity.z = -VISIBLE_DISTANCE - rng() * 18;
    const laneBase = lane <= 1 ? 21 : 27;
    entity.speed = laneBase + rng() * 6 + Math.min(8, this.worldZ * 0.0012);
    entity.nearMissed = false;
    entity.rig.root.visible = true;
  }

  private spawnPickup(): void {
    const slot = this.pickupPool.find((p) => !p.active);
    if (!slot) return;
    const lane = Math.floor(Math.random() * 4);
    if (this.trafficPool.some((t) => t.active && t.lane === lane && t.z < -180)) return;
    slot.active = true;
    slot.lane = lane;
    slot.x = LANE_CENTERS[lane];
    slot.z = -VISIBLE_DISTANCE + 10;
    slot.mesh.visible = true;
  }

  private stepSimulation(dt: number, nowSec: number): void {
    if (this.phase === 'paused') return;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      dt *= 0.25;
    }

    this.curveChangeTimer -= dt;
    if (this.curveChangeTimer <= 0) {
      const rng = this.mode === 'multiplayer' ? () => this.nextSeededRand() : Math.random;
      this.curveChangeTimer = 3.8 + rng() * 3.8;
      this.targetCurve = (rng() - 0.5) * 1.48;
      this.targetHill = (rng() - 0.45) * 0.72;
    }
    this.curCurve = THREE.MathUtils.damp(this.curCurve, this.targetCurve, 0.55, dt);
    this.curHill = THREE.MathUtils.damp(this.curHill, this.targetHill, 0.45, dt);

    let steerInput = 0;
    this.drafting = false;

    if (this.phase === 'menu') {
      this.speed = THREE.MathUtils.damp(this.speed, 36, 1.5, dt);
      this.nitroActive = false;
      let bestLane = 2;
      let bestClearance = -1;
      for (let lane = 0; lane < 4; lane++) {
        let minD = 999;
        for (const t of this.trafficPool) {
          if (t.active && t.lane === lane && t.z < 5 && t.z > -85) {
            minD = Math.min(minD, -t.z);
          }
        }
        if (minD > bestClearance) {
          bestClearance = minD;
          bestLane = lane;
        }
      }
      steerInput = THREE.MathUtils.clamp((LANE_CENTERS[bestLane] - this.playerX) * 0.55, -0.7, 0.7);
      this.playerVelX = THREE.MathUtils.damp(this.playerVelX, steerInput * 11, 5.5, dt);
      this.playerX += this.playerVelX * dt;
      this.menuOrbitAngle += dt * 0.24;
    } else if (this.phase === 'countdown') {
      this.speed = 0;
      this.nitroActive = false;
      this.audio.updateContinuous({
        active: true,
        speedRatio: 0.08,
        rpmRatio: this.input.up ? 0.72 : 0.18,
        gear: 1,
        steerAmount: 0,
        nitroActive: false,
      });
    } else if (this.phase === 'playing') {
      this.raceTimeSec += dt;
      steerInput = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);

      // Slipstream / drafting behind rival players or AI racers
      if (this.mode === 'multiplayer' || this.mode === 'racing') {
        for (const r of this.rivals.values()) {
          const dzAhead = r.smoothWorldZ - this.worldZ;
          if (dzAhead > 5 && dzAhead < 24 && Math.abs(r.smoothX - this.playerX) < 2.15) {
            this.drafting = true;
            this.nitro = Math.min(100, this.nitro + 12 * dt);
            break;
          }
        }
      }

      this.nitroActive = this.input.nitro && this.nitro > 4;
      if (this.nitroActive) {
        this.nitro = Math.max(0, this.nitro - this.carSpec.physics.nitroDrain * dt);
      } else {
        this.nitro = Math.min(100, this.nitro + 3.8 * dt);
      }

      const rainGripMult = this.weather === 'rain' ? 0.92 : 1.0;
      const baseCruiseMax = this.carSpec.physics.maxSpeedMs + Math.min(12, this.worldZ * 0.0015);
      const maxSpeed =
        baseCruiseMax + (this.nitroActive ? this.carSpec.physics.nitroBoostMs : 0) + (this.drafting ? 8 : 0);
      const gasHeld = this.input.up || (this.autoAccelerate && !this.input.down) || this.nitroActive;

      if (this.input.down) {
        this.speed = THREE.MathUtils.damp(this.speed, 10, 4.4, dt);
      } else if (this.nitroActive) {
        this.speed = THREE.MathUtils.damp(this.speed, maxSpeed, 3.0, dt);
      } else if (gasHeld) {
        this.speed = THREE.MathUtils.damp(this.speed, maxSpeed, this.carSpec.physics.accelRate, dt);
      } else {
        this.speed = THREE.MathUtils.damp(this.speed, 20, 1.05, dt);
      }

      const latSpeed = (this.carSpec.physics.handlingRate + Math.min(5, this.speed * 0.055)) * rainGripMult;
      const curveDrift = -this.curCurve * (this.speed * 0.062);
      const desiredVelX = steerInput * latSpeed + curveDrift;
      this.playerVelX = THREE.MathUtils.damp(this.playerVelX, desiredVelX, this.weather === 'rain' ? 6.4 : 8.8, dt);
      this.playerX += this.playerVelX * dt;

      if (this.playerX < -MAX_PLAYER_LATERAL) {
        this.playerX = -MAX_PLAYER_LATERAL;
        this.playerVelX = Math.max(0, this.playerVelX * -0.25);
        this.speed *= 0.992;
        this.spawnSparks(this.playerX - 1.0, 0.3, -1.2, 2);
      } else if (this.playerX > MAX_PLAYER_LATERAL) {
        this.playerX = MAX_PLAYER_LATERAL;
        this.playerVelX = Math.min(0, this.playerVelX * -0.25);
        this.speed *= 0.992;
        this.spawnSparks(this.playerX + 1.0, 0.3, -1.2, 2);
      }

      // Emit realistic rear tire smoke / water spray on sharp steering or braking
      if ((Math.abs(steerInput) > 0.65 && this.speed > 32) || this.input.down || (this.weather === 'rain' && this.speed > 30)) {
        if (Math.random() < (this.weather === 'rain' ? 0.55 : 0.35)) {
          this.spawnSmoke(this.playerX - 0.95, 1.5);
          this.spawnSmoke(this.playerX + 0.95, 1.5);
        }
      }

      const speedKmh = this.speed * 3.6;
      if (speedKmh > this.maxSpeedKmh) this.maxSpeedKmh = speedKmh;
      this.score += this.speed * dt * (1.2 + (this.nitroActive ? 1.1 : 0)) * (1 + (this.combo - 1) * 0.12);

      if (this.combo > 1) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.combo = 1;
      }
      if (this.invulnTimer > 0) this.invulnTimer -= dt;

      if (this.mode === 'timetrial') {
        this.timeLeft -= dt;
        this.checkpointZ += this.speed * dt;
        if (this.checkpointZ >= 0) {
          this.timeLeft += 15;
          this.score += 750;
          this.nitro = Math.min(100, this.nitro + 25);
          this.audio.playCheckpoint();
          this.emitEvent('CHECKPOINT', '+15s', 'cyan');
          this.nextCheckpointDist = 780 + Math.min(320, Math.floor(this.worldZ * 0.05));
          this.checkpointZ = -this.nextCheckpointDist;
        }
        if (this.timeLeft <= 0) {
          this.timeLeft = 0;
          this.triggerGameOver('time');
        }
      } else if ((this.mode === 'multiplayer' || this.mode === 'racing') && this.worldZ >= this.raceDistanceM) {
        this.audio.playCheckpoint();
        this.triggerGameOver('finish');
      }

      // Send throttled position delta to multiplayer server
      if (this.mode === 'multiplayer') {
        this.callbacks.onMultiplayerState?.({
          worldZ: this.worldZ,
          x: this.playerX,
          speed: this.speed,
          steer: steerInput,
          nitroActive: this.nitroActive,
          score: this.score,
        });
      }

      const speedRatio = THREE.MathUtils.clamp((this.speed - 14) / 84, 0, 1);
      const gearFloat = 1 + speedRatio * 5.2;
      const gear = THREE.MathUtils.clamp(Math.floor(gearFloat), 1, 6);
      const rpmRatio = THREE.MathUtils.clamp((gearFloat - Math.floor(gearFloat)) * 0.65 + speedRatio * 0.35, 0.1, 1);
      this.audio.updateContinuous({
        active: true,
        speedRatio,
        rpmRatio,
        gear,
        steerAmount: steerInput,
        nitroActive: this.nitroActive,
      });
    } else if (this.phase === 'gameover') {
      this.speed = THREE.MathUtils.damp(this.speed, 0, 2.2, dt);
      this.nitroActive = false;
      this.audio.updateContinuous({
        active: false,
        speedRatio: 0,
        rpmRatio: 0,
        gear: 1,
        steerAmount: 0,
        nitroActive: false,
      });
    }

    const dz = this.speed * dt;
    this.worldZ += dz;

    // Scroll PBR road textures toward camera (ocean uses zero-flicker GLSL wave shader)
    this.roadTex.offset.y = -((this.worldZ / 16.5) % 1);
    this.roadNormalTex.offset.y = this.roadTex.offset.y;
    this.roadRoughTex.offset.y = this.roadTex.offset.y;

    this.gantryZ += dz;
    if (this.gantryZ > 24) {
      this.gantryZ = -220 - Math.random() * 60;
    }

    if (this.phase === 'playing' || this.phase === 'menu') {
      this.trafficSpawnTimer -= dt;
      const densityMult = this.trafficDensity === 'light' ? 1.45 : this.trafficDensity === 'heavy' ? 0.68 : 1.0;
      const modeMult = this.mode === 'traffic' ? 0.6 : 1.0;
      const floorInterval = this.mode === 'traffic' ? 0.42 : 0.52;
      const baseInterval =
        this.phase === 'menu' ? 1.65 : Math.max(floorInterval, 1.38 - Math.min(0.65, this.worldZ * 0.00012));
      if (this.trafficSpawnTimer <= 0) {
        this.trafficSpawnTimer = Math.max(0.32, baseInterval * densityMult * modeMult);
        this.spawnTrafficCar();
      }
    }

    if (this.phase === 'playing') {
      this.pickupSpawnTimer -= dt;
      if (this.pickupSpawnTimer <= 0) {
        this.pickupSpawnTimer = 5.4 + Math.random() * 3.4;
        this.spawnPickup();
      }
    }

    // Update traffic with distance LOD, realistic wheel rotation & subtle suspension movement
    const trafficDetailLodZ = this.activeQuality === 'low' ? -88 : this.activeQuality === 'medium' ? -125 : -165;
    const trafficBlink = Math.floor(nowSec * 3.0) % 2 === 0;
    const isBike = Boolean(this.playerCar.isBike);
    const pHalfW = isBike ? 0.46 : 0.92;
    const pHalfL = isBike ? 1.15 : 2.05;
    for (let i = 0; i < this.trafficPool.length; i++) {
      const t = this.trafficPool[i];
      if (!t.active) continue;
      t.z += (this.speed - t.speed) * dt;
      if (t.z > 24 || t.z < -VISIBLE_DISTANCE - 48) {
        t.active = false;
        t.rig.root.visible = false;
        continue;
      }

      // Close-range LOD toggle saves draw/triangle cost for distant traffic on Android
      t.rig.detailGroup.visible = t.z > trafficDetailLodZ;

      const cx = this.roadCurveX(t.z);
      const cy = this.roadHillY(t.z);
      t.rig.root.position.set(cx + t.x, cy, t.z);
      t.rig.root.rotation.y = -Math.atan(this.roadCurveSlope(t.z)) * 0.6;
      // Subtle road-surface suspension heave & body roll
      t.rig.bodyGroup.position.y = Math.sin(nowSec * 6.5 + i * 1.9 + t.z * 0.14) * 0.02;
      t.rig.bodyGroup.rotation.z = Math.cos(nowSec * 3.2 + i * 2.1) * 0.014;
      // Occasional subtle hazard/indicator blink for realistic highway life
      const showInd = i % 7 === 0 && trafficBlink && t.z > -95;
      t.rig.indicatorRightMaterial.emissiveIntensity = showInd ? 2.1 : 0.12;
      t.rig.indicatorLeftMaterial.emissiveIntensity = 0.12;
      for (const w of t.rig.wheels) {
        w.rotation.x -= t.speed * dt * 2.45;
      }

      if (this.phase === 'playing') {
        const dx = Math.abs(this.playerX - t.x);
        const dzCar = Math.abs(t.z);
        const hitX = pHalfW + t.rig.halfWidth - 0.14;
        const hitZ = pHalfL + t.rig.halfLength - 0.35;

        if (dx < hitX && dzCar < hitZ) {
          if (this.invulnTimer <= 0) this.handleCrash(t);
        } else if (!t.nearMissed && t.z > -1.0 && t.z < 3.8 && dx < hitX + 1.55 && this.speed > 26) {
          t.nearMissed = true;
          this.combo = Math.min(10, this.combo + 1);
          this.comboTimer = 4.2;
          this.nearMissCount += 1;
          const bonus = Math.round((this.mode === 'traffic' ? 375 : 250) * this.combo);
          this.score += bonus;
          this.nitro = Math.min(100, this.nitro + (this.mode === 'traffic' ? 18 : 12));
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
          this.audio.playNearMiss(this.combo);
          this.emitEvent(
            this.combo > 1 ? `NEAR MISS ×${this.combo}` : 'NEAR MISS',
            `+${bonus}`,
            'amber',
          );
        }
      }
    }

    // Update live multiplayer rival cars and solo Racing mode AI opponents
    for (const r of this.rivals.values()) {
      if (r.isAi && this.phase === 'playing') {
        const currentLane = r.lane ?? 1;
        r.laneCooldown = Math.max(0, (r.laneCooldown ?? 0) - dt);
        const relZToPlayer = -(r.targetWorldZ - this.worldZ);

        // Check for traffic ahead of this AI car in its lane and dodge cleanly
        let blocked = false;
        let blockedDist = 999;
        for (let i = 0; i < this.trafficPool.length; i++) {
          const t = this.trafficPool[i];
          if (!t.active) continue;
          const distAhead = relZToPlayer - t.z; // positive = traffic is ahead of AI
          if (distAhead > -4 && distAhead < 38 && Math.abs(t.x - r.targetX) < 2.25) {
            blocked = true;
            if (distAhead < blockedDist) blockedDist = distAhead;
          }
        }

        if (blocked && r.laneCooldown <= 0) {
          let bestLane = currentLane;
          let bestClearance = -1;
          const candidates = [currentLane - 1, currentLane + 1].filter((l) => l >= 0 && l < 4);
          for (const cand of candidates) {
            const candX = LANE_CENTERS[cand];
            let minClear = 120;
            for (let i = 0; i < this.trafficPool.length; i++) {
              const t = this.trafficPool[i];
              if (!t.active) continue;
              if (Math.abs(t.x - candX) < 2.1) {
                const d = relZToPlayer - t.z;
                if (d > -6 && d < minClear) minClear = d;
              }
            }
            if (minClear > bestClearance) {
              bestClearance = minClear;
              bestLane = cand;
            }
          }
          if (bestLane !== currentLane && bestClearance > blockedDist + 6) {
            r.lane = bestLane;
            r.laneCooldown = 0.72;
          }
        }

        const desiredX = LANE_CENTERS[r.lane ?? currentLane];
        const dxLane = desiredX - r.targetX;
        r.targetSteer = THREE.MathUtils.clamp(dxLane * 0.48, -1, 1);
        r.targetX = THREE.MathUtils.damp(r.targetX, desiredX, 6.2, dt);

        // Periodic nitro bursts and gentle competitive rubber-banding
        if ((r.nitroBurstLeft ?? 0) > 0) {
          r.nitroBurstLeft = Math.max(0, (r.nitroBurstLeft ?? 0) - dt);
          r.nitroActive = r.nitroBurstLeft > 0;
        } else {
          r.nitroActive = false;
          r.nitroTimer = (r.nitroTimer ?? 5) - dt;
          if (r.nitroTimer <= 0 && !blocked) {
            r.nitroBurstLeft = 1.6 + Math.random() * 1.1;
            r.nitroTimer = 6.5 + Math.random() * 5.0;
          }
        }

        const gapAheadOfPlayer = r.targetWorldZ - this.worldZ;
        let rubberBand = 0;
        if (gapAheadOfPlayer < -55) {
          rubberBand = Math.min(12, (-gapAheadOfPlayer - 55) * 0.14);
        } else if (gapAheadOfPlayer > 85) {
          rubberBand = -Math.min(11, (gapAheadOfPlayer - 85) * 0.11);
        }

        const trafficSlow = blocked && blockedDist < 18 ? 0.8 : 1.0;
        const desiredSpeed =
          ((r.baseSpeedMs ?? 66) + (r.nitroActive ? 10 : 0) + rubberBand) * trafficSlow;
        r.targetSpeed = THREE.MathUtils.damp(r.targetSpeed, Math.max(24, desiredSpeed), 2.1, dt);
        r.targetWorldZ += r.targetSpeed * dt;

        if (!r.finished && r.targetWorldZ >= this.raceDistanceM) {
          r.finished = true;
          r.finishTime = this.raceTimeSec;
        }
      }

      r.smoothWorldZ = THREE.MathUtils.damp(r.smoothWorldZ, r.targetWorldZ, 10, dt);
      r.smoothX = THREE.MathUtils.damp(r.smoothX, r.targetX, 10, dt);
      r.smoothSteer = THREE.MathUtils.damp(r.smoothSteer, r.targetSteer, 10, dt);

      const relZ = -(r.smoothWorldZ - this.worldZ);
      const visible = relZ > -VISIBLE_DISTANCE && relZ < 24;
      r.rig.root.visible = visible;
      if (!visible) continue;

      const cx = this.roadCurveX(relZ);
      const cy = this.roadHillY(relZ);
      r.rig.root.position.set(cx + r.smoothX, cy, relZ);
      r.rig.root.rotation.y = -Math.atan(this.roadCurveSlope(relZ)) * 0.65 - r.smoothSteer * 0.08;
      r.rig.bodyGroup.rotation.z = -r.smoothSteer * 0.08;
      r.rig.nitroFlames.visible = r.nitroActive;
      for (const w of r.rig.wheels) {
        w.rotation.x -= r.targetSpeed * dt * 2.5;
      }
    }

    // Update nitro pickups
    for (const p of this.pickupPool) {
      if (!p.active) continue;
      p.z += dz;
      p.phase += dt * 3.4;
      if (p.z > 14) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.set(this.roadCurveX(p.z) + p.x, this.roadHillY(p.z) + Math.sin(p.phase) * 0.22, p.z);
      p.mesh.rotation.y += dt * 2.5;
      if (this.phase === 'playing' && Math.abs(this.playerX - p.x) < 1.85 && Math.abs(p.z) < 2.8) {
        p.active = false;
        p.mesh.visible = false;
        this.nitro = Math.min(100, this.nitro + 36);
        this.score += 300;
        this.pickupsCollected += 1;
        this.audio.playPickup();
        this.emitEvent('NITRO CELL', '+36%', 'cyan');
      }
    }

    // Update player car or motorcycle pose with realistic suspension heave & lean physics
    const isPlayerBike = Boolean(this.playerCar.isBike);
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, steerInput * (isPlayerBike ? 0.28 : 0.34), 12, dt);
    const targetRoll = -steerInput * (isPlayerBike ? 0.42 : 0.088);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, isPlayerBike ? 9.5 : 8.5, dt);
    this.wheelSpin += this.speed * dt * (isPlayerBike ? 2.95 : 2.55);

    const roadBob = Math.sin(this.worldZ * 0.24) * 0.012 + Math.cos(nowSec * 14.0) * 0.004 * (this.speed / 60);
    this.playerCar.root.position.set(this.playerX, 0, 0);
    this.playerCar.root.rotation.y = -this.playerVelX * (isPlayerBike ? 0.022 : 0.018);
    this.playerCar.bodyGroup.position.y = roadBob;
    this.playerCar.bodyGroup.rotation.z = this.bodyRoll;
    const squatTarget = isPlayerBike
      ? this.input.down
        ? 0.058
        : this.nitroActive
          ? -0.095
          : this.phase === 'playing' && (this.input.up || this.autoAccelerate)
            ? -0.028
            : 0.005
      : this.input.down
        ? 0.042
        : this.nitroActive
          ? -0.032
          : this.phase === 'playing' && (this.input.up || this.autoAccelerate)
            ? -0.016
            : 0.008;
    this.playerCar.bodyGroup.rotation.x = THREE.MathUtils.damp(
      this.playerCar.bodyGroup.rotation.x,
      squatTarget,
      9,
      dt,
    );

    for (const pivot of this.playerCar.frontWheelPivots) pivot.rotation.y = -this.steerAngle;
    if (this.playerCar.steeringWheel) {
      this.playerCar.steeringWheel.rotation.z = this.steerAngle * 2.4;
    }
    for (const w of this.playerCar.wheels) w.rotation.x = -this.wheelSpin;

    // Adaptive dual LED headlight aim follows steering direction smoothly into turns
    const aimOffsetX = this.steerAngle * 9.5 + this.curCurve * 3.8;
    const baseTX = this.playerCar.headlightTargetBaseX;
    const baseTY = this.playerCar.headlightTargetBaseY;
    const baseTZ = this.playerCar.headlightTargetBaseZ;
    this.playerCar.headlightTargetLeft.position.set(-baseTX + aimOffsetX, baseTY, baseTZ);
    this.playerCar.headlightTargetRight.position.set(baseTX + aimOffsetX, baseTY, baseTZ);

    // Natural automotive lighting: brake LEDs + halo, reverse lamps near stop, blinking amber indicators
    const braking = this.input.down;
    this.playerCar.brakeLightMaterial.emissiveIntensity = braking ? 3.8 : 1.45;
    this.playerCar.tailHaloMaterial.opacity = braking ? 0.36 : 0.16;
    const reverseGlow = braking && this.speed < 14 ? 2.4 : 0.12;
    this.playerCar.reverseLightMaterial.emissiveIntensity = reverseGlow;

    const blinkOn = Math.floor(nowSec * 3.8) % 2 === 0;
    const indLeft = this.phase === 'playing' && this.input.left && blinkOn;
    const indRight = this.phase === 'playing' && this.input.right && blinkOn;
    this.playerCar.indicatorLeftMaterial.emissiveIntensity = indLeft ? 2.8 : 0.14;
    this.playerCar.indicatorRightMaterial.emissiveIntensity = indRight ? 2.8 : 0.14;
    this.playerCar.nitroFlames.visible = this.nitroActive;
    if (this.nitroActive) {
      const flick = 0.85 + Math.random() * 0.48;
      this.playerCar.flameLeft.scale.set(1, 1, flick);
      this.playerCar.flameRight.scale.set(1, 1, flick * 0.96);
    }

    // Dynamic impact flash & nitro glow pulse
    this.impactFlashIntensity = THREE.MathUtils.damp(this.impactFlashIntensity, 0, 9, dt);
    if (this.nitroActive) {
      this.impactFlashLight.color.setHex(
        this.carId === 'komet' || this.carId === 'zenith'
          ? 0xa78bfa
          : this.carId === 'monza' || this.carId === 'qordgt40'
            ? 0xf59e0b
            : this.carId === 'titan'
              ? 0xf97316
              : this.carId === 'ronin'
                ? 0x34d399
                : 0x38bdf8,
      );
      this.impactFlashLight.position.set(this.playerX, 0.7, 3.0);
      this.impactFlashLight.intensity = 2.8 + Math.random() * 1.4;
    } else if (this.impactFlashIntensity > 0.05) {
      this.impactFlashLight.color.setHex(0xffb454);
      this.impactFlashLight.intensity = this.impactFlashIntensity;
    } else {
      this.impactFlashLight.intensity = 0;
    }

    this.playerCar.root.visible =
      this.invulnTimer > 0 && this.phase === 'playing' ? Math.floor(this.invulnTimer * 16) % 2 === 0 : true;

    this.updateRoadMeshes(nowSec);
    this.updateScenery(nowSec);
    this.updateParticles(dt);
    this.updateCamera(dt, steerInput);

    if (this.lastEvent && performance.now() > this.lastEventClear) {
      this.lastEvent = null;
    }
  }

  private spawnDebris(x: number, y: number, z: number, count: number): void {
    const budget = this.activeQuality === 'low' ? Math.ceil(count * 0.45) : count;
    let spawned = 0;
    for (const d of this.debrisData) {
      if (d.active) continue;
      d.active = true;
      d.x = x + (Math.random() - 0.5) * 1.1;
      d.y = y + Math.random() * 0.5;
      d.z = z + (Math.random() - 0.5) * 0.8;
      d.vx = (Math.random() - 0.5) * 16;
      d.vy = 4.5 + Math.random() * 8.5;
      d.vz = 5 + Math.random() * 14;
      d.maxLife = 0.65 + Math.random() * 0.45;
      d.life = d.maxLife;
      d.scale = 0.7 + Math.random() * 0.9;
      spawned += 1;
      if (spawned >= budget) break;
    }
  }

  private handleCrash(t: TrafficEntity): void {
    this.audio.playCrash();
    const cx = (this.playerX + t.x) * 0.5;
    const cz = t.z * 0.5;
    this.spawnSparks(cx, 0.9, cz, 38);
    this.spawnDebris(cx, 0.85, cz, 14);
    this.impactFlashLight.position.set(cx, 1.4, cz);
    this.impactFlashIntensity = 12;
    this.shakeIntensity = 1.05;
    this.hitstopTimer = 0.14;
    this.invulnTimer = 1.6;
    this.combo = 1;
    this.nitroActive = false;
    this.speed = Math.max(18, this.speed * 0.45);
    t.x += t.x >= this.playerX ? 2.2 : -2.2;
    t.speed *= 0.85;

    if (this.mode === 'endless' || this.mode === 'traffic') {
      this.health -= 1;
      this.emitEvent('IMPACT', `${this.health} HULL LEFT`, 'red');
      if (this.health <= 0) this.triggerGameOver('crash');
    } else if (this.mode === 'timetrial') {
      this.timeLeft = Math.max(0, this.timeLeft - 2.5);
      this.emitEvent('IMPACT', '-2.5s', 'red');
    } else if (this.mode === 'timeless') {
      this.emitEvent('BUMP', 'KEEP CRUISING', 'amber');
    } else {
      this.emitEvent('IMPACT', 'SLOWED', 'red');
    }
  }

  private reportRunProgress(finishedRace: boolean): number {
    const distKm = this.worldZ / 1000;
    const { localRank } = this.buildStandings();
    const distCoins = Math.floor(this.worldZ / 65);
    const nearCoins = this.nearMissCount * 5;
    const pickupCoins = this.pickupsCollected * 6;
    const raceBonus =
      finishedRace && (this.mode === 'racing' || this.mode === 'multiplayer')
        ? localRank === 1
          ? 120
          : localRank === 2
            ? 75
            : 40
        : 0;
    const coinsEarned = Math.max(0, distCoins + nearCoins + pickupCoins + raceBonus);
    this.lastCoinsEarned = coinsEarned;
    this.callbacks.onRunComplete?.({
      distanceKm: distKm,
      nearMissCount: this.nearMissCount,
      maxSpeedKmh: Math.round(this.maxSpeedKmh),
      pickupsCollected: this.pickupsCollected,
      mode: this.mode,
      vehicleType: this.carSpec.vehicleType,
      finishedRace: finishedRace && (this.mode === 'racing' || this.mode === 'multiplayer'),
      localRank,
      coinsEarned,
    });
    return coinsEarned;
  }

  private triggerGameOver(reason: 'crash' | 'time' | 'finish'): void {
    this.phase = 'gameover';
    this.finishReason = reason;
    const finalScore = Math.round(this.score);
    const distKm = this.worldZ / 1000;
    let updated = false;
    if (finalScore > this.bestScore) {
      this.bestScore = finalScore;
      updated = true;
    }
    if (distKm > this.bestDistanceKm) {
      this.bestDistanceKm = distKm;
      updated = true;
    }
    if (updated) this.callbacks.onBestUpdate?.(this.bestScore, this.bestDistanceKm);
    this.reportRunProgress(reason === 'finish');
    this.pushHud(true);
  }

  private updateParticles(dt: number): void {
    // Sparks
    for (let i = 0; i < this.sparkData.length; i++) {
      const s = this.sparkData[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        _mat4.makeScale(0, 0, 0);
        this.sparkInst.setMatrixAt(i, _mat4);
        continue;
      }
      s.vy -= 22 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y < 0.05) {
        s.y = 0.05;
        s.vy = Math.abs(s.vy) * 0.42; // realistic bounce off asphalt
      }
      s.z += s.vz * dt;
      const ratio = s.life / s.maxLife;
      _pos.set(s.x, s.y, s.z);
      _euler.set(s.vy * 0.08, Math.atan2(s.vx, s.vz), 0);
      _quat.setFromEuler(_euler);
      _scale.set(ratio * s.scale, ratio * s.scale, ratio * s.scale * 1.9);
      _mat4.compose(_pos, _quat, _scale);
      this.sparkInst.setMatrixAt(i, _mat4);
    }
    this.sparkInst.instanceMatrix.needsUpdate = true;

    // Tumbling collision debris shards
    for (let i = 0; i < this.debrisData.length; i++) {
      const d = this.debrisData[i];
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        _mat4.makeScale(0, 0, 0);
        this.debrisInst.setMatrixAt(i, _mat4);
        continue;
      }
      d.vy -= 26 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.y < 0.08) {
        d.y = 0.08;
        d.vy = Math.abs(d.vy) * 0.35;
        d.vx *= 0.72;
        d.vz *= 0.78;
      }
      d.z += d.vz * dt;
      const ratio = THREE.MathUtils.clamp(d.life / d.maxLife, 0, 1);
      _pos.set(d.x, d.y, d.z);
      _euler.set(d.life * 9.5 + i, d.life * 7.2, d.life * 6.4);
      _quat.setFromEuler(_euler);
      _scale.setScalar(d.scale * Math.min(1, ratio * 2.2));
      _mat4.compose(_pos, _quat, _scale);
      this.debrisInst.setMatrixAt(i, _mat4);
    }
    this.debrisInst.instanceMatrix.needsUpdate = true;

    // Tire smoke / spray puffs
    for (let i = 0; i < this.smokeData.length; i++) {
      const s = this.smokeData[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        _mat4.makeScale(0, 0, 0);
        this.smokeInst.setMatrixAt(i, _mat4);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const ratio = 1 - s.life / s.maxLife;
      const sc = s.scale * (0.6 + ratio * 1.9) * (1 - ratio * 0.4);
      _pos.set(s.x, s.y, s.z);
      _quat.identity();
      _scale.set(sc, sc * 0.65, sc);
      _mat4.compose(_pos, _quat, _scale);
      this.smokeInst.setMatrixAt(i, _mat4);
    }
    this.smokeInst.instanceMatrix.needsUpdate = true;

    // Speed lines
    const showLines =
      this.phase === 'playing' && (this.nitroActive || this.speed > 54) && this.activeQuality !== 'low';
    const intensity = showLines
      ? THREE.MathUtils.clamp((this.speed - 52) / 36 + (this.nitroActive ? 0.55 : 0), 0, 1)
      : 0;
    for (let i = 0; i < this.speedLines.length; i++) {
      const l = this.speedLines[i];
      if (intensity <= 0.02) {
        _mat4.makeScale(0, 0, 0);
      } else {
        l.z += this.speed * l.speed * dt * 1.65;
        if (l.z > 14) l.z = -78 - Math.random() * 18;
        _pos.set(this.playerX + l.x + this.roadCurveX(l.z), l.y, l.z);
        _quat.identity();
        _scale.set(1, 1, l.len * (0.7 + intensity));
        _mat4.compose(_pos, _quat, _scale);
      }
      this.speedLineInst.setMatrixAt(i, _mat4);
    }
    this.speedLineInst.instanceMatrix.needsUpdate = true;

    // Rain streaks (hidden on Ice Mountain where snow falls instead)
    const rainOn = this.weather === 'rain' && this.mapId !== 'alpine';
    const rainLimit = this.activeQuality === 'low' ? 35 : this.rainDrops.length;
    for (let i = 0; i < this.rainDrops.length; i++) {
      if (!rainOn || i >= rainLimit) {
        _mat4.makeScale(0, 0, 0);
      } else {
        const d = this.rainDrops[i];
        d.y -= d.speed * dt;
        d.z += this.speed * dt * 0.55;
        if (d.y < 0 || d.z > 10) {
          d.y = 14 + Math.random() * 6;
          d.z = -Math.random() * 54 + 4;
          d.x = this.playerX + (Math.random() - 0.5) * 32;
        }
        _pos.set(d.x, d.y, d.z);
        _euler.set(0.32, 0, 0.08);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
      }
      this.rainInst.setMatrixAt(i, _mat4);
    }
    this.rainInst.instanceMatrix.needsUpdate = true;

    // Biome atmospheric particles (snow, embers, desert dust, jungle spores)
    const ambKind = MAPS[this.mapId].ambientParticles;
    const ambLimit = this.activeQuality === 'low' ? 28 : this.ambientMotes.length;
    for (let i = 0; i < this.ambientMotes.length; i++) {
      if (ambKind === 'none' || i >= ambLimit) {
        _mat4.makeScale(0, 0, 0);
      } else {
        const m = this.ambientMotes[i];
        m.phase += dt * 1.9;
        if (ambKind === 'snow') {
          m.y -= (m.speed + (this.weather === 'rain' ? 2.5 : 0)) * dt;
          m.x += Math.sin(m.phase) * 1.4 * dt;
          m.z += this.speed * dt * 0.32;
          if (m.y < 0 || m.z > 10) {
            m.y = 12 + Math.random() * 5;
            m.z = -Math.random() * 58 + 4;
            m.x = this.playerX + (Math.random() - 0.5) * 38;
          }
        } else if (ambKind === 'embers') {
          m.y += m.speed * 0.9 * dt;
          m.x += Math.cos(m.phase * 1.4) * 1.6 * dt;
          m.z += this.speed * dt * 0.25;
          if (m.y > 14 || m.z > 10) {
            m.y = 0.2 + Math.random() * 2;
            m.z = -Math.random() * 64 + 2;
            m.x = this.playerX + (Math.random() - 0.5) * 44;
          }
        } else if (ambKind === 'dust') {
          m.x += (m.speed * 1.6) * dt;
          m.y += Math.sin(m.phase) * 0.35 * dt;
          m.z += this.speed * dt * 0.38;
          if (m.x > this.playerX + 26 || m.z > 10) {
            m.x = this.playerX - 24 - Math.random() * 10;
            m.y = 0.4 + Math.random() * 5.5;
            m.z = -Math.random() * 58 + 4;
          }
        } else {
          // Jungle fireflies / drifting spores
          m.x += Math.sin(m.phase) * 0.9 * dt;
          m.y += Math.cos(m.phase * 1.3) * 0.5 * dt;
          m.z += this.speed * dt * 0.22;
          if (m.z > 10) {
            m.y = 0.6 + Math.random() * 6.5;
            m.z = -Math.random() * 60 + 2;
            m.x = this.playerX + (Math.random() - 0.5) * 36;
          }
        }
        _pos.set(m.x, m.y, m.z);
        _euler.set(m.phase * 0.6, m.phase, 0);
        _quat.setFromEuler(_euler);
        const s = ambKind === 'snow' ? m.size * 0.9 : ambKind === 'embers' ? m.size * 0.72 : m.size * 0.65;
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
      }
      this.ambientInst.setMatrixAt(i, _mat4);
    }
    this.ambientInst.instanceMatrix.needsUpdate = true;
  }

  private updateCamera(dt: number, steerInput: number): void {
    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 8, dt);
    const sx = (Math.random() - 0.5) * this.shakeIntensity;
    const sy = (Math.random() - 0.5) * this.shakeIntensity * 0.65;

    const camSuspBob =
      this.phase === 'playing'
        ? Math.sin(this.worldZ * 0.22) * 0.025 + Math.cos(this.worldZ * 0.58) * 0.012
        : 0;
    let targetFov = 58;
    if (this.phase === 'menu') {
      const sweep = Math.sin(this.menuOrbitAngle) * 3.8;
      _camTarget.set(this.playerX + 3.2 + sweep * 0.65, 2.25 + Math.cos(this.menuOrbitAngle * 0.7) * 0.25, 8.8);
      _lookTarget.set(this.playerX + this.roadCurveX(-18) * 0.35, 0.35, -10);
      targetFov = 50;
    } else if (this.cameraMode === 'hood') {
      _camTarget.set(this.playerX + sx * 0.25, 1.38 + sy * 0.2 + camSuspBob * 0.6, -0.35);
      _lookTarget.set(this.playerX + this.roadCurveX(-38) * 0.65, 1.0, -38);
      targetFov = 68 + (this.nitroActive ? 12 : (this.speed - 25) * 0.16);
    } else if (this.cameraMode === 'low') {
      _camTarget.set(
        this.playerX * 0.92 + sx * 0.4,
        2.12 + sy * 0.3 + camSuspBob,
        7.5 + (this.nitroActive ? 0.65 : 0),
      );
      _lookTarget.set(this.playerX + this.roadCurveX(-26) * 0.4, 0.95, -24);
      targetFov = 64 + (this.nitroActive ? 13 : (this.speed - 25) * 0.18);
    } else {
      _camTarget.set(
        this.playerX * 0.88 + steerInput * 0.72 + sx * 0.5,
        3.82 + sy * 0.4 + camSuspBob,
        10.1 + (this.nitroActive ? 1.25 : 0),
      );
      _lookTarget.set(this.playerX * 0.72 + this.roadCurveX(-24) * 0.38, 1.15, -22);
      targetFov = 58 + (this.nitroActive ? 14 : THREE.MathUtils.clamp((this.speed - 25) * 0.2, 0, 11));
    }

    const dampK = this.cameraMode === 'hood' ? 18 : 7.5;
    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _camTarget.x, dampK, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _camTarget.y, dampK, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _camTarget.z, dampK, dt);
    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _lookTarget.x, dampK, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _lookTarget.y, dampK, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _lookTarget.z, dampK, dt);
    this.camFov = THREE.MathUtils.damp(this.camFov, targetFov, 5.5, dt);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.rotation.z = THREE.MathUtils.damp(
      this.camera.rotation.z,
      this.phase === 'playing' ? -steerInput * 0.025 : 0,
      6,
      dt,
    );
    if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private monitorAdaptiveQuality(rawDt: number): void {
    if (this.isSoftwareGl || this.qualitySetting !== 'auto' || this.phase !== 'playing') return;
    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.8) {
      const fps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      if (fps < 34) {
        this.lowFpsTimer += 0.8;
        if (this.lowFpsTimer >= 2.4 && this.activeQuality !== 'low') {
          this.lowFpsTimer = 0;
          this.applyQuality(this.activeQuality === 'high' ? 'medium' : 'low');
          this.pushHud(true);
        }
      } else {
        this.lowFpsTimer = 0;
      }
    }
  }

  private buildStandings(): { standings: RaceStanding[]; localRank: number } {
    if (this.mode !== 'multiplayer' && this.mode !== 'racing') return { standings: [], localRank: 1 };
    const entries: RaceStanding[] = [
      {
        id: this.localPlayerId ?? 'local',
        name: this.localDriverName,
        carName: this.carSpec.name,
        worldZ: this.worldZ,
        gapM: 0,
        finished: this.worldZ >= this.raceDistanceM,
        finishTime: this.finishReason === 'finish' ? this.raceTimeSec : null,
        isLocal: true,
      },
    ];
    for (const r of this.rivals.values()) {
      entries.push({
        id: r.id,
        name: r.name,
        carName: (CAR_SPECS.find((c) => c.id === r.carId) ?? CAR_SPECS[0]).name,
        worldZ: r.targetWorldZ,
        gapM: 0,
        finished: r.finished,
        finishTime: r.finishTime,
        isLocal: false,
      });
    }
    entries.sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime ?? 999) - (b.finishTime ?? 999);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.worldZ - a.worldZ;
    });
    const leaderZ = entries[0]?.worldZ ?? 0;
    for (const e of entries) e.gapM = Math.round(leaderZ - e.worldZ);
    const localRank = Math.max(1, entries.findIndex((e) => e.isLocal) + 1);
    return { standings: entries, localRank };
  }

  private pushHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 55) return;
    this.lastHudPush = now;

    const speedKmh = Math.round(this.speed * 3.6);
    const speedRatio = THREE.MathUtils.clamp((this.speed - 10) / 86, 0, 1);
    const gearFloat = 1 + speedRatio * 5.2;
    const gear = THREE.MathUtils.clamp(Math.floor(gearFloat), 1, 6);
    const rpmRatio = THREE.MathUtils.clamp(
      this.speed < 12 ? 0.14 : (gearFloat - Math.floor(gearFloat)) * 0.62 + 0.34,
      0.1,
      1,
    );

    const { standings, localRank } = this.buildStandings();

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      speedKmh,
      gear,
      rpmRatio,
      score: Math.round(this.score),
      bestScore: this.bestScore,
      distanceKm: this.worldZ / 1000,
      bestDistanceKm: this.bestDistanceKm,
      raceDistanceM: this.raceDistanceM,
      raceTimeSec: this.raceTimeSec,
      countdownValue: this.countdownValue,
      nitro: Math.round(this.nitro),
      nitroActive: this.nitroActive,
      gasActive: this.input.up || (this.autoAccelerate && !this.input.down && this.phase === 'playing'),
      brakeActive: this.input.down,
      drafting: this.drafting,
      combo: this.combo,
      health: this.health,
      maxHealth: this.maxHealth,
      timeLeft: this.timeLeft,
      nearMissCount: this.nearMissCount,
      maxSpeedKmh: Math.round(this.maxSpeedKmh),
      lastEvent: this.lastEvent,
      activeQuality: this.activeQuality,
      finishReason: this.finishReason,
      standings,
      localRank,
      lastCoinsEarned: this.lastCoinsEarned,
    });
  }

  private tick(timestamp: number): void {
    if (this.disposed) return;
    const rawDt = Math.max(0.001, (timestamp - this.lastTimestamp) / 1000);
    this.lastTimestamp = timestamp;
    const dt = Math.min(rawDt, 0.05);

    if (!this.contextLost) {
      this.stepSimulation(dt, timestamp / 1000);
      this.monitorAdaptiveQuality(rawDt);
      this.renderer.render(this.scene, this.camera);
    }
    this.pushHud(false);
    this.scheduleNextFrame();
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.isTimeoutId = true;
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (sync) {
        gl.flush();
        const poll = () => {
          if (this.disposed) {
            gl.deleteSync(sync);
            return;
          }
          const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            gl.deleteSync(sync);
            this.frameId = window.setTimeout(() => this.tick(performance.now()), 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
      } else {
        this.frameId = window.setTimeout(() => this.tick(performance.now()), 90);
      }
    } else {
      this.isTimeoutId = false;
      this.frameId = window.requestAnimationFrame((ts) => this.tick(ts));
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    // Allow normal typing inside lobby name/code inputs!
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    this.audio.unlock();
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') this.input.left = true;
    if (code === 'ArrowRight' || code === 'KeyD') this.input.right = true;
    if (code === 'ArrowUp' || code === 'KeyW') {
      const changed = !this.input.up;
      this.input.up = true;
      if (changed && !e.repeat) this.pushHud(true);
    }
    if (code === 'ArrowDown' || code === 'KeyS') {
      const changed = !this.input.down;
      this.input.down = true;
      if (changed && !e.repeat) this.pushHud(true);
    }
    if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
      this.input.nitro = true;
      if (this.phase === 'playing') e.preventDefault();
    }
    if (code === 'KeyC' && !e.repeat) this.cycleCamera();
    if ((code === 'KeyP' || code === 'Escape') && !e.repeat) {
      if (this.phase === 'playing' || this.phase === 'paused') this.togglePause();
    }
    if (code === 'KeyR' && !e.repeat && this.mode !== 'multiplayer' && (this.phase === 'gameover' || this.phase === 'paused')) {
      this.startGame();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') this.input.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') this.input.right = false;
    if (code === 'ArrowUp' || code === 'KeyW') {
      this.input.up = false;
      this.pushHud(true);
    }
    if (code === 'ArrowDown' || code === 'KeyS') {
      this.input.down = false;
      this.pushHud(true);
    }
    if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') this.input.nitro = false;
  }

  private handleResize(): void {
    if (!this.renderer || !this.camera) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('resize', this.onResizeBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.isTimeoutId) window.clearTimeout(this.frameId);
    else window.cancelAnimationFrame(this.frameId);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('resize', this.onResizeBound);
    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
      this.renderer.dispose();
      if (this.renderer.domElement.parentElement === this.container) {
        this.container.removeChild(this.renderer.domElement);
      }
    }
    this.skyMaterial?.dispose();
    this.oceanMat?.dispose();
    this.pmremEnv?.dispose();
    this.envSourceTex?.dispose();
    this.pmremGenerator?.dispose();
    this.roadTex?.dispose();
    this.roadNormalTex?.dispose();
    this.roadRoughTex?.dispose();
    this.cliffTex?.dispose();
    this.cliffNormalTex?.dispose();
    this.cliffRoughTex?.dispose();
    this.sandTex?.dispose();
    this.sandNormalTex?.dispose();
    this.barkTex?.dispose();
    this.barkNormalTex?.dispose();
    this.pineBranchTex?.dispose();
    this.umbrellaCrownTex?.dispose();
    this.umbrellaFoliageMat?.dispose();
    this.shrubTex?.dispose();
    this.grassTex?.dispose();
    this.lampPoolTex?.dispose();
    this.chevronTex?.dispose();
    this.highwaySignTex?.dispose();
    if (this.vehicleTextures) {
      this.vehicleTextures.tireTreadMap?.dispose();
      this.vehicleTextures.tireTreadNormal?.dispose();
      this.vehicleTextures.paintNormalMap?.dispose();
      this.vehicleTextures.carbonMap?.dispose();
      this.vehicleTextures.brakeRotorMap?.dispose();
      this.vehicleTextures.headlightPatternMap?.dispose();
    }
    this.contactShadowTex?.dispose();
    this.glowSpriteTex?.dispose();
    this.audio.dispose();
  }
}
