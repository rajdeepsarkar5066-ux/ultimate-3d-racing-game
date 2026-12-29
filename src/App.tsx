import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  Copy,
  Gift,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ApexRacingEngine } from './game/engine';
import { MultiplayerClient } from './game/multiplayer';
import {
  CAR_PAINTS,
  CAR_SPECS,
  MAPS,
  MAP_LIST,
  RIM_OPTIONS,
  SOLO_MODES,
  UNDERGLOW_OPTIONS,
  applyRunToDailyQuests,
  generateDailyQuests,
  getLocalDateKey,
  loadPrefs,
  savePrefs,
  type CameraMode,
  type CarId,
  type GameMode,
  type HudSnapshot,
  type MapId,
  type PersistedPrefs,
  type PublicRoomSummary,
  type QualitySetting,
  type RimId,
  type RoomState,
  type TimeOfDay,
  type TrafficDensity,
  type UnderglowId,
  type VehicleType,
  type WeatherMode,
} from './game/types';

type LobbyTab = 'garage' | 'quests' | 'track' | 'race' | 'multiplayer';

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  mode: 'endless',
  speedKmh: 130,
  gear: 3,
  rpmRatio: 0.5,
  score: 0,
  bestScore: 0,
  distanceKm: 0,
  bestDistanceKm: 0,
  raceDistanceM: 3500,
  raceTimeSec: 0,
  countdownValue: 0,
  nitro: 65,
  nitroActive: false,
  gasActive: false,
  brakeActive: false,
  drafting: false,
  combo: 1,
  health: 3,
  maxHealth: 3,
  timeLeft: 60,
  nearMissCount: 0,
  maxSpeedKmh: 0,
  lastEvent: null,
  activeQuality: 'high',
  finishReason: null,
  standings: [],
  localRank: 1,
  lastCoinsEarned: 0,
};

const QUALITY_OPTIONS: Array<{ id: QualitySetting; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
];

const TIME_OPTIONS: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'golden', label: 'Golden' },
  { id: 'day', label: 'Day' },
  { id: 'night', label: 'Night' },
];

const WEATHER_OPTIONS: Array<{ id: WeatherMode; label: string }> = [
  { id: 'clear', label: 'Clear' },
  { id: 'mist', label: 'Mist' },
  { id: 'rain', label: 'Rain' },
];

const TRAFFIC_OPTIONS: Array<{ id: TrafficDensity; label: string }> = [
  { id: 'light', label: 'Light' },
  { id: 'normal', label: 'Normal' },
  { id: 'heavy', label: 'Heavy' },
];

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'low', label: 'Low' },
  { id: 'hood', label: 'Hood' },
];

