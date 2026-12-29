export type GamePhase = 'menu' | 'countdown' | 'playing' | 'paused' | 'gameover';

export type GameMode = 'endless' | 'racing' | 'traffic' | 'timetrial' | 'timeless' | 'multiplayer';

export type SoloGameMode = Exclude<GameMode, 'multiplayer'>;

export interface ModeMeta {
  id: SoloGameMode;
  label: string;
  playLabel: string;
  hint: string;
}

export const SOLO_MODES: ModeMeta[] = [
  { id: 'endless', label: 'Highway', playLabel: 'Play Highway', hint: '3-hull arcade run' },
  { id: 'racing', label: 'Racing', playLabel: 'Start Race', hint: '3.5 km vs 3 AI rivals' },
  { id: 'traffic', label: 'Traffic', playLabel: 'Traffic Rush', hint: 'Dense cars · ×1.5 near miss' },
  { id: 'timetrial', label: 'Time Trial', playLabel: 'Start Time Trial', hint: 'Hit gates for +15s' },
  { id: 'timeless', label: 'Timeless', playLabel: 'Free Cruise', hint: 'No timer · No crash out' },
];

export type QualitySetting = 'auto' | 'low' | 'medium' | 'high';

export type ResolvedQuality = 'low' | 'medium' | 'high';

export type TimeOfDay = 'golden' | 'day' | 'night';

export type WeatherMode = 'clear' | 'mist' | 'rain';

export type TrafficDensity = 'light' | 'normal' | 'heavy';

export type MapId = 'coastal' | 'jungle' | 'alpine' | 'desert' | 'volcano';

export type CameraMode = 'chase' | 'low' | 'hood';

export type VehicleType = 'car' | 'bike';

export type CarId =
  | 'corsa'
  | 'vipera'
  | 'stratos'
  | 'komet'
  | 'monza'
  | 'ronin'
  | 'zenith'
  | 'titan'
  | 'qordgt40'
  | 'apex_rr'
  | 'ducato_v4'
  | 'cruiser_x'
  | 'ninja_ev';

export type RimId = 'silver' | 'obsidian' | 'bronze';

export type UnderglowId = 'off' | 'amber' | 'cyan' | 'red';

export interface CarSpec {
  id: CarId;
  name: string;
  classLabel: string;
  vehicleType: VehicleType;
  price: number;
  soundProfile: 'v10' | 'v8' | 'rally' | 'hyper';
  stats: {
    topSpeed: number; // 1..100 display
    accel: number;
    handling: number;
    nitro: number;
  };
  physics: {
    maxSpeedMs: number;
    accelRate: number;
    handlingRate: number;
    nitroDrain: number;
    nitroBoostMs: number;
  };
}

