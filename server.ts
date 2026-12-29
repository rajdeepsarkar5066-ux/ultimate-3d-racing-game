import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

type RoomPhase = 'waiting' | 'countdown' | 'racing' | 'finished';

interface ServerPlayer {
  id: string;
  name: string;
  carId: string;
  paintId: string;
  rimId: string;
  underglowId: string;
  ready: boolean;
  connected: boolean;
  worldZ: number;
  x: number;
  speed: number;
  steer: number;
  nitroActive: boolean;
  score: number;
  finished: boolean;
  finishTime: number | null;
  ws: WebSocket;
}

interface Room {
  code: string;
  hostId: string;
  phase: RoomPhase;
  mapId: string;
  timeOfDay: string;
  weather: string;
  trafficDensity: string;
  raceDistanceM: number;
  raceSeed: number;
  countdownTimer: NodeJS.Timeout | null;
  countdownValue: number;
  raceStartMs: number;
  players: Map<string, ServerPlayer>;
  createdAt: number;
}

const rooms = new Map<string, Room>();
const socketMeta = new WeakMap<WebSocket, { playerId: string; roomCode: string | null }>();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function generateId(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Driver';
  const cleaned = raw.trim().replace(/[^\w\s-]/g, '').slice(0, 16);
  return cleaned || 'Driver';
}

function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function serializePlayer(p: ServerPlayer) {
  return {
    id: p.id,
    name: p.name,
    carId: p.carId,
    paintId: p.paintId,
    rimId: p.rimId,
    underglowId: p.underglowId,
    ready: p.ready,
    worldZ: p.worldZ,
    x: p.x,
    speed: p.speed,
    steer: p.steer,
    nitroActive: p.nitroActive,
    score: p.score,
    finished: p.finished,
    finishTime: p.finishTime,
  };
}

function serializeRoom(room: Room) {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    mapId: room.mapId,
    timeOfDay: room.timeOfDay,
    weather: room.weather,
    trafficDensity: room.trafficDensity,
    raceDistanceM: room.raceDistanceM,
    raceSeed: room.raceSeed,
    countdownValue: room.countdownValue,
    players: Array.from(room.players.values()).map(serializePlayer),
  };
}

function getPublicRoomList() {
  return Array.from(rooms.values())
    .filter((r) => r.players.size > 0 && r.phase === 'waiting')
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 10)
    .map((r) => {
      const host = r.players.get(r.hostId);
      return {
        code: r.code,
        hostName: host?.name ?? 'Host',
        playerCount: r.players.size,
        maxPlayers: 6,
        mapId: r.mapId,
        timeOfDay: r.timeOfDay,
        weather: r.weather,
        raceDistanceM: r.raceDistanceM,
      };
    });
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: Room, payload: unknown, exceptId?: string): void {
  const raw = JSON.stringify(payload);
  for (const player of room.players.values()) {
    if (exceptId && player.id === exceptId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(raw);
    }
  }
}

