import type { PublicRoomSummary, RivalPlayerState, RoomState } from './types';

export interface MultiplayerEvents {
  onConnectionChange: (connected: boolean, playerId: string | null) => void;
  onRoomList: (rooms: PublicRoomSummary[]) => void;
  onRoomState: (room: RoomState | null) => void;
  onRoomError: (message: string) => void;
  onCountdown: (value: number, seed: number) => void;
  onRaceStart: (seed: number, startMs: number) => void;
  onRivalState: (state: Partial<RivalPlayerState> & { id: string }) => void;
  onPlayerFinished: (info: { playerId: string; name: string; finishTime: number; score: number }) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private events: MultiplayerEvents;
  private playerId: string | null = null;
  private shouldReconnect = true;
  private reconnectTimer: number | null = null;
  private lastSendMs = 0;

  constructor(events: MultiplayerEvents) {
    this.events = events;
  }

  public getPlayerId(): string | null {
    return this.playerId;
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.shouldReconnect = true;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.reconnectTimer) {
          window.clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = String(msg.type || '');
        if (type === 'connected') {
          this.playerId = typeof msg.playerId === 'string' ? msg.playerId : null;
          this.events.onConnectionChange(true, this.playerId);
          if (Array.isArray(msg.rooms)) {
            this.events.onRoomList(msg.rooms as PublicRoomSummary[]);
          }
        } else if (type === 'room:list') {
          this.events.onRoomList(Array.isArray(msg.rooms) ? (msg.rooms as PublicRoomSummary[]) : []);
        } else if (type === 'room:state') {
          this.events.onRoomState((msg.room as RoomState) ?? null);
        } else if (type === 'room:left') {
          this.events.onRoomState(null);
          if (Array.isArray(msg.rooms)) {
            this.events.onRoomList(msg.rooms as PublicRoomSummary[]);
          }
        } else if (type === 'room:error') {
          this.events.onRoomError(typeof msg.message === 'string' ? msg.message : 'Unable to join room.');
        } else if (type === 'race:countdown') {
          this.events.onCountdown(Number(msg.value) || 0, Number(msg.seed) || 1);
        } else if (type === 'race:start') {
          this.events.onRaceStart(Number(msg.seed) || 1, Number(msg.startMs) || Date.now());
        } else if (type === 'rival:state') {
          if (typeof msg.id === 'string') {
            this.events.onRivalState(msg as unknown as Partial<RivalPlayerState> & { id: string });
          }
        } else if (type === 'player:finished') {
          this.events.onPlayerFinished({
            playerId: String(msg.playerId || ''),
            name: String(msg.name || 'Rival'),
            finishTime: Number(msg.finishTime) || 0,
            score: Number(msg.score) || 0,
          });
        }
      };

      ws.onclose = () => {
        this.ws = null;
        this.events.onConnectionChange(false, this.playerId);
        if (this.shouldReconnect && !this.reconnectTimer) {
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = null;
            this.connect();
          }, 2500);
        }
      };

      ws.onerror = () => {
        // Close handler triggers graceful reconnect
      };
    } catch {
      this.events.onConnectionChange(false, null);
    }
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public requestRoomList(): void {
    this.send({ type: 'room:list' });
  }

  public createRoom(params: {
    name: string;
    carId: string;
    paintId: string;
    rimId: string;
    underglowId: string;
    mapId: string;
    timeOfDay: string;
    weather: string;
    trafficDensity: string;
    raceDistanceM: number;
  }): void {
    this.send({ type: 'room:create', ...params });
  }

  public joinRoom(params: {
    code: string;
    name: string;
    carId: string;
    paintId: string;
    rimId: string;
    underglowId: string;
  }): void {
    this.send({ type: 'room:join', ...params });
  }

  public leaveRoom(): void {
    this.send({ type: 'room:leave' });
  }

  public updatePlayer(params: {
    name?: string;
    carId?: string;
    paintId?: string;
    rimId?: string;
    underglowId?: string;
    ready?: boolean;
  }): void {
    this.send({ type: 'player:update', ...params });
  }

  public updateRoomSettings(params: {
    mapId?: string;
    timeOfDay?: string;
    weather?: string;
    trafficDensity?: string;
    raceDistanceM?: number;
  }): void {
    this.send({ type: 'room:settings', ...params });
  }

  public startRace(): void {
    this.send({ type: 'race:start' });
  }

  public resetRoom(): void {
    this.send({ type: 'race:reset' });
  }

  public sendRaceState(state: {
    worldZ: number;
    x: number;
    speed: number;
    steer: number;
    nitroActive: boolean;
    score: number;
  }): void {
    const now = performance.now();
    if (now - this.lastSendMs < 55) return; // ~18Hz delta updates
    this.lastSendMs = now;
    this.send({ type: 'player:state', ...state });
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