export const CAR_SPECS: CarSpec[] = [
  {
    id: 'corsa',
    name: 'Corsa GT',
    classLabel: 'GT Supercar',
    vehicleType: 'car',
    price: 0,
    soundProfile: 'v10',
    stats: { topSpeed: 88, accel: 86, handling: 88, nitro: 80 },
    physics: { maxSpeedMs: 72, accelRate: 0.78, handlingRate: 15.2, nitroDrain: 27, nitroBoostMs: 26 },
  },
  {
    id: 'stratos',
    name: 'Stratos RS',
    classLabel: 'Rally Turbo',
    vehicleType: 'car',
    price: 350,
    soundProfile: 'rally',
    stats: { topSpeed: 82, accel: 94, handling: 96, nitro: 84 },
    physics: { maxSpeedMs: 69, accelRate: 0.92, handlingRate: 17.2, nitroDrain: 25, nitroBoostMs: 25 },
  },
  {
    id: 'titan',
    name: 'Titan Baja',
    classLabel: 'Off-Road Beast',
    vehicleType: 'car',
    price: 500,
    soundProfile: 'v8',
    stats: { topSpeed: 86, accel: 88, handling: 84, nitro: 98 },
    physics: { maxSpeedMs: 71, accelRate: 0.84, handlingRate: 14.5, nitroDrain: 19, nitroBoostMs: 32 },
  },
  {
    id: 'vipera',
    name: 'Vipera V8',
    classLabel: 'Muscle Coupe',
    vehicleType: 'car',
    price: 600,
    soundProfile: 'v8',
    stats: { topSpeed: 92, accel: 82, handling: 76, nitro: 92 },
    physics: { maxSpeedMs: 75, accelRate: 0.74, handlingRate: 13.6, nitroDrain: 22, nitroBoostMs: 30 },
  },
  {
    id: 'ronin',
    name: 'Ronin GT-R',
    classLabel: 'JDM Drift',
    vehicleType: 'car',
    price: 850,
    soundProfile: 'rally',
    stats: { topSpeed: 90, accel: 91, handling: 95, nitro: 90 },
    physics: { maxSpeedMs: 74, accelRate: 0.89, handlingRate: 16.8, nitroDrain: 23, nitroBoostMs: 27 },
  },
  {
    id: 'qordgt40',
    name: 'Qord GT 40',
    classLabel: 'Le Mans Legend',
    vehicleType: 'car',
    price: 1100,
    soundProfile: 'v8',
    stats: { topSpeed: 95, accel: 90, handling: 92, nitro: 89 },
    physics: { maxSpeedMs: 77, accelRate: 0.9, handlingRate: 16.0, nitroDrain: 23, nitroBoostMs: 28 },
  },
  {
    id: 'zenith',
    name: 'Zenith EV',
    classLabel: 'Track Electric',
    vehicleType: 'car',
    price: 1400,
    soundProfile: 'hyper',
    stats: { topSpeed: 96, accel: 99, handling: 93, nitro: 94 },
    physics: { maxSpeedMs: 78, accelRate: 1.08, handlingRate: 16.2, nitroDrain: 21, nitroBoostMs: 30 },
  },
  {
    id: 'komet',
    name: 'Komet E-X',
    classLabel: 'Hypercar',
    vehicleType: 'car',
    price: 1800,
    soundProfile: 'hyper',
    stats: { topSpeed: 98, accel: 96, handling: 90, nitro: 88 },
    physics: { maxSpeedMs: 79, accelRate: 0.96, handlingRate: 15.8, nitroDrain: 24, nitroBoostMs: 28 },
  },
  {
    id: 'monza',
    name: 'Monza F1',
    classLabel: 'Formula Racer',
    vehicleType: 'car',
    price: 2400,
    soundProfile: 'hyper',
    stats: { topSpeed: 99, accel: 98, handling: 99, nitro: 86 },
    physics: { maxSpeedMs: 81, accelRate: 1.05, handlingRate: 18.2, nitroDrain: 26, nitroBoostMs: 29 },
  },
  // 4 Detailed Motorcycles
  {
    id: 'apex_rr',
    name: 'Apex RR 1000',
    classLabel: 'Superbike',
    vehicleType: 'bike',
    price: 400,
    soundProfile: 'rally',
    stats: { topSpeed: 93, accel: 97, handling: 98, nitro: 88 },
    physics: { maxSpeedMs: 76, accelRate: 1.04, handlingRate: 18.6, nitroDrain: 22, nitroBoostMs: 29 },
  },
  {
    id: 'ducato_v4',
    name: 'Ducato V4',
    classLabel: 'Streetfighter',
    vehicleType: 'bike',
    price: 650,
    soundProfile: 'v10',
    stats: { topSpeed: 91, accel: 98, handling: 99, nitro: 92 },
    physics: { maxSpeedMs: 74, accelRate: 1.06, handlingRate: 19.2, nitroDrain: 21, nitroBoostMs: 30 },
  },
  {
    id: 'cruiser_x',
    name: 'Ironhawk X',
    classLabel: 'Power Cruiser',
    vehicleType: 'bike',
    price: 900,
    soundProfile: 'v8',
    stats: { topSpeed: 89, accel: 90, handling: 91, nitro: 97 },
    physics: { maxSpeedMs: 73, accelRate: 0.92, handlingRate: 16.4, nitroDrain: 18, nitroBoostMs: 33 },
  },
  {
    id: 'ninja_ev',
    name: 'VoltX Hyper',
    classLabel: 'Electric Bike',
    vehicleType: 'bike',
    price: 1350,
    soundProfile: 'hyper',
    stats: { topSpeed: 99, accel: 100, handling: 99, nitro: 95 },
    physics: { maxSpeedMs: 82, accelRate: 1.15, handlingRate: 19.5, nitroDrain: 20, nitroBoostMs: 32 },
  },
];

export type QuestKind =
  | 'distance_km'
  | 'near_miss'
  | 'top_speed'
  | 'pickups'
  | 'race_finish'
  | 'bike_km'
  | 'traffic_near_miss';

export interface DailyQuestState {
  id: string;
  kind: QuestKind;
  title: string;
  description: string;
  target: number;
  progress: number;
  reward: number;
  claimed: boolean;
}