function ordinal(rank: number): string {
  if (rank === 1) return '1st';
  if (rank === 2) return '2nd';
  if (rank === 3) return '3rd';
  return `${rank}th`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApexRacingEngine | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);

  const [prefs, setPrefs] = useState<PersistedPrefs>(() => loadPrefs());
  const prefsRef = useRef<PersistedPrefs>(prefs);
  prefsRef.current = prefs;

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    mode: prefs.mode,
    bestScore: prefs.bestScore,
    bestDistanceKm: prefs.bestDistanceKm,
  }));

  const [webglError, setWebglError] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<LobbyTab>('garage');
  const [garageFilter, setGarageFilter] = useState<'all' | VehicleType>('all');
  const [previewVehicleId, setPreviewVehicleId] = useState<CarId | null>(null);
  const [shopNotice, setShopNotice] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [minimalHud, setMinimalHud] = useState(false);
  const [fsNotice, setFsNotice] = useState<string | null>(null);

  // Multiplayer state
  const [mpConnected, setMpConnected] = useState(false);
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [mpError, setMpError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [raceDistanceChoice, setRaceDistanceChoice] = useState<number>(3500);

  const roomRef = useRef<RoomState | null>(null);
  roomRef.current = room;
  const playerIdRef = useRef<string | null>(null);
  playerIdRef.current = localPlayerId;

  const updatePrefs = useCallback((patch: Partial<PersistedPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePrefs(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
    setIsTouchDevice(Boolean(coarse));

    const container = mountRef.current;
    if (!container) return;

    const mp = new MultiplayerClient({
      onConnectionChange: (connected, pid) => {
        setMpConnected(connected);
        setLocalPlayerId(pid);
      },
      onRoomList: (list) => setPublicRooms(list),
      onRoomError: (message) => setMpError(message),
      onRoomState: (nextRoom) => {
        setRoom(nextRoom);
        setMpError(null);
        const engine = engineRef.current;
        if (!engine) return;
        if (!nextRoom) {
          engine.clearRivals();
          return;
        }
        // Sync room map/weather/time locally so everyone races in identical conditions
        if (nextRoom.mapId && nextRoom.mapId in MAPS) {
          engine.applyMap(nextRoom.mapId as MapId);
        }
        if (nextRoom.timeOfDay === 'golden' || nextRoom.timeOfDay === 'day' || nextRoom.timeOfDay === 'night') {
          engine.applyTheme(nextRoom.timeOfDay);
        }
        if (nextRoom.weather === 'clear' || nextRoom.weather === 'mist' || nextRoom.weather === 'rain') {
          engine.applyWeather(nextRoom.weather);
        }
        if (
          nextRoom.trafficDensity === 'light' ||
          nextRoom.trafficDensity === 'normal' ||
          nextRoom.trafficDensity === 'heavy'
        ) {
          engine.setTrafficDensity(nextRoom.trafficDensity);
        }
        engine.syncRoomPlayers(nextRoom.players, playerIdRef.current, nextRoom.raceDistanceM);
        if (nextRoom.phase === 'waiting') {
          engine.returnToMenu();
        }
      },
      onCountdown: (value, seed) => {
        engineRef.current?.startMultiplayerCountdown(value, seed);
      },
      onRaceStart: (seed) => {
        engineRef.current?.startMultiplayerRace(seed);
      },
      onRivalState: (delta) => {
        engineRef.current?.updateRivalDelta(delta);
      },
      onPlayerFinished: () => {
        // Standings refresh via room state / deltas
      },
    });
    mpRef.current = mp;
    mp.connect();

    const engine = new ApexRacingEngine(
      container,
      {
        driverName: prefsRef.current.driverName,
        carId: prefsRef.current.carId,
        paintId: prefsRef.current.paintId,
        rimId: prefsRef.current.rimId,
        underglowId: prefsRef.current.underglowId,
        mapId: prefsRef.current.mapId,
        timeOfDay: prefsRef.current.timeOfDay,
        weather: prefsRef.current.weather,
        trafficDensity: prefsRef.current.trafficDensity,
        cameraMode: prefsRef.current.cameraMode,
        quality: prefsRef.current.quality,
        mode: prefsRef.current.mode,
        autoAccelerate: prefsRef.current.autoAccelerate,
        bestScore: prefsRef.current.bestScore,
        bestDistanceKm: prefsRef.current.bestDistanceKm,
        muted: prefsRef.current.muted,
      },
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onWebGLUnavailable: () => setWebglError(true),
        onBestUpdate: (bestScore, bestDistanceKm) => {
          updatePrefs({ bestScore, bestDistanceKm });
        },
        onRunComplete: (stats) => {
          setPrefs((prev) => {
            const nextQuests = applyRunToDailyQuests(prev.dailyQuests, stats);
            const next = {
              ...prev,
              coins: prev.coins + stats.coinsEarned,
              dailyQuests: nextQuests,
            };
            savePrefs(next);
            return next;
          });
        },
        onMultiplayerState: (state) => {
          mpRef.current?.sendRaceState(state);
        },
      },
    );
    engineRef.current = engine;

    const syncFullscreenState = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFullscreenState);
    document.addEventListener('webkitfullscreenchange', syncFullscreenState);

    const handleDockKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyH' && !e.repeat) {
        setDockOpen((open) => !open);
      }
      if (e.code === 'KeyF' && !e.repeat) {
        void toggleFullscreenRef.current();
      }
    };
    window.addEventListener('keydown', handleDockKey);

    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreenState);
      document.removeEventListener('webkitfullscreenchange', syncFullscreenState);
      window.removeEventListener('keydown', handleDockKey);
      mp.disconnect();
      mpRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, [updatePrefs]);

  const currentCarSpec = CAR_SPECS.find((c) => c.id === prefs.carId) ?? CAR_SPECS[0];
  const previewSpec = previewVehicleId ? CAR_SPECS.find((c) => c.id === previewVehicleId) ?? null : null;
  const isHost = Boolean(room && localPlayerId && room.hostId === localPlayerId);

  const todayKey = getLocalDateKey();
  const activeDailyLog =
    prefs.dailyQuests.dateKey === todayKey ? prefs.dailyQuests : generateDailyQuests(todayKey);
  const claimableQuestCount = activeDailyLog.quests.filter(
    (q) => !q.claimed && q.progress >= q.target,
  ).length;

  const isVehicleUnlocked = (id: CarId) =>
    id === 'corsa' || prefs.unlockedVehicles.includes(id);

  const syncCarToAll = (patch: Partial<Pick<PersistedPrefs, 'carId' | 'paintId' | 'rimId' | 'underglowId'>>) => {
    const nextCarId = patch.carId ?? prefs.carId;
    const next = {
      carId: previewVehicleId && !patch.carId ? previewVehicleId : nextCarId,
      paintId: patch.paintId ?? prefs.paintId,
      rimId: patch.rimId ?? prefs.rimId,
      underglowId: patch.underglowId ?? prefs.underglowId,
    };
    if (patch.carId) {
      setPreviewVehicleId(null);
      updatePrefs(patch);
    } else {
      updatePrefs({
        ...(patch.paintId !== undefined ? { paintId: patch.paintId } : {}),
        ...(patch.rimId !== undefined ? { rimId: patch.rimId } : {}),
        ...(patch.underglowId !== undefined ? { underglowId: patch.underglowId } : {}),
      });
    }
    engineRef.current?.playUiClick();
    engineRef.current?.setCarConfig(next);
    if (room && (!previewVehicleId || patch.carId)) {
      mpRef.current?.updatePlayer(next);
    }
  };

  const handleSelectVehicle = (carId: CarId) => {
    if (isVehicleUnlocked(carId)) {
      syncCarToAll({ carId });
      return;
    }
    // Live 3D preview for locked cars & bikes before buying!
    setPreviewVehicleId(carId);
    engineRef.current?.playUiClick();
    engineRef.current?.setCarConfig({
      carId,
      paintId: prefs.paintId,
      rimId: prefs.rimId,
      underglowId: prefs.underglowId,
    });
  };

  const handleBuyVehicle = (carId: CarId) => {
    const spec = CAR_SPECS.find((c) => c.id === carId);
    if (!spec || isVehicleUnlocked(carId)) return;
    if (prefs.coins < spec.price) {
      setShopNotice(`Need ${(spec.price - prefs.coins).toLocaleString()} more coins — complete Daily Quests!`);
      window.setTimeout(() => setShopNotice(null), 2600);
      setActiveTab('quests');
      setDockOpen(true);
      return;
    }
    const nextUnlocked = Array.from(new Set<CarId>([...prefs.unlockedVehicles, carId]));
    updatePrefs({
      coins: prefs.coins - spec.price,
      unlockedVehicles: nextUnlocked,
      carId,
    });
    setPreviewVehicleId(null);
    engineRef.current?.playRewardChime();
    engineRef.current?.setCarConfig({
      carId,
      paintId: prefs.paintId,
      rimId: prefs.rimId,
      underglowId: prefs.underglowId,
    });
    if (room) {
      mpRef.current?.updatePlayer({
        carId,
        paintId: prefs.paintId,
        rimId: prefs.rimId,
        underglowId: prefs.underglowId,
      });
    }
    setShopNotice(`Unlocked ${spec.name}!`);
    window.setTimeout(() => setShopNotice(null), 2400);
  };

  const handleClaimQuest = (questId: string) => {
    const targetQ = activeDailyLog.quests.find((q) => q.id === questId);
    if (!targetQ || targetQ.claimed || targetQ.progress < targetQ.target) return;
    const nextQuests = activeDailyLog.quests.map((q) =>
      q.id === questId ? { ...q, claimed: true } : q,
    );
    updatePrefs({
      coins: prefs.coins + targetQ.reward,
      dailyQuests: { dateKey: todayKey, quests: nextQuests },
    });
    engineRef.current?.playRewardChime();
    setShopNotice(`+${targetQ.reward} coins claimed!`);
    window.setTimeout(() => setShopNotice(null), 2000);
  };

  const handleClaimAllQuests = () => {
    let total = 0;
    const nextQuests = activeDailyLog.quests.map((q) => {
      if (!q.claimed && q.progress >= q.target) {
        total += q.reward;
        return { ...q, claimed: true };
      }
      return q;
    });
    if (total <= 0) return;
    updatePrefs({
      coins: prefs.coins + total,
      dailyQuests: { dateKey: todayKey, quests: nextQuests },
    });
    engineRef.current?.playRewardChime();
    setShopNotice(`+${total} coins claimed!`);
    window.setTimeout(() => setShopNotice(null), 2200);
  };

  const handleSelectMap = (mapId: MapId) => {
    updatePrefs({ mapId });
    engineRef.current?.playUiClick();
    engineRef.current?.applyMap(mapId);
    if (room && isHost) mpRef.current?.updateRoomSettings({ mapId });
  };

  const handleSelectTime = (timeOfDay: TimeOfDay) => {
    updatePrefs({ timeOfDay });
    engineRef.current?.playUiClick();
    engineRef.current?.applyTheme(timeOfDay);
    if (room && isHost) mpRef.current?.updateRoomSettings({ timeOfDay });
  };

  const handleSelectWeather = (weather: WeatherMode) => {
    updatePrefs({ weather });
    engineRef.current?.playUiClick();
    engineRef.current?.applyWeather(weather);
    if (room && isHost) mpRef.current?.updateRoomSettings({ weather });
  };

  const handleSelectTraffic = (trafficDensity: TrafficDensity) => {
    updatePrefs({ trafficDensity });
    engineRef.current?.playUiClick();
    engineRef.current?.setTrafficDensity(trafficDensity);
    if (room && isHost) mpRef.current?.updateRoomSettings({ trafficDensity });
  };

  const handleSelectCamera = (cameraMode: CameraMode) => {
    updatePrefs({ cameraMode });
    engineRef.current?.playUiClick();
    engineRef.current?.setCameraMode(cameraMode);
  };

  const handleSelectQuality = (quality: QualitySetting) => {
    updatePrefs({ quality });
    engineRef.current?.playUiClick();
    engineRef.current?.setQuality(quality);
  };

  const handleSelectMode = (mode: GameMode) => {
    updatePrefs({ mode });
    engineRef.current?.playUiClick();
    engineRef.current?.setMode(mode);
  };

  const handleDriverNameChange = (value: string) => {
    const trimmed = value.slice(0, 16);
    updatePrefs({ driverName: trimmed });
    engineRef.current?.setDriverName(trimmed || 'Driver');
    if (room) mpRef.current?.updatePlayer({ name: trimmed || 'Driver' });
  };

  const handleToggleMute = () => {
    const nextMuted = !prefs.muted;
    updatePrefs({ muted: nextMuted });
    engineRef.current?.setMuted(nextMuted);
  };

  const handleToggleFullscreen = useCallback(async () => {
    engineRef.current?.playUiClick();
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    const active = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
    try {
      if (active) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } else {
        if (rootEl.requestFullscreen) await rootEl.requestFullscreen();
        else if (rootEl.webkitRequestFullscreen) await rootEl.webkitRequestFullscreen();
        else throw new Error('Fullscreen unsupported');
      }
    } catch {
      // Graceful fallback when running inside a restricted iframe or mobile browser
      setDockOpen(false);
      setMinimalHud(true);
      setFsNotice('Expanded view enabled (browser blocked native full screen).');
      window.setTimeout(() => setFsNotice(null), 2600);
    }
  }, []);

  const toggleFullscreenRef = useRef(handleToggleFullscreen);
  toggleFullscreenRef.current = handleToggleFullscreen;

  const handlePlaySolo = () => {
    // Never launch into a race with an unowned previewed vehicle
    if (previewVehicleId) {
      setPreviewVehicleId(null);
      engineRef.current?.setCarConfig({
        carId: prefs.carId,
        paintId: prefs.paintId,
        rimId: prefs.rimId,
        underglowId: prefs.underglowId,
      });
    }
    const soloMode: GameMode =
      prefs.mode === 'multiplayer' ? 'endless' : prefs.mode;
    engineRef.current?.setMode(soloMode);
    engineRef.current?.startGame();
  };

  const activeSoloMode =
    SOLO_MODES.find((m) => m.id === prefs.mode) ?? SOLO_MODES[0];

  const handleCreateRoom = () => {
    setMpError(null);
    engineRef.current?.playUiClick();
    mpRef.current?.createRoom({
      name: prefs.driverName || 'Driver',
      carId: prefs.carId,
      paintId: prefs.paintId,
      rimId: prefs.rimId,
      underglowId: prefs.underglowId,
      mapId: prefs.mapId,
      timeOfDay: prefs.timeOfDay,
      weather: prefs.weather,
      trafficDensity: prefs.trafficDensity,
      raceDistanceM: raceDistanceChoice,
    });
  };

  const handleJoinRoom = (code: string) => {
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setMpError('Enter a room code first.');
      return;
    }
    setMpError(null);
    engineRef.current?.playUiClick();
    mpRef.current?.joinRoom({
      code: cleaned,
      name: prefs.driverName || 'Driver',
      carId: prefs.carId,
      paintId: prefs.paintId,
      rimId: prefs.rimId,
      underglowId: prefs.underglowId,
    });
  };

  const handleCopyCode = () => {
    if (!room) return;
    void navigator.clipboard?.writeText(room.code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleStartMultiplayerRace = () => {
    engineRef.current?.playUiClick();
    mpRef.current?.startRace();
  };

  const handleLeaveRoom = () => {
    engineRef.current?.playUiClick();
    mpRef.current?.leaveRoom();
  };

  const handleReturnFromResults = () => {
    if (hud.mode === 'multiplayer' && room) {
      if (isHost) mpRef.current?.resetRoom();
      else engineRef.current?.returnToMenu();
    } else {
      engineRef.current?.returnToMenu();
    }
  };

  const handleSetAutoAccelerate = (enabled: boolean) => {
    engineRef.current?.playUiClick();
    updatePrefs({ autoAccelerate: enabled });
    engineRef.current?.setAutoAccelerate(enabled);
  };

  const handleToggleShowPedals = () => {
    engineRef.current?.playUiClick();
    updatePrefs({ showPedals: !prefs.showPedals });
  };

  const touchBind = (control: 'left' | 'right' | 'up' | 'down' | 'nitro') => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
      engineRef.current?.setTouchInput(control, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      engineRef.current?.setTouchInput(control, false);
    },
    onPointerCancel: () => engineRef.current?.setTouchInput(control, false),
  });

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#090d16] p-6 text-center text-slate-100">
        <div className="max-w-sm border border-white/15 bg-[#101726] p-6">
          <h1 className="font-display text-2xl font-bold tracking-tight">WebGL Unavailable</h1>
          <p className="mt-2 text-sm text-slate-300">
            Apex Run requires WebGL graphics enabled in your browser to render the 3D highway.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#090d16]">
      {/* Isolated full-viewport 3D WebGL canvas */}
      <div ref={mountRef} className="absolute inset-0 z-0" />

      {/* High-speed peripheral radial motion blur & sunset/nitro tunnel vignette (no backdrop-filter) */}
      {hud.phase === 'playing' && (() => {
        const speedNorm = Math.max(0, Math.min(1, (hud.speedKmh - 135) / 145));
        const active = speedNorm > 0.01 || hud.nitroActive;
        if (!active) return null;
        const streakOpacity = Math.min(
          0.44,
          speedNorm * 0.26 + (hud.nitroActive ? 0.16 : 0)
        );
        const vignetteOpacity = Math.min(
          0.52,
          speedNorm * 0.34 + (hud.nitroActive ? 0.12 : 0)
        );
        const streakColor = hud.nitroActive
          ? 'rgba(56, 189, 248, 0.34)'
          : prefs.timeOfDay === 'golden'
            ? 'rgba(255, 196, 128, 0.26)'
            : prefs.timeOfDay === 'night'
              ? 'rgba(186, 230, 253, 0.22)'
              : 'rgba(255, 255, 255, 0.24)';
        const glowColor = hud.nitroActive
          ? 'rgba(14, 165, 233, 0.20)'
          : prefs.timeOfDay === 'golden'
            ? 'rgba(249, 115, 22, 0.14)'
            : 'rgba(15, 23, 42, 0.42)';
        return (
          <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
            <div
              className="absolute inset-[-10%]"
              style={{
                opacity: streakOpacity,
                backgroundImage: `repeating-conic-gradient(from 0deg at 50% 56%, ${streakColor} 0deg 0.45deg, transparent 0.45deg 6.5deg, ${streakColor} 6.5deg 6.8deg, transparent 6.8deg 14deg)`,
                WebkitMaskImage:
                  'radial-gradient(ellipse 68% 58% at 50% 56%, transparent 48%, rgba(0,0,0,0.45) 74%, #000 100%)',
                maskImage:
                  'radial-gradient(ellipse 68% 58% at 50% 56%, transparent 48%, rgba(0,0,0,0.45) 74%, #000 100%)',
                transition: 'opacity 140ms ease-out',
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                opacity: vignetteOpacity,
                background: `radial-gradient(ellipse 72% 62% at 50% 54%, transparent 52%, ${glowColor} 88%, rgba(7, 10, 18, 0.68) 100%)`,
                transition: 'opacity 180ms ease-out',
              }}
            />
          </div>
        );
      })()}

      {/* Top readability scrim */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-10 h-32"
        style={{ background: 'linear-gradient(to bottom, rgba(7,10,18,0.6), rgba(7,10,18,0))' }}
      />

      {/* MENU / GARAGE & MULTIPLAYER LOBBY */}
      {hud.phase === 'menu' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
          {/* Header Row */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-5xl">
                Apex Run
              </h1>
              <div className="mt-1 flex items-center gap-2 text-xs font-medium text-slate-200/90 tabular-nums sm:text-sm">
                <span>{currentCarSpec.name}</span>
                <span aria-hidden="true">·</span>
                <span>{MAPS[prefs.mapId]?.label ?? 'Coastline'}</span>
                {prefs.bestScore > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Best {prefs.bestScore.toLocaleString()}</span>
                  </>
                )}
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('quests');
                  setDockOpen(true);
                  engineRef.current?.playUiClick();
                }}
                title="Coins & Daily Quests"
                className="relative flex h-10 items-center gap-1.5 rounded-lg border border-amber-400/40 bg-[#0a0f1c]/82 px-3 text-xs font-bold tabular-nums text-amber-300 hover:bg-[#162036]"
              >
                <Coins className="h-4 w-4 text-amber-400" />
                <span>{prefs.coins.toLocaleString()}</span>
                {claimableQuestCount > 0 && (
                  <span className="ml-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-400 px-1 text-[10px] font-bold text-slate-950">
                    {claimableQuestCount}
                  </span>
                )}
              </button>
              {room ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('multiplayer');
                    setDockOpen(true);
                  }}
                  className="flex h-10 items-center gap-2 rounded-lg border border-cyan-400/50 bg-[#0a0f1c]/82 px-3 text-xs font-semibold text-cyan-300"
                >
                  <Users className="h-4 w-4" />
                  <span>Room {room.code}</span>
                  <span>({room.players.length}/6)</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
                title={isFullscreen ? 'Exit full screen (F)' : 'Full screen (F)'}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0a0f1c]/75 text-white hover:bg-[#162036]"
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={prefs.muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0a0f1c]/75 text-white hover:bg-[#162036]"
              >
                {prefs.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {shopNotice && (
            <div className="pointer-events-none self-center rounded-md border border-emerald-400/40 bg-[#0a0f1c]/90 px-3.5 py-1.5 text-xs font-semibold text-emerald-200">
              {shopNotice}
            </div>
          )}

          {fsNotice && (
            <div className="pointer-events-none self-end rounded-md border border-amber-400/40 bg-[#0a0f1c]/90 px-3 py-1.5 text-xs font-medium text-amber-200">
              {fsNotice}
            </div>
          )}

          {/* Bottom Area: Primary Play Action + Tabbed Collapsible Dock */}
          <div className="flex flex-col items-center gap-2.5 pb-1">
            {!room ? (
              <div className="flex flex-col items-center gap-2">
                <div
                  role="tablist"
                  aria-label="Game mode"
                  className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-lg border border-white/15 bg-[#0a0f1c]/85 p-1"
                >
                  {SOLO_MODES.map((m) => {
                    const selected = activeSoloMode.id === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        title={m.hint}
                        onClick={() => handleSelectMode(m.id)}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          selected
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-200 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
                {previewSpec && !isVehicleUnlocked(previewSpec.id) ? (
                  <div className="pointer-events-auto flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleBuyVehicle(previewSpec.id)}
                      className={`flex h-11 items-center gap-2 rounded-lg px-7 font-display text-sm font-bold tracking-wide transition-transform hover:scale-[1.02] active:scale-[0.98] ${
                        prefs.coins >= previewSpec.price
                          ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                          : 'border border-amber-400/50 bg-[#0a0f1c]/90 text-amber-300 hover:bg-[#162036]'
                      }`}
                    >
                      <Coins className="h-4 w-4" />
                      <span>
                        {prefs.coins >= previewSpec.price
                          ? `Buy ${previewSpec.name} · ${previewSpec.price.toLocaleString()}`
                          : `Need ${(previewSpec.price - prefs.coins).toLocaleString()} More Coins`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewVehicleId(null);
                        engineRef.current?.setCarConfig({
                          carId: prefs.carId,
                          paintId: prefs.paintId,
                          rimId: prefs.rimId,
                          underglowId: prefs.underglowId,
                        });
                      }}
                      className="h-11 rounded-lg border border-white/15 bg-[#0a0f1c]/85 px-4 text-xs font-semibold text-slate-200 hover:bg-white/10"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handlePlaySolo}
                    className="pointer-events-auto flex h-11 items-center gap-2.5 rounded-lg bg-amber-500 px-9 font-display text-base font-bold tracking-wide text-slate-950 transition-transform hover:scale-[1.03] hover:bg-amber-400 active:scale-[0.98]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>{activeSoloMode.playLabel}</span>
                  </button>
                )}
              </div>
            ) : isHost ? (
              <button
                type="button"
                onClick={handleStartMultiplayerRace}
                className="pointer-events-auto flex h-11 items-center gap-2.5 rounded-lg bg-cyan-400 px-9 font-display text-base font-bold tracking-wide text-slate-950 transition-transform hover:scale-[1.03] hover:bg-cyan-300 active:scale-[0.98]"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Start Race ({room.players.length} Ready)</span>
              </button>
            ) : (
              <div className="rounded-lg border border-cyan-400/40 bg-[#0a0f1c]/85 px-6 py-2 text-xs font-semibold text-cyan-200">
                Waiting for host to start the race...
              </div>
            )}

            {/* Collapsible Tabbed Dock */}
            <div className="pointer-events-auto flex w-full max-w-[820px] flex-col items-center">
              <button
                type="button"
                onClick={() => setDockOpen((o) => !o)}
                className="flex items-center gap-1.5 rounded-t-md border border-b-0 border-white/15 bg-[#0a0f1c]/82 px-3.5 py-1 text-xs font-medium text-slate-200 hover:text-white"
              >
                {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                <span>{dockOpen ? 'Hide Lobby' : 'Garage, Track & Multiplayer'}</span>
              </button>

              {dockOpen && (
                <div className="w-full rounded-lg border border-white/15 bg-[#0a0f1c]/88 p-3 text-xs text-slate-100">
                  {/* Dock Navigation Tabs */}
                  <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { id: 'garage', label: 'Garage' },
                          { id: 'quests', label: claimableQuestCount > 0 ? `Quests (${claimableQuestCount})` : 'Quests' },
                          { id: 'track', label: 'Maps & Weather' },
                          { id: 'race', label: 'Settings' },
                          { id: 'multiplayer', label: room ? `Room ${room.code}` : 'Multiplayer' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setActiveTab(tab.id);
                            engineRef.current?.playUiClick();
                            if (tab.id === 'multiplayer') mpRef.current?.requestRoomList();
                          }}
                          className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                            activeTab === tab.id
                              ? 'bg-amber-500 text-slate-950'
                              : tab.id === 'quests' && claimableQuestCount > 0
                                ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                                : 'text-slate-300 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                    <span className="hidden text-[11px] text-slate-400 sm:inline">
                      Quality: {hud.activeQuality.toUpperCase()}
                    </span>
                  </div>

                  {/* TAB: GARAGE (CARS + BIKES SHOP) */}
                  {activeTab === 'garage' && (
                    <div className="flex flex-col gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1 rounded bg-white/10 p-0.5">
                          {(
                            [
                              { id: 'all', label: `All (${CAR_SPECS.length})` },
                              { id: 'car', label: `Cars (${CAR_SPECS.filter((c) => c.vehicleType === 'car').length})` },
                              { id: 'bike', label: `Bikes (${CAR_SPECS.filter((c) => c.vehicleType === 'bike').length})` },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => {
                                setGarageFilter(f.id);
                                engineRef.current?.playUiClick();
                              }}
                              className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                                garageFilter === f.id
                                  ? 'bg-white text-slate-950'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold tabular-nums text-amber-300">
                          <Coins className="h-3.5 w-3.5 text-amber-400" />
                          <span>{prefs.coins.toLocaleString()} coins</span>
                        </div>
                      </div>

                      <div className="grid max-h-[168px] grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:max-h-[192px] sm:grid-cols-3 sm:gap-2">
                        {CAR_SPECS.filter(
                          (c) => garageFilter === 'all' || c.vehicleType === garageFilter,
                        ).map((car) => {
                          const unlocked = isVehicleUnlocked(car.id);
                          const equipped = prefs.carId === car.id && !previewVehicleId;
                          const previewing = previewVehicleId === car.id;
                          return (
                            <button
                              key={car.id}
                              type="button"
                              onClick={() => handleSelectVehicle(car.id as CarId)}
                              className={`rounded-md border px-2.5 py-1.5 text-left transition-colors ${
                                equipped
                                  ? 'border-amber-400 bg-amber-500/15 text-white'
                                  : previewing
                                    ? 'border-emerald-400 bg-emerald-500/15 text-white'
                                    : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/25 hover:text-white'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate font-display text-xs font-bold leading-tight">
                                  {car.name}
                                </span>
                                {unlocked ? (
                                  <span className="shrink-0 text-[10px] font-semibold tabular-nums text-amber-300">
                                    {car.stats.topSpeed}
                                  </span>
                                ) : (
                                  <span className="flex shrink-0 items-center gap-0.5 text-[10px] font-bold tabular-nums text-emerald-300">
                                    <Lock className="h-2.5 w-2.5" />
                                    {car.price}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-slate-400">
                                <span className="truncate">{car.classLabel}</span>
                                <span className="uppercase text-[9px] tracking-wider text-slate-400/90">
                                  {car.vehicleType === 'bike' ? 'BIKE' : 'CAR'}
                                </span>
                              </div>
                              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/15">
                                <div
                                  className={`h-full rounded-full ${
                                    equipped
                                      ? 'bg-amber-400'
                                      : previewing
                                        ? 'bg-emerald-400'
                                        : 'bg-slate-400/80'
                                  }`}
                                  style={{ width: `${car.stats.topSpeed}%` }}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-white/10 pt-2.5">
                        {/* Paint Swatches */}
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400">Paint</span>
                          <div className="flex items-center gap-1.5">
                            {CAR_PAINTS.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => syncCarToAll({ paintId: p.id })}
                                title={p.label}
                                aria-label={p.label}
                                className={`h-5 w-5 rounded-full border-2 transition-transform ${
                                  prefs.paintId === p.id
                                    ? 'scale-110 border-amber-400'
                                    : 'border-white/30 hover:scale-105'
                                }`}
                                style={{ backgroundColor: p.css }}
                              />
                            ))}
                          </div>
                        </div>

                        {/* Rim Finish */}
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400">Rims</span>
                          <div className="flex items-center gap-0.5 rounded bg-white/10 p-0.5">
                            {RIM_OPTIONS.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => syncCarToAll({ rimId: r.id as RimId })}
                                className={`rounded px-2 py-0.5 font-medium ${
                                  prefs.rimId === r.id ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
                                }`}
                              >
                                {r.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Underglow */}
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400">Glow</span>
                          <div className="flex items-center gap-0.5 rounded bg-white/10 p-0.5">
                            {UNDERGLOW_OPTIONS.map((u) => (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => syncCarToAll({ underglowId: u.id as UnderglowId })}
                                className={`rounded px-2 py-0.5 font-medium ${
                                  prefs.underglowId === u.id
                                    ? 'bg-white text-slate-950'
                                    : 'text-slate-300 hover:text-white'
                                }`}
                              >
                                {u.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB: DAILY QUESTS */}
                  {activeTab === 'quests' && (
                    <div className="flex flex-col gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Gift className="h-4 w-4 text-emerald-400" />
                          <span className="font-display text-xs font-bold tracking-wide text-white">
                            Daily Quests
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Resets daily · Earn coins for cars &amp; bikes
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="flex items-center gap-1 text-xs font-bold tabular-nums text-amber-300">
                            <Coins className="h-3.5 w-3.5 text-amber-400" />
                            {prefs.coins.toLocaleString()}
                          </span>
                          {claimableQuestCount > 1 && (
                            <button
                              type="button"
                              onClick={handleClaimAllQuests}
                              className="rounded bg-emerald-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-300"
                            >
                              Claim All
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {activeDailyLog.quests.map((q) => {
                          const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
                          const ready = !q.claimed && q.progress >= q.target;
                          const progText =
                            q.kind === 'distance_km' || q.kind === 'bike_km'
                              ? `${q.progress.toFixed(1)} / ${q.target} km`
                              : `${Math.floor(q.progress)} / ${q.target}`;
                          return (
                            <div
                              key={q.id}
                              className={`flex flex-col justify-between gap-2 rounded-md border p-2.5 ${
                                q.claimed
                                  ? 'border-white/10 bg-white/5 opacity-60'
                                  : ready
                                    ? 'border-emerald-400/60 bg-emerald-500/12'
                                    : 'border-white/12 bg-white/5'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="font-display text-xs font-bold text-white">{q.title}</div>
                                  <div className="text-[11px] text-slate-300">{q.description}</div>
                                </div>
                                <span className="flex shrink-0 items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-amber-300">
                                  <Coins className="h-3 w-3" />+{q.reward}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="flex-1">
                                  <div className="mb-1 flex justify-between text-[10px] tabular-nums text-slate-300">
                                    <span>{progText}</span>
                                    <span>{pct}%</span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                                    <div
                                      className={`h-full rounded-full ${
                                        q.claimed ? 'bg-slate-400' : ready ? 'bg-emerald-400' : 'bg-amber-400'
                                      }`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                                {q.claimed ? (
                                  <span className="flex items-center gap-1 rounded border border-white/15 px-2 py-1 text-[10px] font-semibold text-slate-300">
                                    <Check className="h-3 w-3" /> Done
                                  </span>
                                ) : ready ? (
                                  <button
                                    type="button"
                                    onClick={() => handleClaimQuest(q.id)}
                                    className="rounded bg-emerald-400 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-300"
                                  >
                                    Claim
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* TAB: MAP, TRACK & WEATHER */}
                  {activeTab === 'track' && (
                    <div className="flex flex-col gap-3">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                        {MAP_LIST.map((m) => {
                          const selected = prefs.mapId === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => handleSelectMap(m.id)}
                              className={`group overflow-hidden rounded-lg border text-left transition-colors ${
                                selected
                                  ? 'border-white bg-white/14'
                                  : 'border-white/12 bg-white/5 hover:border-white/35 hover:bg-white/10'
                              }`}
                            >
                              <div
                                className="h-7 w-full transition-transform duration-200 group-hover:scale-[1.03]"
                                style={{ background: m.previewGradient }}
                              />
                              <div className="px-2 py-1.5">
                                <div className="font-display text-[11px] font-bold leading-tight text-white">
                                  {m.label}
                                </div>
                                <div className="truncate text-[10px] text-slate-300/80">{m.tagline}</div>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-white/10 pt-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400">Time</span>
                          <div className="flex items-center gap-0.5 rounded bg-white/10 p-0.5">
                            {TIME_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => handleSelectTime(opt.id)}
                                className={`rounded px-2.5 py-1 font-medium ${
                                  prefs.timeOfDay === opt.id
                                    ? 'bg-white text-slate-950'
                                    : 'text-slate-300 hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-400">Weather</span>
                        <div className="flex items-center gap-0.5 rounded bg-white/10 p-0.5">
                          {WEATHER_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleSelectWeather(opt.id)}
                              className={`rounded px-2.5 py-1 font-medium ${
                                prefs.weather === opt.id
                                  ? 'bg-cyan-400 text-slate-950'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-400">Traffic</span>
                        <div className="flex items-center gap-0.5 rounded bg-white/10 p-0.5">
                          {TRAFFIC_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleSelectTraffic(opt.id)}
                              className={`rounded px-2.5 py-1 font-medium ${
                                prefs.trafficDensity === opt.id
                                  ? 'bg-white text-slate-950'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-400">Camera</span>
                        <div className="flex items-center gap-0.5 rounded bg-white/10 p-0.5">
                          {CAMERA_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleSelectCamera(opt.id)}
                              className={`rounded px-2.5 py-1 font-medium ${
                                prefs.cameraMode === opt.id
                                  ? 'bg-white text-slate-950'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      </div>
                    </div>
                  )}

                  {/* TAB: SETTINGS */}
                  {activeTab === 'race' && (
                    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 py-1">
                      <div className="flex items-center gap-2">
                        <label htmlFor="driver-name" className="text-slate-400">
                          Name
                        </label>
                        <input
                          id="driver-name"
                          type="text"
                          value={prefs.driverName}
                          onChange={(e) => handleDriverNameChange(e.target.value)}
                          placeholder="Driver"
                          maxLength={16}
                          className="h-8 w-36 rounded border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white outline-none focus:border-amber-400"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-slate-400">Solo Mode</span>
                        <div className="flex flex-wrap items-center gap-0.5 rounded bg-white/10 p-0.5">
                          {SOLO_MODES.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              title={m.hint}
                              onClick={() => handleSelectMode(m.id)}
                              className={`rounded px-2.5 py-1 font-medium ${
                                activeSoloMode.id === m.id
                                  ? 'bg-amber-500 text-slate-950'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-400">Graphics</span>
                        <div className="flex items-center gap-0.5 rounded bg-white/10 p-0.5">
                          {QUALITY_OPTIONS.map((q) => (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => handleSelectQuality(q.id)}
                              className={`rounded px-2.5 py-1 font-medium ${
                                prefs.quality === q.id
                                  ? 'bg-white text-slate-950'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {q.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-400">Throttle</span>
                        <div className="flex items-center gap-0.5 rounded bg-white/10 p-0.5">
                          <button
                            type="button"
                            onClick={() => handleSetAutoAccelerate(false)}
                            className={`rounded px-2.5 py-1 font-medium ${
                              !prefs.autoAccelerate
                                ? 'bg-emerald-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Manual
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetAutoAccelerate(true)}
                            className={`rounded px-2.5 py-1 font-medium ${
                              prefs.autoAccelerate
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Auto Gas
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={handleToggleShowPedals}
                          className={`rounded border px-2.5 py-1 font-medium ${
                            prefs.showPedals
                              ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                              : 'border-white/15 bg-white/5 text-slate-300 hover:text-white'
                          }`}
                        >
                          Pedals {prefs.showPedals ? 'On' : 'Off'}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-400">Screen</span>
                        <button
                          type="button"
                          onClick={() => void handleToggleFullscreen()}
                          className="flex items-center gap-1.5 rounded border border-white/15 bg-white/10 px-2.5 py-1 font-medium text-white hover:bg-white/20"
                        >
                          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                          <span>{isFullscreen ? 'Exit Full Screen' : 'Full Screen'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            engineRef.current?.playUiClick();
                            setMinimalHud((v) => !v);
                          }}
                          className={`rounded border px-2.5 py-1 font-medium ${
                            minimalHud
                              ? 'border-amber-400 bg-amber-500 text-slate-950'
                              : 'border-white/15 bg-white/5 text-slate-300 hover:text-white'
                          }`}
                        >
                          Minimal HUD
                        </button>
                      </div>
                    </div>
                  )}

                  {/* TAB: MULTIPLAYER */}
                  {activeTab === 'multiplayer' && (
                    <div className="flex flex-col gap-2.5">
                      {!room ? (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-400">Distance</span>
                              <div className="flex items-center gap-0.5 rounded bg-white/10 p-0.5">
                                {[2000, 3500, 5000].map((d) => (
                                  <button
                                    key={d}
                                    type="button"
                                    onClick={() => setRaceDistanceChoice(d)}
                                    className={`rounded px-2 py-0.5 font-medium tabular-nums ${
                                      raceDistanceChoice === d
                                        ? 'bg-white text-slate-950'
                                        : 'text-slate-300 hover:text-white'
                                    }`}
                                  >
                                    {(d / 1000).toFixed(1)} km
                                  </button>
                                ))}
                              </div>
                              <button
                                type="button"
                                disabled={!mpConnected}
                                onClick={handleCreateRoom}
                                className="rounded-md bg-cyan-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-45"
                              >
                                Create Room
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={joinCode}
                                onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                                placeholder="CODE"
                                className="h-8 w-20 rounded border border-white/15 bg-white/10 px-2 text-center font-display text-xs font-bold tracking-widest text-white uppercase outline-none focus:border-cyan-400"
                              />
                              <button
                                type="button"
                                disabled={!mpConnected}
                                onClick={() => handleJoinRoom(joinCode)}
                                className="rounded-md border border-white/20 bg-white/10 px-3 py-1.5 font-semibold text-white hover:bg-white/20 disabled:opacity-45"
                              >
                                Join
                              </button>
                              <button
                                type="button"
                                onClick={() => mpRef.current?.requestRoomList()}
                                aria-label="Refresh rooms"
                                className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {mpError && <div className="text-[11px] font-medium text-red-400">{mpError}</div>}
                          {!mpConnected && (
                            <div className="text-[11px] text-amber-300">Connecting to multiplayer server...</div>
                          )}

                          {/* Public Active Rooms */}
                          <div className="border-t border-white/10 pt-2">
                            {publicRooms.length === 0 ? (
                              <div className="text-[11px] text-slate-400">
                                No open rooms right now. Create one and share the 4-letter code with a friend.
                              </div>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                {publicRooms.map((r) => (
                                  <button
                                    key={r.code}
                                    type="button"
                                    onClick={() => handleJoinRoom(r.code)}
                                    className="flex items-center gap-2 rounded border border-white/15 bg-white/5 px-2.5 py-1.5 text-left hover:border-cyan-400/60 hover:bg-white/10"
                                  >
                                    <span className="font-display font-bold text-cyan-300">{r.code}</span>
                                    <span className="text-slate-200">{r.hostName}</span>
                                    <span className="text-slate-400 tabular-nums">
                                      {(MAPS[r.mapId as MapId]?.label ?? 'Coastline')} · {r.playerCount}/{r.maxPlayers} ·{' '}
                                      {(r.raceDistanceM / 1000).toFixed(1)}km
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </>
                      ) : (
                        /* Active Room Roster */
                        <div className="flex flex-col gap-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-400">Room Code</span>
                              <span className="font-display text-sm font-bold tracking-widest text-cyan-300">
                                {room.code}
                              </span>
                              <button
                                type="button"
                                onClick={handleCopyCode}
                                className="flex items-center gap-1 rounded border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-white/20"
                              >
                                {copiedCode ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                                <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>

                            <div className="flex items-center gap-2 text-[11px] text-slate-300">
                              <span className="font-medium text-white">
                                {MAPS[room.mapId as MapId]?.label ?? 'Coastline'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{(room.raceDistanceM / 1000).toFixed(1)} km</span>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{room.weather}</span>
                              <button
                                type="button"
                                onClick={handleLeaveRoom}
                                className="ml-1 rounded border border-white/15 px-2 py-0.5 text-slate-300 hover:border-red-400/60 hover:text-red-300"
                              >
                                Leave
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                            {room.players.map((p) => {
                              const paintCss =
                                (CAR_PAINTS.find((c) => c.id === p.paintId) ?? CAR_PAINTS[0]).css;
                              const carName =
                                (CAR_SPECS.find((c) => c.id === p.carId) ?? CAR_SPECS[0]).name;
                              return (
                                <div
                                  key={p.id}
                                  className="flex items-center justify-between rounded border border-white/10 bg-white/5 px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <div className="truncate font-semibold text-white">
                                      {p.name}
                                      {p.id === room.hostId ? ' (Host)' : ''}
                                    </div>
                                    <div className="text-[10px] text-slate-400">{carName}</div>
                                  </div>
                                  <span
                                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/40"
                                    style={{ backgroundColor: paintCss }}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MULTIPLAYER COUNTDOWN OVERLAY */}
      {hud.phase === 'countdown' && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <div className="text-center">
            <div className="font-display text-8xl font-bold text-amber-400 tabular-nums sm:text-9xl">
              {hud.countdownValue > 0 ? hud.countdownValue : 'GO!'}
            </div>
            <div className="mt-2 font-display text-sm font-semibold tracking-wide text-white">
              Get Ready — {(hud.raceDistanceM / 1000).toFixed(1)} km{' '}
              {MAPS[prefs.mapId]?.label ?? 'Coastal'} Sprint
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE PLAYING HUD */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
          {/* Top HUD Row */}
          <div className="flex items-start justify-between gap-4">
            <div>
              {hud.mode === 'multiplayer' || hud.mode === 'racing' ? (
                <>
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-4xl font-bold leading-none text-amber-400">
                      {ordinal(hud.localRank)}
                    </span>
                    <span className="font-display text-sm font-semibold text-slate-200 tabular-nums">
                      / {hud.standings.length}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs font-medium text-slate-200 tabular-nums">
                    <span>
                      {hud.distanceKm.toFixed(2)} / {(hud.raceDistanceM / 1000).toFixed(1)} km
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{hud.raceTimeSec.toFixed(1)}s</span>
                  </div>
                  {hud.standings.length > 1 && (
                    <div className="mt-2 flex flex-col gap-0.5 text-[11px] text-slate-200/90 tabular-nums">
                      {hud.standings.slice(0, 3).map((s, idx) => (
                        <div key={s.id} className="flex items-center gap-2">
                          <span className="w-4 font-display font-bold text-amber-300">{idx + 1}.</span>
                          <span className={s.isLocal ? 'font-bold text-white' : 'text-slate-300'}>{s.name}</span>
                          <span className="text-slate-400">{s.gapM === 0 ? 'Lead' : `-${s.gapM}m`}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="font-display text-3xl font-bold leading-none text-white tabular-nums sm:text-4xl">
                    {hud.score.toLocaleString()}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs font-medium text-slate-200 tabular-nums sm:text-sm">
                    <span>{hud.distanceKm.toFixed(2)} km</span>
                    {hud.combo > 1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-display font-bold text-amber-400">×{hud.combo}</span>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Center Ephemeral Toast or Drafting Cue */}
            <div className="flex flex-1 flex-col items-center pt-1">
              {hud.lastEvent && (
                <div key={hud.lastEvent.id} className="animate-toast-pop text-center font-display">
                  <div
                    className={`text-base font-bold tracking-wide sm:text-lg ${
                      hud.lastEvent.tone === 'cyan'
                        ? 'text-cyan-300'
                        : hud.lastEvent.tone === 'red'
                          ? 'text-red-400'
                          : 'text-amber-300'
                    }`}
                  >
                    {hud.lastEvent.label}
                  </div>
                  <div className="text-xs font-semibold text-white tabular-nums">{hud.lastEvent.points}</div>
                </div>
              )}
              {hud.drafting && (
                <div className="mt-1 font-display text-xs font-bold tracking-widest text-cyan-300">
                  DRAFTING +N2O
                </div>
              )}
            </div>

            {/* Hull / Timer + Controls */}
            <div className="flex items-center gap-3">
              {hud.mode === 'timetrial' ? (
                <div className="text-right">
                  <div
                    className={`font-display text-2xl font-bold leading-none tabular-nums sm:text-3xl ${
                      hud.timeLeft < 10 ? 'text-red-400' : 'text-cyan-300'
                    }`}
                  >
                    {hud.timeLeft.toFixed(1)}s
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-slate-200">Time Left</div>
                </div>
              ) : hud.mode === 'endless' || hud.mode === 'traffic' ? (
                <div className="flex flex-col items-end">
                  <div className="flex items-center gap-1.5" aria-label={`Hull ${hud.health} of ${hud.maxHealth}`}>
                    {Array.from({ length: hud.maxHealth }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`h-2.5 w-6 rounded-sm transition-colors ${
                          idx < hud.health ? 'bg-amber-400' : 'bg-white/20'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-slate-200">
                    {hud.mode === 'traffic' ? 'Traffic · Hull' : 'Hull'}
                  </div>
                </div>
              ) : hud.mode === 'timeless' ? (
                <div className="text-right">
                  <div className="font-display text-2xl font-bold leading-none text-emerald-300">∞</div>
                  <div className="mt-0.5 text-[11px] font-medium text-slate-200">Timeless</div>
                </div>
              ) : null}

              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => engineRef.current?.cycleCamera()}
                  aria-label="Switch camera view"
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0a0f1c]/75 text-white hover:bg-[#162036]"
                >
                  <Camera className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
                  title={isFullscreen ? 'Exit full screen (F)' : 'Full screen (F)'}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0a0f1c]/75 text-white hover:bg-[#162036]"
                >
                  {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={prefs.muted ? 'Unmute audio' : 'Mute audio'}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0a0f1c]/75 text-white hover:bg-[#162036]"
                >
                  {prefs.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                {hud.mode !== 'multiplayer' && (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.togglePause()}
                    aria-label="Pause game"
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0a0f1c]/75 text-white hover:bg-[#162036]"
                  >
                    <Pause className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Bottom HUD Row */}
          <div className="flex items-end justify-between gap-2 sm:gap-4">
            {isTouchDevice ? (
              <div className="pointer-events-auto flex items-center gap-2 select-none touch-none sm:gap-2.5">
                <button
                  type="button"
                  aria-label="Steer left"
                  {...touchBind('left')}
                  className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/20 bg-[#0a0f1c]/75 text-white active:bg-amber-500 active:text-slate-950 sm:h-16 sm:w-16"
                >
                  <ChevronLeft className="h-7 w-7 sm:h-8 sm:w-8" />
                </button>
                <button
                  type="button"
                  aria-label="Steer right"
                  {...touchBind('right')}
                  className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/20 bg-[#0a0f1c]/75 text-white active:bg-amber-500 active:text-slate-950 sm:h-16 sm:w-16"
                >
                  <ChevronRight className="h-7 w-7 sm:h-8 sm:w-8" />
                </button>
              </div>
            ) : minimalHud ? (
              <div />
            ) : (
              <div className="text-xs font-medium text-slate-200/80">
                A / D Steer · W Gas · S Brake · Space Nitro · C Camera · F Full Screen
              </div>
            )}

            <div className="flex flex-col-reverse items-end gap-2 sm:flex-row sm:items-end sm:gap-3">
              {(prefs.showPedals || isTouchDevice) && (
                <div className="pointer-events-auto flex items-end gap-1.5 select-none touch-none sm:gap-2">
                  {isTouchDevice && (
                    <button
                      type="button"
                      aria-label="Nitro boost"
                      {...touchBind('nitro')}
                      className={`flex h-12 w-12 items-center justify-center rounded-xl border transition-colors sm:h-14 sm:w-14 ${
                        hud.nitroActive
                          ? 'border-cyan-300 bg-cyan-400 text-slate-950'
                          : 'border-cyan-400/50 bg-[#0a0f1c]/78 text-cyan-300 active:bg-cyan-400 active:text-slate-950'
                      }`}
                    >
                      <Zap className="h-5 w-5 fill-current sm:h-6 sm:w-6" />
                    </button>
                  )}

                  {prefs.showPedals && (
                    <>
                      <button
                        type="button"
                        aria-label="Brake"
                        aria-pressed={hud.brakeActive}
                        {...touchBind('down')}
                        className={`flex h-14 w-16 flex-col items-center justify-center gap-0.5 rounded-xl border transition-all duration-75 sm:h-16 sm:w-[70px] sm:gap-1 ${
                          hud.brakeActive
                            ? 'translate-y-0.5 border-red-300 bg-red-500/95 text-white shadow-[0_0_18px_rgba(239,68,68,0.55)]'
                            : 'border-red-400/45 bg-[#0a0f1c]/82 text-red-300 hover:border-red-300/70'
                        }`}
                        style={{
                          backgroundImage: hud.brakeActive
                            ? undefined
                            : 'repeating-linear-gradient(0deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 2px, transparent 2px, transparent 8px)',
                        }}
                      >
                        <ChevronDown className="h-4 w-4 stroke-[2.5]" />
                        <span className="font-display text-[10px] font-bold tracking-wider sm:text-[11px]">BRAKE</span>
                      </button>

                      <button
                        type="button"
                        aria-label="Accelerator"
                        aria-pressed={hud.gasActive}
                        {...touchBind('up')}
                        className={`flex h-[72px] w-14 flex-col items-center justify-center gap-0.5 rounded-xl border transition-all duration-75 sm:h-[84px] sm:w-[62px] sm:gap-1 ${
                          hud.gasActive
                            ? 'translate-y-0.5 border-emerald-200 bg-emerald-500/95 text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.55)]'
                            : 'border-emerald-400/45 bg-[#0a0f1c]/82 text-emerald-300 hover:border-emerald-300/70'
                        }`}
                        style={{
                          backgroundImage: hud.gasActive
                            ? undefined
                            : 'repeating-linear-gradient(0deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 2px, transparent 2px, transparent 7px)',
                        }}
                      >
                        <ChevronUp className="h-5 w-5 stroke-[2.5]" />
                        <span className="font-display text-[10px] font-bold tracking-wider sm:text-[11px]">GAS</span>
                        {prefs.autoAccelerate && (
                          <span className="text-[9px] font-semibold tracking-wider opacity-80">AUTO</span>
                        )}
                      </button>
                    </>
                  )}
                </div>
              )}

              <div className="min-w-[116px] rounded-lg border border-white/15 bg-[#0a0f1c]/80 px-3 py-2 text-right sm:min-w-[144px] sm:px-4 sm:py-3">
                <div className="flex items-baseline justify-end gap-1.5">
                  <span className="font-display text-3xl font-bold leading-none text-white tabular-nums sm:text-4xl">
                    {hud.speedKmh}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-300 sm:text-[11px]">km/h</span>
                </div>

                <div className="mt-1.5 flex items-center gap-2 sm:mt-2">
                  <span className="font-display text-xs font-bold text-amber-400">G{hud.gear}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                    <div
                      className={`h-full transition-[width] duration-75 ${
                        hud.rpmRatio > 0.86 ? 'bg-red-500' : 'bg-amber-400'
                      }`}
                      style={{ width: `${Math.round(hud.rpmRatio * 100)}%` }}
                    />
                  </div>
                </div>

                <div className="mt-1 flex items-center gap-2 sm:mt-1.5">
                  <span className="font-display text-[10px] font-bold text-cyan-300 sm:text-[11px]">N2O</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                    <div
                      className={`h-full transition-[width] duration-75 ${
                        hud.nitroActive ? 'bg-white' : 'bg-cyan-400'
                      }`}
                      style={{ width: `${hud.nitro}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PAUSE OVERLAY */}
      {hud.phase === 'paused' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060912]/65 p-5">
          <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0c1220] p-6 text-white">
            <h2 className="font-display text-2xl font-bold tracking-tight">Paused</h2>

            <div className="mt-4 flex flex-col gap-3 border-y border-white/10 py-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Graphics Quality</span>
                <div className="flex items-center gap-0.5 rounded-md bg-white/10 p-0.5 text-xs">
                  {QUALITY_OPTIONS.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => handleSelectQuality(q.id)}
                      className={`rounded px-2.5 py-1 font-medium ${
                        prefs.quality === q.id ? 'bg-white text-slate-950' : 'text-slate-200 hover:text-white'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-300">Pedals & Gas</span>
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => handleSetAutoAccelerate(!prefs.autoAccelerate)}
                    className={`rounded border px-2.5 py-1 font-medium ${
                      prefs.autoAccelerate
                        ? 'border-amber-400 bg-amber-500 text-slate-950'
                        : 'border-white/15 bg-white/5 text-slate-200 hover:text-white'
                    }`}
                  >
                    {prefs.autoAccelerate ? 'Auto Gas' : 'Manual Gas'}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleShowPedals}
                    className={`rounded border px-2.5 py-1 font-medium ${
                      prefs.showPedals
                        ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                        : 'border-white/15 bg-white/5 text-slate-200 hover:text-white'
                    }`}
                  >
                    {prefs.showPedals ? 'Pedals On' : 'Pedals Off'}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-300">Display</span>
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => void handleToggleFullscreen()}
                    className="flex items-center gap-1.5 rounded border border-white/15 bg-white/10 px-2.5 py-1 font-medium text-white hover:bg-white/20"
                  >
                    {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                    <span>{isFullscreen ? 'Exit Full' : 'Full Screen'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      engineRef.current?.playUiClick();
                      setMinimalHud((v) => !v);
                    }}
                    className={`rounded border px-2.5 py-1 font-medium ${
                      minimalHud
                        ? 'border-amber-400 bg-amber-500 text-slate-950'
                        : 'border-white/15 bg-white/5 text-slate-200 hover:text-white'
                    }`}
                  >
                    Minimal HUD
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-amber-500 font-display text-base font-bold text-slate-950 hover:bg-amber-400"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Resume</span>
              </button>
              <button
                type="button"
                onClick={handlePlaySolo}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/10 text-sm font-semibold text-white hover:bg-white/15"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restart Run</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToMenu()}
                className="h-10 w-full rounded-lg text-sm font-medium text-slate-300 hover:text-white"
              >
                Back to Garage
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER / RACE FINISH OVERLAY */}
      {hud.phase === 'gameover' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060912]/68 p-5">
          <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0c1220] p-6 text-white">
            <h2 className="font-display text-2xl font-bold tracking-tight">
              {hud.finishReason === 'finish'
                ? `${ordinal(hud.localRank)} Place Finish`
                : hud.finishReason === 'time'
                  ? 'Time Up'
                  : 'Run Complete'}
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              {hud.mode === 'multiplayer' || hud.mode === 'racing'
                ? `Completed ${(hud.raceDistanceM / 1000).toFixed(1)} km in ${hud.raceTimeSec.toFixed(2)}s`
                : hud.score >= hud.bestScore && hud.score > 0
                  ? 'New personal best!'
                  : `Personal best: ${hud.bestScore.toLocaleString()}`}
            </p>

            {(hud.mode === 'multiplayer' || hud.mode === 'racing') && hud.standings.length > 0 ? (
              <div className="mt-4 flex flex-col gap-1.5 border-y border-white/10 py-3 text-xs tabular-nums">
                {hud.standings.map((s, idx) => (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between rounded px-2.5 py-1.5 ${
                      s.isLocal ? 'bg-amber-500/20 text-white' : 'bg-white/5 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-amber-400">{ordinal(idx + 1)}</span>
                      <span className="font-semibold">{s.name}</span>
                      <span className="text-[10px] text-slate-400">{s.carName}</span>
                    </div>
                    <span>
                      {s.finishTime !== null ? `${s.finishTime.toFixed(2)}s` : `${(s.worldZ / 1000).toFixed(2)} km`}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-2 gap-3 border-y border-white/10 py-4 text-sm tabular-nums">
                <div>
                  <div className="text-xs text-slate-400">Score</div>
                  <div className="font-display text-2xl font-bold text-amber-400">{hud.score.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Distance</div>
                  <div className="font-display text-2xl font-bold text-white">{hud.distanceKm.toFixed(2)} km</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Top Speed</div>
                  <div className="font-display text-lg font-semibold text-white">{hud.maxSpeedKmh} km/h</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Near Misses</div>
                  <div className="font-display text-lg font-semibold text-cyan-300">{hud.nearMissCount}</div>
                </div>
              </div>
            )}

            {hud.lastCoinsEarned > 0 && (
              <div className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/12 py-2 text-sm font-bold tabular-nums text-amber-300">
                <Coins className="h-4 w-4 text-amber-400" />
                <span>+{hud.lastCoinsEarned.toLocaleString()} coins earned</span>
                {claimableQuestCount > 0 && (
                  <span className="ml-1 text-xs font-semibold text-emerald-300">
                    · {claimableQuestCount} quest ready!
                  </span>
                )}
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              {hud.mode === 'multiplayer' && room ? (
                <button
                  type="button"
                  onClick={handleReturnFromResults}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 font-display text-base font-bold text-slate-950 hover:bg-cyan-300"
                >
                  <Users className="h-4 w-4" />
                  <span>{isHost ? 'Return to Room' : 'Back to Garage'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handlePlaySolo}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-amber-500 font-display text-base font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Drive Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReturnFromResults}
                    className="h-10 w-full rounded-lg border border-white/15 bg-white/5 text-sm font-medium text-slate-200 hover:bg-white/10"
                  >
                    Garage & Lobby
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