function leaveCurrentRoom(ws: WebSocket): void {
  const meta = socketMeta.get(ws);
  if (!meta || !meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  if (!room) return;

  room.players.delete(meta.playerId);
  if (room.players.size === 0) {
    if (room.countdownTimer) clearInterval(room.countdownTimer);
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === meta.playerId) {
    const nextHost = room.players.values().next().value;
    if (nextHost) room.hostId = nextHost.id;
  }

  broadcastRoom(room, {
    type: 'room:state',
    room: serializeRoom(room),
  });
}

function startCountdown(room: Room): void {
  if (room.phase === 'countdown' || room.phase === 'racing') return;
  room.phase = 'countdown';
  room.countdownValue = 3;
  room.raceSeed = Math.floor(Math.random() * 900000) + 100000;

  let laneIdx = 0;
  for (const p of room.players.values()) {
    p.worldZ = 0;
    p.x = [-3.6, -1.2, 1.2, 3.6, -4.8, 4.8][laneIdx % 6];
    p.speed = 0;
    p.steer = 0;
    p.nitroActive = false;
    p.score = 0;
    p.finished = false;
    p.finishTime = null;
    laneIdx += 1;
  }

  broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
  broadcastRoom(room, { type: 'race:countdown', value: 3, seed: room.raceSeed });

  if (room.countdownTimer) clearInterval(room.countdownTimer);
  room.countdownTimer = setInterval(() => {
    room.countdownValue -= 1;
    if (room.countdownValue > 0) {
      broadcastRoom(room, { type: 'race:countdown', value: room.countdownValue, seed: room.raceSeed });
    } else {
      if (room.countdownTimer) {
        clearInterval(room.countdownTimer);
        room.countdownTimer = null;
      }
      room.phase = 'racing';
      room.raceStartMs = Date.now();
      broadcastRoom(room, { type: 'race:start', seed: room.raceSeed, startMs: room.raceStartMs });
      broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
    }
  }, 1000);
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getPublicRoomList() });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    const playerId = generateId();
    socketMeta.set(ws, { playerId, roomCode: null });

    sendJson(ws, {
      type: 'connected',
      playerId,
      rooms: getPublicRoomList(),
    });

    ws.on('message', (data) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;
      const type = String(msg.type || '');

      if (type === 'room:list') {
        sendJson(ws, { type: 'room:list', rooms: getPublicRoomList() });
        return;
      }

      if (type === 'room:create') {
        leaveCurrentRoom(ws);
        const code = generateRoomCode();
        const player: ServerPlayer = {
          id: meta.playerId,
          name: sanitizeName(msg.name),
          carId: typeof msg.carId === 'string' ? msg.carId : 'corsa',
          paintId: typeof msg.paintId === 'string' ? msg.paintId : 'crimson',
          rimId: typeof msg.rimId === 'string' ? msg.rimId : 'silver',
          underglowId: typeof msg.underglowId === 'string' ? msg.underglowId : 'off',
          ready: true,
          connected: true,
          worldZ: 0,
          x: -1.8,
          speed: 0,
          steer: 0,
          nitroActive: false,
          score: 0,
          finished: false,
          finishTime: null,
          ws,
        };

        const room: Room = {
          code,
          hostId: player.id,
          phase: 'waiting',
          mapId: typeof msg.mapId === 'string' ? msg.mapId : 'coastal',
          timeOfDay: typeof msg.timeOfDay === 'string' ? msg.timeOfDay : 'golden',
          weather: typeof msg.weather === 'string' ? msg.weather : 'clear',
          trafficDensity: typeof msg.trafficDensity === 'string' ? msg.trafficDensity : 'normal',
          raceDistanceM:
            typeof msg.raceDistanceM === 'number' && [2000, 3500, 5000].includes(msg.raceDistanceM)
              ? msg.raceDistanceM
              : 3500,
          raceSeed: Math.floor(Math.random() * 900000) + 100000,
          countdownTimer: null,
          countdownValue: 0,
          raceStartMs: 0,
          players: new Map([[player.id, player]]),
          createdAt: Date.now(),
        };

        rooms.set(code, room);
        meta.roomCode = code;
        sendJson(ws, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:join') {
        const code = sanitizeRoomCode(msg.code);
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'room:error', message: `Room ${code || 'code'} not found.` });
          return;
        }
        if (room.players.size >= 6) {
          sendJson(ws, { type: 'room:error', message: 'This room is full (6 players max).' });
          return;
        }
        if (room.phase !== 'waiting') {
          sendJson(ws, { type: 'room:error', message: 'Race already in progress. Try again shortly.' });
          return;
        }

        leaveCurrentRoom(ws);
        const player: ServerPlayer = {
          id: meta.playerId,
          name: sanitizeName(msg.name),
          carId: typeof msg.carId === 'string' ? msg.carId : 'corsa',
          paintId: typeof msg.paintId === 'string' ? msg.paintId : 'cobalt',
          rimId: typeof msg.rimId === 'string' ? msg.rimId : 'silver',
          underglowId: typeof msg.underglowId === 'string' ? msg.underglowId : 'off',
          ready: true,
          connected: true,
          worldZ: 0,
          x: 1.8,
          speed: 0,
          steer: 0,
          nitroActive: false,
          score: 0,
          finished: false,
          finishTime: null,
          ws,
        };
        room.players.set(player.id, player);
        meta.roomCode = code;
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(ws);
        sendJson(ws, { type: 'room:left', rooms: getPublicRoomList() });
        return;
      }

      const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
      if (!room) return;
      const player = room.players.get(meta.playerId);
      if (!player) return;

      if (type === 'player:update') {
        if (typeof msg.name === 'string') player.name = sanitizeName(msg.name);
        if (typeof msg.carId === 'string') player.carId = msg.carId;
        if (typeof msg.paintId === 'string') player.paintId = msg.paintId;
        if (typeof msg.rimId === 'string') player.rimId = msg.rimId;
        if (typeof msg.underglowId === 'string') player.underglowId = msg.underglowId;
        if (typeof msg.ready === 'boolean') player.ready = msg.ready;
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:settings' && room.hostId === player.id && room.phase === 'waiting') {
        if (typeof msg.mapId === 'string') room.mapId = msg.mapId;
        if (typeof msg.timeOfDay === 'string') room.timeOfDay = msg.timeOfDay;
        if (typeof msg.weather === 'string') room.weather = msg.weather;
        if (typeof msg.trafficDensity === 'string') room.trafficDensity = msg.trafficDensity;
        if (typeof msg.raceDistanceM === 'number' && [2000, 3500, 5000].includes(msg.raceDistanceM)) {
          room.raceDistanceM = msg.raceDistanceM;
        }
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'race:start' && room.hostId === player.id) {
        startCountdown(room);
        return;
      }

      if (type === 'race:reset' && room.hostId === player.id) {
        if (room.countdownTimer) {
          clearInterval(room.countdownTimer);
          room.countdownTimer = null;
        }
        room.phase = 'waiting';
        for (const p of room.players.values()) {
          p.worldZ = 0;
          p.speed = 0;
          p.finished = false;
          p.finishTime = null;
          p.score = 0;
        }
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'player:state' && room.phase === 'racing') {
        if (typeof msg.worldZ === 'number' && Number.isFinite(msg.worldZ)) player.worldZ = Math.max(0, msg.worldZ);
        if (typeof msg.x === 'number' && Number.isFinite(msg.x)) player.x = Math.max(-7, Math.min(7, msg.x));
        if (typeof msg.speed === 'number' && Number.isFinite(msg.speed)) player.speed = Math.max(0, Math.min(140, msg.speed));
        if (typeof msg.steer === 'number' && Number.isFinite(msg.steer)) player.steer = Math.max(-1, Math.min(1, msg.steer));
        player.nitroActive = Boolean(msg.nitroActive);
        if (typeof msg.score === 'number' && Number.isFinite(msg.score)) player.score = Math.round(msg.score);

        // Authoritative finish check
        if (!player.finished && player.worldZ >= room.raceDistanceM) {
          player.finished = true;
          player.finishTime = (Date.now() - room.raceStartMs) / 1000;
          broadcastRoom(room, {
            type: 'player:finished',
            playerId: player.id,
            name: player.name,
            finishTime: player.finishTime,
            score: player.score,
          });
          const allFinished = Array.from(room.players.values()).every((p) => p.finished);
          if (allFinished) {
            room.phase = 'finished';
            broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
          }
        }

        // Delta broadcast to rivals
        broadcastRoom(
          room,
          {
            type: 'rival:state',
            id: player.id,
            worldZ: player.worldZ,
            x: player.x,
            speed: player.speed,
            steer: player.steer,
            nitroActive: player.nitroActive,
            score: player.score,
            finished: player.finished,
            finishTime: player.finishTime,
          },
          player.id,
        );
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(ws);
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Run server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