export interface DailyQuestLog {
  dateKey: string;
  quests: DailyQuestState[];
}

export interface RunSummaryStats {
  distanceKm: number;
  nearMissCount: number;
  maxSpeedKmh: number;
  pickupsCollected: number;
  mode: GameMode;
  vehicleType: VehicleType;
  finishedRace: boolean;
  localRank: number;
  coinsEarned: number;
}

export function getLocalDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const DAILY_QUEST_POOL: Array<Omit<DailyQuestState, 'progress' | 'claimed'>> = [
  {
    id: 'q-dist-4',
    kind: 'distance_km',
    title: 'Highway Sprinter',
    description: 'Drive 4 km total in any mode',
    target: 4,
    reward: 250,
  },
  {
    id: 'q-nm-12',
    kind: 'near_miss',
    title: 'Close Shave',
    description: 'Score 12 near misses',
    target: 12,
    reward: 300,
  },
  {
    id: 'q-speed-260',
    kind: 'top_speed',
    title: 'Speed Demon',
    description: 'Reach 260 km/h in a single run',
    target: 260,
    reward: 220,
  },
  {
    id: 'q-pickup-4',
    kind: 'pickups',
    title: 'Nitro Hunter',
    description: 'Collect 4 nitro cells',
    target: 4,
    reward: 260,
  },
  {
    id: 'q-race-1',
    kind: 'race_finish',
    title: 'Checkered Flag',
    description: 'Finish 1 Racing sprint',
    target: 1,
    reward: 320,
  },
  {
    id: 'q-traffic-nm-8',
    kind: 'traffic_near_miss',
    title: 'Rush Hour Weaver',
    description: 'Get 8 near misses in Traffic mode',
    target: 8,
    reward: 350,
  },
  {
    id: 'q-bike-2',
    kind: 'bike_km',
    title: 'Two-Wheel Thrill',
    description: 'Ride 2 km on any motorcycle',
    target: 2,
    reward: 300,
  },
];

export function generateDailyQuests(dateKey = getLocalDateKey()): DailyQuestLog {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) | 0;
  }
  const offset = Math.abs(hash) % DAILY_QUEST_POOL.length;
  const picked: DailyQuestState[] = [];
  // Always pick 4 varied quests (rotate across the pool)
  for (let i = 0; i < 4; i++) {
    const def = DAILY_QUEST_POOL[(offset + i * 2) % DAILY_QUEST_POOL.length];
    picked.push({
      ...def,
      progress: 0,
      claimed: false,
    });
  }
  return { dateKey, quests: picked };
}

export function applyRunToDailyQuests(log: DailyQuestLog, stats: RunSummaryStats): DailyQuestLog {
  const today = getLocalDateKey();
  const baseLog = log.dateKey === today ? log : generateDailyQuests(today);
  const nextQuests = baseLog.quests.map((q) => {
    if (q.claimed || q.progress >= q.target) return q;
    let nextProg = q.progress;
    switch (q.kind) {
      case 'distance_km':
        nextProg = Math.min(q.target, Number((q.progress + stats.distanceKm).toFixed(2)));
        break;
      case 'near_miss':
        nextProg = Math.min(q.target, q.progress + stats.nearMissCount);
        break;
      case 'top_speed':
        nextProg = Math.min(q.target, Math.max(q.progress, stats.maxSpeedKmh));
        break;
      case 'pickups':
        nextProg = Math.min(q.target, q.progress + stats.pickupsCollected);
        break;
      case 'race_finish':
        if (stats.finishedRace) nextProg = Math.min(q.target, q.progress + 1);
        break;
      case 'traffic_near_miss':
        if (stats.mode === 'traffic') nextProg = Math.min(q.target, q.progress + stats.nearMissCount);
        break;
      case 'bike_km':
        if (stats.vehicleType === 'bike') {
          nextProg = Math.min(q.target, Number((q.progress + stats.distanceKm).toFixed(2)));
        }
        break;
    }
    return nextProg === q.progress ? q : { ...q, progress: nextProg };
  });
  return { dateKey: today, quests: nextQuests };
}

export interface CarPaint {
  id: string;
  label: string;
  hex: number;
  css: string;
  stripeHex: number;
}

