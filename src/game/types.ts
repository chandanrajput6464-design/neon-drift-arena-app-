export enum GameState {
  MENU = 'menu',
  PLAYING = 'playing',
  PAUSED = 'paused',
  GAMEOVER = 'gameover',
}

export type GameMode = 'solo' | 'bots' | 'room';

export type PowerupType = 'shield' | 'magnet' | 'slowmo';

export interface ActivePowerups {
  shield: boolean;
  magnet: number;
  slowmo: number;
}

export interface StandingsEntry {
  name: string;
  score: number;
  color: string;
  isSelf: boolean;
}

export interface RemotePeer {
  peerId: string;
  username: string;
  xNorm: number;
  yNorm: number;
  score: number;
  alive: boolean;
  color: string;
  updatedAt: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  life: number;
}

export interface Star {
  x: number;
  y: number;
  r: number;
  spd: number;
  alpha: number;
  color: string;
}

export type Obstacle =
  | {
      type: 'block';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      nearMissed: boolean;
    }
  | {
      type: 'bar';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      nearMissed: boolean;
    }
  | {
      type: 'diamond';
      x: number;
      y: number;
      r: number;
      vx: number;
      rot: number;
      rotSpd: number;
      color: string;
      nearMissed: boolean;
    };

export interface Orb {
  x: number;
  y: number;
  r: number;
  pulse: number;
}

export interface PowerupItem {
  type: PowerupType;
  x: number;
  y: number;
  r: number;
  pulse: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface BotEntity {
  username: string;
  color: string;
  skill: number;
  x: number;
  y: number;
  targetX: number;
  vx: number;
  tilt: number;
  score: number;
  alive: boolean;
  respawnTimer: number;
  trail: TrailPoint[];
}

export interface HudSnapshot {
  state: GameState;
  mode: GameMode;
  username: string;
  roomCode: string;
  roomStatus: string;
  score: number;
  highScore: number;
  level: number;
  levelPct: number;
  combo: number;
  maxCombo: number;
  isNewBest: boolean;
  muted: boolean;
  activePowerups: ActivePowerups;
  standings: StandingsEntry[];
  levelBannerNonce: number;
  levelBannerLevel: number;
}