export const CAR_PAINTS: CarPaint[] = [
  { id: 'crimson', label: 'Corsa Red', hex: 0xcf1f32, css: '#cf1f32', stripeHex: 0xf1f5f9 },
  { id: 'glacier', label: 'Glacier White', hex: 0xe6edf5, css: '#e6edf5', stripeHex: 0x0f172a },
  { id: 'cobalt', label: 'Cobalt Blue', hex: 0x1a56cc, css: '#1a56cc', stripeHex: 0xe2e8f0 },
  { id: 'amber', label: 'Solar Amber', hex: 0xe0820c, css: '#e0820c', stripeHex: 0x1c1917 },
  { id: 'emerald', label: 'British Green', hex: 0x0c6347, css: '#0c6347', stripeHex: 0xf5c563 },
  { id: 'graphite', label: 'Stealth Slate', hex: 0x2b3445, css: '#2b3445', stripeHex: 0xf59e0b },
];

export interface RimOption {
  id: RimId;
  label: string;
  hex: number;
  css: string;
}

export const RIM_OPTIONS: RimOption[] = [
  { id: 'silver', label: 'Alloy', hex: 0xd0d6e0, css: '#d0d6e0' },
  { id: 'obsidian', label: 'Dark', hex: 0x1d232d, css: '#2d3748' },
  { id: 'bronze', label: 'Bronze', hex: 0xb6864c, css: '#b6864c' },
];

export interface UnderglowOption {
  id: UnderglowId;
  label: string;
  hex: number;
  css: string;
}

export const UNDERGLOW_OPTIONS: UnderglowOption[] = [
  { id: 'off', label: 'Off', hex: 0x000000, css: 'transparent' },
  { id: 'amber', label: 'Amber', hex: 0xf59e0b, css: '#f59e0b' },
  { id: 'cyan', label: 'Cyan', hex: 0x06b6d4, css: '#06b6d4' },
  { id: 'red', label: 'Red', hex: 0xef4444, css: '#ef4444' },
];

export interface ThemePalette {
  id: TimeOfDay;
  label: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunColor: string;
  sunHex: number;
  sunIntensity: number;
  fogHex: number;
  fogNear: number;
  fogFar: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  oceanColor: number;
  oceanEmissive: number;
  cliffColor: number;
  sandColor: number;
  roadTint: number;
  lampGlow: number;
  studGlow: number;
  sunElevation: number;
  sunAzimuth: number;
  exposure: number;
  starOpacity: number;
  isNight: boolean;
}

export const TIME_THEMES: Record<TimeOfDay, ThemePalette> = {
  golden: {
    id: 'golden',
    label: 'Golden Hour',
    skyTop: '#1d3261',
    skyMid: '#be6457',
    skyHorizon: '#f4ae64',
    sunColor: '#ffd48a',
    sunHex: 0xffc675,
    sunIntensity: 2.9,
    fogHex: 0xe6a165,
    fogNear: 78,
    fogFar: 260,
    hemiSky: 0x8bb6e8,
    hemiGround: 0x7c4e36,
    hemiIntensity: 1.02,
    rimColor: 0xffaa5c,
    rimIntensity: 1.35,
    oceanColor: 0x165a78,
    oceanEmissive: 0x24140a,
    cliffColor: 0x996749,
    sandColor: 0xcba06e,
    roadTint: 0xebe4dd,
    lampGlow: 0xffc478,
    studGlow: 0xffb347,
    sunElevation: 0.15,
    sunAzimuth: -0.45,
    exposure: 1.08,
    starOpacity: 0,
    isNight: false,
  },
  day: {
    id: 'day',
    label: 'Coastal Day',
    skyTop: '#1962b0',
    skyMid: '#64ace6',
    skyHorizon: '#cce6fa',
    sunColor: '#fff7e0',
    sunHex: 0xfff5db,
    sunIntensity: 3.0,
    fogHex: 0xc0ddf2,
    fogNear: 92,
    fogFar: 275,
    hemiSky: 0xa2d4ff,
    hemiGround: 0x6f6853,
    hemiIntensity: 1.15,
    rimColor: 0x90d0ff,
    rimIntensity: 0.95,
    oceanColor: 0x0b7ba8,
    oceanEmissive: 0x021724,
    cliffColor: 0xa48867,
    sandColor: 0xdcc69c,
    roadTint: 0xffffff,
    lampGlow: 0x64748b,
    studGlow: 0xf1f5f9,
    sunElevation: 0.56,
    sunAzimuth: -0.35,
    exposure: 1.05,
    starOpacity: 0,
    isNight: false,
  },
  night: {
    id: 'night',
    label: 'Midnight',
    skyTop: '#040812',
    skyMid: '#0b172e',
    skyHorizon: '#1b2e52',
    sunColor: '#cfe0ff',
    sunHex: 0xb6d0ff,
    sunIntensity: 1.15,
    fogHex: 0x0f1b32,
    fogNear: 58,
    fogFar: 230,
    hemiSky: 0x3b5b96,
    hemiGround: 0x14161e,
    hemiIntensity: 0.78,
    rimColor: 0x60a5fa,
    rimIntensity: 1.45,
    oceanColor: 0x081a33,
    oceanEmissive: 0x02060f,
    cliffColor: 0x2b3342,
    sandColor: 0x202736,
    roadTint: 0x9aa4b8,
    lampGlow: 0xffd280,
    studGlow: 0xfbbf24,
    sunElevation: 0.34,
    sunAzimuth: -0.5,
    exposure: 1.2,
    starOpacity: 0.92,
    isNight: true,
  },
};

export interface MapConfig {
  id: MapId;
  label: string;
  tagline: string;
  gantryLabel: string;
  accentHex: string;
  previewGradient: string;
  // Base environment palette (automatically harmonized with timeOfDay & weather)
  sandColor: number;
  sandNight: number;
  cliffColor: number;
  cliffNight: number;
  mountainFront: number;
  mountainBack: number;
  mountainFrontNight: number;
  mountainBackNight: number;
  waterDeep: number;
  waterShallow: string;
  waterFoam: number;
  foamOpacity: number;
  foliageBase: number;
  foliageAlt: number;
  trunkColor: number;
  bushColor: number;
  grassColor: number;
  rockColor: number;
  villaBody: number;
  villaRoof: number;
  roadTintMult: number;
  fogTintHex: number;
  fogTintStrength: number;
  gullsVisible: boolean;
  villaScale: number;
  treeDensity: number; // 0..1 fraction of instanced trees shown
  treeScale: number;
  ambientParticles: 'none' | 'spores' | 'snow' | 'dust' | 'embers';
  ambientColor: number;
  studOverride?: number;
  waterGlow?: number; // extra emissive brightness for lava/glacier sheen
}

export const MAPS: Record<MapId, MapConfig> = {
  coastal: {
    id: 'coastal',
    label: 'Coastline',
    tagline: 'Ocean cliffs & pines',
    gantryLabel: 'COASTAL HWY 1',
    accentHex: '#f59e0b',
    previewGradient: 'linear-gradient(135deg, #0b7ba8 0%, #f4ae64 55%, #996749 100%)',
    sandColor: 0xcba06e,
    sandNight: 0x202736,
    cliffColor: 0x996749,
    cliffNight: 0x525d6e,
    mountainFront: 0xffffff,
    mountainBack: 0xcfb4b8,
    mountainFrontNight: 0x3b4764,
    mountainBackNight: 0x26314a,
    waterDeep: 0x165a78,
    waterShallow: '#1b899e',
    waterFoam: 0xe6f6fa,
    foamOpacity: 0.72,
    foliageBase: 0x345e3c,
    foliageAlt: 0x456e3f,
    trunkColor: 0x6b5340,
    bushColor: 0x586d42,
    grassColor: 0xc2a86b,
    rockColor: 0xd0b8a0,
    villaBody: 0xf1e8dc,
    villaRoof: 0xb85a3a,
    roadTintMult: 0xffffff,
    fogTintHex: 0xe6a165,
    fogTintStrength: 0.0,
    gullsVisible: true,
    villaScale: 1.0,
    treeDensity: 1.0,
    treeScale: 1.0,
    ambientParticles: 'none',
    ambientColor: 0xffffff,
  },
  jungle: {
    id: 'jungle',
    label: 'Jungle',
    tagline: 'Emerald canopy & mist',
    gantryLabel: 'JUNGLE PASS',
    accentHex: '#10b981',
    previewGradient: 'linear-gradient(135deg, #064e3b 0%, #10b981 52%, #1e3a2f 100%)',
    sandColor: 0x455a34,
    sandNight: 0x16241b,
    cliffColor: 0x384d3a,
    cliffNight: 0x1f2e25,
    mountainFront: 0x3f7a56,
    mountainBack: 0x2c5947,
    mountainFrontNight: 0x173326,
    mountainBackNight: 0x0f221c,
    waterDeep: 0x0e4f46,
    waterShallow: '#167c6a',
    waterFoam: 0xbef2dd,
    foamOpacity: 0.52,
    foliageBase: 0x22683a,
    foliageAlt: 0x38853e,
    trunkColor: 0x4a3829,
    bushColor: 0x2d6e35,
    grassColor: 0x4a8742,
    rockColor: 0x5c6e58,
    villaBody: 0x6f5539,
    villaRoof: 0x2e4a2b,
    roadTintMult: 0xd9e3dc,
    fogTintHex: 0x4d8a74,
    fogTintStrength: 0.42,
    gullsVisible: true,
    villaScale: 0.9,
    treeDensity: 1.0,
    treeScale: 1.38,
    ambientParticles: 'spores',
    ambientColor: 0xbef264,
  },
  alpine: {
    id: 'alpine',
    label: 'Ice Mountain',
    tagline: 'Snow peaks & glacier',
    gantryLabel: 'ALPINE GLACIER',
    accentHex: '#38bdf8',
    previewGradient: 'linear-gradient(135deg, #e0f2fe 0%, #38bdf8 50%, #334155 100%)',
    sandColor: 0xe6eff8,
    sandNight: 0x4d5d73,
    cliffColor: 0x99adc2,
    cliffNight: 0x425166,
    mountainFront: 0xeaf4ff,
    mountainBack: 0xb8d4ed,
    mountainFrontNight: 0x5b708f,
    mountainBackNight: 0x344663,
    waterDeep: 0x21557a,
    waterShallow: '#7fd1f0',
    waterFoam: 0xf4fbff,
    foamOpacity: 0.88,
    foliageBase: 0x7b98ad,
    foliageAlt: 0xb8d0e0,
    trunkColor: 0x4f4640,
    bushColor: 0x9cb4c7,
    grassColor: 0xdbeafe,
    rockColor: 0xb8c7d9,
    villaBody: 0x8b6c52,
    villaRoof: 0xdbeafe,
    roadTintMult: 0xdde8f5,
    fogTintHex: 0xbfe2fa,
    fogTintStrength: 0.48,
    gullsVisible: false,
    villaScale: 0.95,
    treeDensity: 0.95,
    treeScale: 1.12,
    ambientParticles: 'snow',
    ambientColor: 0xf1f5f9,
    studOverride: 0x7dd3fc,
  },
  desert: {
    id: 'desert',
    label: 'Desert',
    tagline: 'Red mesas & gold dunes',
    gantryLabel: 'RED CANYON HWY',
    accentHex: '#f97316',
    previewGradient: 'linear-gradient(135deg, #fbbf24 0%, #ea580c 55%, #7c2d12 100%)',
    sandColor: 0xdca560,
    sandNight: 0x5c3e26,
    cliffColor: 0xb86239,
    cliffNight: 0x593424,
    mountainFront: 0xd47b4a,
    mountainBack: 0xe3a871,
    mountainFrontNight: 0x5e3826,
    mountainBackNight: 0x3d241c,
    waterDeep: 0xc98a47,
    waterShallow: '#e6b877',
    waterFoam: 0xf2cfa0,
    foamOpacity: 0.25,
    foliageBase: 0x7c7d47,
    foliageAlt: 0x8f8a4b,
    trunkColor: 0x6e543b,
    bushColor: 0x8c7b4a,
    grassColor: 0xd4b26a,
    rockColor: 0xc97b4c,
    villaBody: 0xd9a87a,
    villaRoof: 0xa66238,
    roadTintMult: 0xf5e8d8,
    fogTintHex: 0xe8ab74,
    fogTintStrength: 0.46,
    gullsVisible: false,
    villaScale: 0.92,
    treeDensity: 0.28,
    treeScale: 0.82,
    ambientParticles: 'dust',
    ambientColor: 0xfde68a,
    studOverride: 0xfbbf24,
  },
  volcano: {
    id: 'volcano',
    label: 'Volcano',
    tagline: 'Basalt ridge & magma',
    gantryLabel: 'CALDERA RIDGE',
    accentHex: '#ef4444',
    previewGradient: 'linear-gradient(135deg, #18181b 0%, #991b1b 52%, #f97316 100%)',
    sandColor: 0x332b2a,
    sandNight: 0x1a1414,
    cliffColor: 0x2b2629,
    cliffNight: 0x181519,
    mountainFront: 0x3d2f2f,
    mountainBack: 0x5e3428,
    mountainFrontNight: 0x241a1c,
    mountainBackNight: 0x361814,
    waterDeep: 0x6e1307,
    waterShallow: '#ff5f1a',
    waterFoam: 0xffb347,
    foamOpacity: 0.85,
    foliageBase: 0x3d332f,
    foliageAlt: 0x4f362b,
    trunkColor: 0x241e1c,
    bushColor: 0x4a3529,
    grassColor: 0x5e3f2d,
    rockColor: 0x383236,
    villaBody: 0x272a30,
    villaRoof: 0x7f1d1d,
    roadTintMult: 0xbdb7b5,
    fogTintHex: 0x59261b,
    fogTintStrength: 0.56,
    gullsVisible: false,
    villaScale: 0.85,
    treeDensity: 0.42,
    treeScale: 0.88,
    ambientParticles: 'embers',
    ambientColor: 0xff6b2b,
    studOverride: 0xf97316,
    waterGlow: 1.0,
  },
};

export const MAP_LIST: MapConfig[] = [
  MAPS.coastal,
  MAPS.jungle,
  MAPS.alpine,
  MAPS.desert,
  MAPS.volcano,
];

export interface RivalPlayerState {
  id: string;
  name: string;
  carId: string;
  paintId: string;
  rimId: string;
  underglowId: string;
  ready: boolean;
  worldZ: number;
  x: number;
  speed: number;
  steer: number;
  nitroActive: boolean;
  score: number;
  finished: boolean;
  finishTime: number | null;
}

export interface RoomState {
  code: string;
  hostId: string;
  phase: 'waiting' | 'countdown' | 'racing' | 'finished';
  mapId: string;
  timeOfDay: string;
  weather: string;
  trafficDensity: string;
  raceDistanceM: number;
  raceSeed: number;
  countdownValue: number;
  players: RivalPlayerState[];
}

export interface PublicRoomSummary {
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  mapId: string;
  timeOfDay: string;
  weather: string;
  raceDistanceM: number;
}

export interface RaceStanding {
  id: string;
  name: string;
  carName: string;
  worldZ: number;
  gapM: number;
  finished: boolean;
  finishTime: number | null;
  isLocal: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  score: number;
  bestScore: number;
  distanceKm: number;
  bestDistanceKm: number;
  raceDistanceM: number;
  raceTimeSec: number;
  countdownValue: number;
  nitro: number;
  nitroActive: boolean;
  gasActive: boolean;
  brakeActive: boolean;
  drafting: boolean;
  combo: number;
  health: number;
  maxHealth: number;
  timeLeft: number;
  nearMissCount: number;
  maxSpeedKmh: number;
  lastEvent: { id: number; label: string; points: string; tone: 'amber' | 'cyan' | 'red' } | null;
  activeQuality: ResolvedQuality;
  finishReason: 'crash' | 'time' | 'finish' | null;
  standings: RaceStanding[];
  localRank: number;
  lastCoinsEarned: number;
}

export interface PersistedPrefs {
  driverName: string;
  bestScore: number;
  bestDistanceKm: number;
  coins: number;
  unlockedVehicles: CarId[];
  dailyQuests: DailyQuestLog;
  carId: CarId;
  paintId: string;
  rimId: RimId;
  underglowId: UnderglowId;
  mapId: MapId;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  trafficDensity: TrafficDensity;
  cameraMode: CameraMode;
  quality: QualitySetting;
  mode: GameMode;
  autoAccelerate: boolean;
  showPedals: boolean;
  muted: boolean;
}

export const PREFS_KEY = 'apex_run_prefs_v2';

export const DEFAULT_PREFS: PersistedPrefs = {
  driverName: 'Driver',
  bestScore: 0,
  bestDistanceKm: 0,
  coins: 500,
  unlockedVehicles: ['corsa'],
  dailyQuests: generateDailyQuests(),
  carId: 'corsa',
  paintId: 'crimson',
  rimId: 'silver',
  underglowId: 'off',
  mapId: 'coastal',
  timeOfDay: 'golden',
  weather: 'clear',
  trafficDensity: 'normal',
  cameraMode: 'chase',
  quality: 'auto',
  mode: 'endless',
  autoAccelerate: false,
  showPedals: true,
  muted: false,
};

export function loadPrefs(): PersistedPrefs {
  const today = getLocalDateKey();
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS, dailyQuests: generateDailyQuests(today) };
    const parsed = JSON.parse(raw) as Partial<PersistedPrefs>;
    const validCarId = CAR_SPECS.some((c) => c.id === parsed.carId)
      ? (parsed.carId as CarId)
      : DEFAULT_PREFS.carId;
    const rawUnlocked: CarId[] = Array.isArray(parsed.unlockedVehicles)
      ? parsed.unlockedVehicles.filter((id): id is CarId => CAR_SPECS.some((c) => c.id === id))
      : ['corsa'];
    // Always keep Corsa GT and the user's previously active car unlocked on migration
    const unlockedSet = new Set<CarId>(['corsa', ...rawUnlocked, validCarId]);
    const validQuests =
      parsed.dailyQuests &&
      parsed.dailyQuests.dateKey === today &&
      Array.isArray(parsed.dailyQuests.quests) &&
      parsed.dailyQuests.quests.length > 0
        ? parsed.dailyQuests
        : generateDailyQuests(today);

    return {
      driverName:
        typeof parsed.driverName === 'string' && parsed.driverName.trim()
          ? parsed.driverName.trim().slice(0, 16)
          : DEFAULT_PREFS.driverName,
      bestScore: typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) ? parsed.bestScore : 0,
      bestDistanceKm:
        typeof parsed.bestDistanceKm === 'number' && Number.isFinite(parsed.bestDistanceKm)
          ? parsed.bestDistanceKm
          : 0,
      coins:
        typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) && parsed.coins >= 0
          ? Math.floor(parsed.coins)
          : DEFAULT_PREFS.coins,
      unlockedVehicles: Array.from(unlockedSet),
      dailyQuests: validQuests,
      carId: validCarId,
      paintId: CAR_PAINTS.some((p) => p.id === parsed.paintId) ? (parsed.paintId as string) : DEFAULT_PREFS.paintId,
      rimId: RIM_OPTIONS.some((r) => r.id === parsed.rimId) ? (parsed.rimId as RimId) : DEFAULT_PREFS.rimId,
      underglowId: UNDERGLOW_OPTIONS.some((u) => u.id === parsed.underglowId)
        ? (parsed.underglowId as UnderglowId)
        : DEFAULT_PREFS.underglowId,
      mapId: parsed.mapId && parsed.mapId in MAPS ? (parsed.mapId as MapId) : DEFAULT_PREFS.mapId,
      timeOfDay:
        parsed.timeOfDay && parsed.timeOfDay in TIME_THEMES ? parsed.timeOfDay : DEFAULT_PREFS.timeOfDay,
      weather:
        parsed.weather === 'clear' || parsed.weather === 'mist' || parsed.weather === 'rain'
          ? parsed.weather
          : DEFAULT_PREFS.weather,
      trafficDensity:
        parsed.trafficDensity === 'light' ||
        parsed.trafficDensity === 'normal' ||
        parsed.trafficDensity === 'heavy'
          ? parsed.trafficDensity
          : DEFAULT_PREFS.trafficDensity,
      cameraMode:
        parsed.cameraMode === 'chase' || parsed.cameraMode === 'low' || parsed.cameraMode === 'hood'
          ? parsed.cameraMode
          : DEFAULT_PREFS.cameraMode,
      quality:
        parsed.quality === 'auto' ||
        parsed.quality === 'low' ||
        parsed.quality === 'medium' ||
        parsed.quality === 'high'
          ? parsed.quality
          : DEFAULT_PREFS.quality,
      mode:
        parsed.mode === 'endless' ||
        parsed.mode === 'racing' ||
        parsed.mode === 'traffic' ||
        parsed.mode === 'timetrial' ||
        parsed.mode === 'timeless'
          ? parsed.mode
          : DEFAULT_PREFS.mode,
      autoAccelerate: typeof parsed.autoAccelerate === 'boolean' ? parsed.autoAccelerate : DEFAULT_PREFS.autoAccelerate,
      showPedals: typeof parsed.showPedals === 'boolean' ? parsed.showPedals : DEFAULT_PREFS.showPedals,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_PREFS, dailyQuests: generateDailyQuests(today) };
  }
}

export function savePrefs(prefs: PersistedPrefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

// Road geometry constants (meters)
export const ROAD_WIDTH = 14.4;
export const LANE_COUNT = 4;
export const LANE_WIDTH = ROAD_WIDTH / LANE_COUNT;
export const LANE_CENTERS = [-5.4, -1.8, 1.8, 5.4];
export const MAX_PLAYER_LATERAL = ROAD_WIDTH * 0.5 - 1.15;
export const VISIBLE_DISTANCE = 235;
