import { SynthAudio } from './audio';
import { SafeStorage } from './storage';
import { NeonSyncAdapter } from './syncAdapter';
import {
  ActivePowerups,
  BotEntity,
  FloatingText,
  GameMode,
  GameState,
  HudSnapshot,
  Obstacle,
  Orb,
  Particle,
  PowerupItem,
  PowerupType,
  StandingsEntry,
  Star,
  TrailPoint,
} from './types';

const BOT_POOL = [
  { name: 'Viper_X', color: '#f43f5e', skill: 0.88 },
  { name: 'Nova99', color: '#a855f7', skill: 0.82 },
  { name: 'Kaito', color: '#10b981', skill: 0.78 },
  { name: 'Zenith', color: '#fbbf24', skill: 0.85 },
];

function levelTargetFor(lvl: number): number {
  return Math.round(550 + (lvl - 1) * 420 + Math.pow(lvl - 1, 1.35) * 160);
}

function circleRectDistSq(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): number {
  const nearX = Math.max(rx, Math.min(cx, rx + rw));
  const nearY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nearX;
  const dy = cy - nearY;
  return dx * dx + dy * dy;
}

export class NeonDriftEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly audio = new SynthAudio();
  private readonly sync = new NeonSyncAdapter();
  private readonly onSnapshot: (snapshot: HudSnapshot) => void;

  private state: GameState = GameState.MENU;
  private gameMode: GameMode;
  private username: string;
  private roomCode: string;
  private roomStatus = 'Multi-tab sync';
  private highScore: number;

  private width = 0;
  private height = 0;
  private dpr = 1;
  private rafId: number | null = null;
  private lastFrame = 0;
  private gridScroll = 0;

  // Run metrics
  private score = 0;
  private level = 1;
  private levelStartScore = 0;
  private levelTargetScore = 600;
  private combo = 1;
  private maxCombo = 1;
  private comboTimer = 0;
  private isNewBest = false;
  private baseSpeed = 290;
  private speed = 290;
  private elapsed = 0;
  private hitstopTimer = 0;
  private shakeTime = 0;
  private shakeMag = 0;
  private levelBannerNonce = 0;
  private levelBannerLevel = 1;

  private activePowerups: ActivePowerups = {
    shield: false,
    magnet: 0,
    slowmo: 0,
  };

  private player = {
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    vx: 0,
    vy: 0,
    radius: 15,
    tilt: 0,
    color: '#22d3ee',
    trail: [] as TrailPoint[],
  };

  private stars: Star[] = [];
  private obstacles: Obstacle[] = [];
  private orbs: Orb[] = [];
  private powerups: PowerupItem[] = [];
  private particles: Particle[] = [];
  private floats: FloatingText[] = [];
  private bots: BotEntity[] = [];

  private obstacleTimer = 0;
  private orbTimer = 0;
  private powerupTimer = 6.5;
  private hudEmitTimer = 0;
  private lbUpdateTimer = 0;
  private cachedStandings: StandingsEntry[] = [];

  // Input state
  private keys = { left: false, right: false, up: false, down: false };
  private isDragging = false;
  private dragOffsetX = 0;
  private dragOffsetY = 0;
  private activePointerId: number | null = null;

  constructor(canvas: HTMLCanvasElement, onSnapshot: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.onSnapshot = onSnapshot;

    const savedMode = SafeStorage.get('nda_mode', 'bots');
    this.gameMode =
      savedMode === 'solo' || savedMode === 'bots' || savedMode === 'room' ? savedMode : 'bots';
    this.username = SafeStorage.get('nda_username', 'Drifter') || 'Drifter';
    this.highScore = parseInt(SafeStorage.get('nda_highscore', '0'), 10) || 0;
    this.roomCode = SafeStorage.get('nda_room', 'DRIFT1') || 'DRIFT1';

    this.resizeCanvas();
    this.bindEvents();
    this.emitSnapshot(true);
    this.rafId = window.requestAnimationFrame(this.loop);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.resizeCanvas);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    document.addEventListener('gesturestart', this.handleGestureStart);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.sync.disconnect();
    this.audio.dispose();
    window.removeEventListener('resize', this.resizeCanvas);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    document.removeEventListener('gesturestart', this.handleGestureStart);
  }

  private handleGestureStart = (e: Event): void => {
    e.preventDefault();
  };

  private resizeCanvas = (): void => {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.player.x === 0) {
      this.player.x = this.player.targetX = this.width / 2;
      this.player.y = this.player.targetY = this.height * 0.78;
    } else {
      this.player.x = Math.max(24, Math.min(this.width - 24, this.player.x));
      this.player.y = Math.max(80, Math.min(this.height - 32, this.player.y));
      this.player.targetX = Math.max(24, Math.min(this.width - 24, this.player.targetX));
      this.player.targetY = Math.max(80, Math.min(this.height - 32, this.player.targetY));
    }
    this.initStars();
  };

  private initStars(): void {
    const count = Math.min(110, Math.floor((this.width * this.height) / 8000));
    this.stars = [];
    for (let i = 0; i < count; i++) {
      const depth = Math.random();
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: 0.8 + depth * 2,
        spd: 35 + depth * 220,
        alpha: 0.25 + depth * 0.65,
        color: depth > 0.82 ? '#22d3ee' : depth > 0.65 ? '#c084fc' : '#e2e8f0',
      });
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    const isInputFocused =
      target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

    const k = e.key.toLowerCase();
    if (!isInputFocused) {
      if (k === 'arrowleft' || k === 'a') this.keys.left = true;
      if (k === 'arrowright' || k === 'd') this.keys.right = true;
      if (k === 'arrowup' || k === 'w') this.keys.up = true;
      if (k === 'arrowdown' || k === 's') this.keys.down = true;
      if (k === 'p' || k === 'escape') {
        if (this.state === GameState.PLAYING) this.pauseGame();
        else if (this.state === GameState.PAUSED) this.resumeGame();
      }
      if ((k === 'enter' || k === ' ') && this.state === GameState.GAMEOVER) {
        e.preventDefault();
        this.startRun();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') this.keys.left = false;
    if (k === 'arrowright' || k === 'd') this.keys.right = false;
    if (k === 'arrowup' || k === 'w') this.keys.up = false;
    if (k === 'arrowdown' || k === 's') this.keys.down = false;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.state !== GameState.PLAYING) return;
    this.isDragging = true;
    this.activePointerId = e.pointerId;
    if (e.pointerType === 'touch') {
      this.dragOffsetX = this.player.x - e.clientX;
      this.dragOffsetY = this.player.y - e.clientY;
    } else {
      this.dragOffsetX = 0;
      this.dragOffsetY = 0;
      this.player.targetX = e.clientX;
      this.player.targetY = e.clientY;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.state !== GameState.PLAYING) return;
    if (e.pointerType === 'mouse') {
      this.player.targetX = e.clientX;
      this.player.targetY = e.clientY;
    } else if (this.isDragging && e.pointerId === this.activePointerId) {
      this.player.targetX = e.clientX + this.dragOffsetX;
      this.player.targetY = e.clientY + this.dragOffsetY;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.activePointerId) {
      this.isDragging = false;
      this.activePointerId = null;
    }
  };

  // --- Public UI Controls ---

  public setMode(mode: GameMode): void {
    this.audio.unlock();
    this.gameMode = mode;
    SafeStorage.set('nda_mode', mode);
    this.emitSnapshot(false);
  }

  public setUsername(name: string): void {
    this.username = name.slice(0, 14);
    this.emitSnapshot(false);
  }

  public setRoomCode(code: string): void {
    this.roomCode = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    this.emitSnapshot(false);
  }

  public joinRoom(): void {
    this.audio.unlock();
    this.roomCode = this.sync.sanitizeRoomCode(this.roomCode);
    SafeStorage.set('nda_room', this.roomCode);
    this.sync.connect(this.roomCode, (msg) => {
      this.roomStatus = msg;
      this.emitSnapshot(false);
    });
    this.emitSnapshot(false);
  }

  public toggleMute(): void {
    this.audio.toggleMute();
    this.emitSnapshot(false);
  }

  public togglePause(): void {
    this.audio.unlock();
    if (this.state === GameState.PLAYING) this.pauseGame();
    else if (this.state === GameState.PAUSED) this.resumeGame();
  }

  public startRun(): void {
    this.audio.unlock();
    const trimmed = this.username.trim().slice(0, 14);
    this.username = trimmed || 'Drifter';
    SafeStorage.set('nda_username', this.username);

    if (this.gameMode === 'room') {
      this.roomCode = this.sync.sanitizeRoomCode(this.roomCode);
      SafeStorage.set('nda_room', this.roomCode);
      this.sync.connect(this.roomCode, (msg) => {
        this.roomStatus = msg;
      });
    } else {
      this.sync.disconnect();
    }

    this.state = GameState.PLAYING;
    this.score = 0;
    this.level = 1;
    this.levelStartScore = 0;
    this.levelTargetScore = levelTargetFor(1);
    this.combo = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.isNewBest = false;
    this.elapsed = 0;
    this.baseSpeed = Math.min(350, Math.max(260, this.height * 0.36));
    this.speed = this.baseSpeed;
    this.hitstopTimer = 0;
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.activePowerups = { shield: false, magnet: 0, slowmo: 0 };
    this.obstacles = [];
    this.orbs = [];
    this.powerups = [];
    this.particles = [];
    this.floats = [];
    this.obstacleTimer = 0.55;
    this.orbTimer = 0.4;
    this.powerupTimer = 7;

    this.player.x = this.player.targetX = this.width / 2;
    this.player.y = this.player.targetY = this.height * 0.8;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.tilt = 0;
    this.player.trail = [];

    this.spawnBots();
    this.audio.levelUp();
    this.lastFrame = performance.now();
    this.emitSnapshot(true);
  }

  public pauseGame(): void {
    if (this.state !== GameState.PLAYING) return;
    this.state = GameState.PAUSED;
    this.emitSnapshot(true);
  }

  public resumeGame(): void {
    if (this.state !== GameState.PAUSED) return;
    this.audio.unlock();
    this.state = GameState.PLAYING;
    this.lastFrame = performance.now();
    this.emitSnapshot(true);
  }

  public returnToMenu(): void {
    this.sync.disconnect();
    this.state = GameState.MENU;
    this.emitSnapshot(true);
  }

  private spawnBots(): void {
    this.bots = [];
    if (this.gameMode !== 'bots') return;
    const chosen = BOT_POOL.slice(0, 3);
    chosen.forEach((cfg, idx) => {
      const laneX = this.width * (0.22 + idx * 0.28);
      this.bots.push({
        username: cfg.name,
        color: cfg.color,
        skill: cfg.skill,
        x: laneX,
        y: this.height * (0.72 + (idx % 2) * 0.08),
        targetX: laneX,
        vx: 0,
        tilt: 0,
        score: 0,
        alive: true,
        respawnTimer: 0,
        trail: [],
      });
    });
  }

  private triggerGameOver(): void {
    this.state = GameState.GAMEOVER;
    this.audio.crash();
    this.addShake(0.45, 14);
    this.burst(this.player.x, this.player.y, '#22d3ee', 30);
    this.burst(this.player.x, this.player.y, '#f43f5e', 22);

    const finalScore = Math.floor(this.score);
    let isBest = false;
    if (finalScore > this.highScore) {
      this.highScore = finalScore;
      SafeStorage.set('nda_highscore', this.highScore);
      isBest = true;
    }
    this.isNewBest = isBest;

    if (this.gameMode === 'room') {
      this.sync.publish(
        {
          username: this.username,
          xNorm: this.player.x / Math.max(1, this.width),
          yNorm: this.player.y / Math.max(1, this.height),
          score: finalScore,
          alive: false,
          color: this.player.color,
        },
        true,
      );
    }

    this.emitSnapshot(true);
  }

  // --- Effects & Spawners ---

  private addShake(dur: number, mag: number): void {
    this.shakeTime = Math.max(this.shakeTime, dur);
    this.shakeMag = Math.max(this.shakeMag, mag);
  }

  private burst(x: number, y: number, color: string, count = 14): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 260;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.4,
        maxLife: 0.75,
        r: 2 + Math.random() * 3.5,
        color,
      });
    }
  }

  private addFloat(x: number, y: number, text: string, color = '#fbbf24', size = 14): void {
    this.floats.push({ x, y, text, color, size, life: 0.75, maxLife: 0.75 });
  }

  private spawnObstacle(): void {
    const roll = Math.random();
    const lvlFactor = Math.min(1, (this.level - 1) / 9);
    const pad = 28;
    if (roll < 0.46) {
      const s = 34 + Math.random() * (28 + lvlFactor * 14);
      const x = pad + Math.random() * Math.max(10, this.width - pad * 2 - s);
      this.obstacles.push({
        type: 'block',
        x,
        y: -s - 20,
        w: s,
        h: s,
        color: '#f43f5e',
        nearMissed: false,
      });
    } else if (roll < 0.78) {
      const minW = Math.max(80, this.width * 0.17);
      const maxW = Math.min(280, this.width * (0.34 + lvlFactor * 0.12));
      const w = minW + Math.random() * (maxW - minW);
      const h = 16;
      const x = pad + Math.random() * Math.max(10, this.width - pad * 2 - w);
      this.obstacles.push({
        type: 'bar',
        x,
        y: -h - 20,
        w,
        h,
        color: '#ec4899',
        nearMissed: false,
      });
    } else {
      const r = 20 + Math.random() * 12;
      const x = pad + r + Math.random() * Math.max(10, this.width - (pad + r) * 2);
      this.obstacles.push({
        type: 'diamond',
        x,
        y: -r * 2 - 20,
        r,
        vx: (Math.random() - 0.5) * (60 + this.level * 8),
        rot: 0,
        rotSpd: (Math.random() > 0.5 ? 1 : -1) * (2.4 + Math.random() * 2),
        color: '#fb923c',
        nearMissed: false,
      });
    }
  }

  private spawnOrbCluster(): void {
    const count = Math.random() < 0.35 ? 3 : 1;
    const x = 40 + Math.random() * Math.max(10, this.width - 80);
    for (let i = 0; i < count; i++) {
      this.orbs.push({
        x,
        y: -30 - i * 42,
        r: 9,
        pulse: Math.random() * Math.PI * 2,
      });
    }
  }

  private spawnPowerupItem(): void {
    const types: PowerupType[] = ['shield', 'magnet', 'slowmo'];
    const type = types[Math.floor(Math.random() * types.length)];
    this.powerups.push({
      type,
      x: 44 + Math.random() * Math.max(10, this.width - 88),
      y: -36,
      r: 15,
      pulse: 0,
    });
  }

  private bumpCombo(reasonText: string, x: number, y: number, color: string): void {
    this.combo = Math.min(5, this.combo + 1);
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 4.0;
    this.addFloat(x, y, reasonText, color, 15);
  }

  private computeStandings(): StandingsEntry[] {
    const entries: StandingsEntry[] = [
      {
        name: this.username || 'Drifter',
        score: Math.floor(this.score),
        color: this.player.color,
        isSelf: true,
      },
    ];
    if (this.gameMode === 'bots') {
      for (const b of this.bots) {
        entries.push({
          name: b.username,
          score: Math.floor(b.score),
          color: b.color,
          isSelf: false,
        });
      }
    } else if (this.gameMode === 'room') {
      for (const peer of this.sync.remotePeers.values()) {
        entries.push({
          name: peer.username,
          score: Math.floor(peer.score),
          color: peer.color,
          isSelf: false,
        });
      }
    }
    entries.sort((a, b) => b.score - a.score);
    return entries.slice(0, 5);
  }

  private emitSnapshot(refreshStandings: boolean): void {
    if (refreshStandings) {
      this.cachedStandings = this.computeStandings();
    }
    const span = Math.max(1, this.levelTargetScore - this.levelStartScore);
    const levelPct = Math.max(
      0,
      Math.min(100, ((this.score - this.levelStartScore) / span) * 100),
    );
    this.onSnapshot({
      state: this.state,
      mode: this.gameMode,
      username: this.username,
      roomCode: this.roomCode,
      roomStatus: this.roomStatus,
      score: Math.floor(this.score),
      highScore: this.highScore,
      level: this.level,
      levelPct,
      combo: this.combo,
      maxCombo: this.maxCombo,
      isNewBest: this.isNewBest,
      muted: this.audio.muted,
      activePowerups: { ...this.activePowerups },
      standings: this.cachedStandings,
      levelBannerNonce: this.levelBannerNonce,
      levelBannerLevel: this.levelBannerLevel,
    });
  }

  // --- Update Loop ---

  private update(dt: number): void {
    const timeScale = this.activePowerups.slowmo > 0 ? 0.5 : 1.0;

    // Ambient starfield
    const starMult =
      this.state === GameState.PLAYING ? (this.speed / this.baseSpeed) * timeScale : 0.35;
    for (const s of this.stars) {
      s.y += s.spd * starMult * dt;
      if (s.y > this.height) {
        s.y = -4;
        s.x = Math.random() * this.width;
      }
    }
    this.gridScroll =
      (this.gridScroll +
        (this.state === GameState.PLAYING ? this.speed * timeScale : 70) * dt) %
      56;

    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.state !== GameState.PLAYING) {
      this.updateParticles(dt);
      return;
    }

    this.elapsed += dt;
    const effDt = dt * timeScale;

    this.speed = Math.min(820, this.baseSpeed + (this.level - 1) * 48 + this.elapsed * 4.5);
    this.score += this.speed * 0.032 * dt * this.combo;

    // Level progression
    if (this.score >= this.levelTargetScore) {
      this.levelStartScore = this.levelTargetScore;
      this.level += 1;
      this.levelTargetScore = levelTargetFor(this.level);
      this.audio.levelUp();
      this.levelBannerLevel = this.level;
      this.levelBannerNonce += 1;
      this.burst(this.player.x, this.player.y, '#22d3ee', 20);
    }

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    // Power-up timers
    if (this.activePowerups.magnet > 0) {
      this.activePowerups.magnet = Math.max(0, this.activePowerups.magnet - dt);
    }
    if (this.activePowerups.slowmo > 0) {
      this.activePowerups.slowmo = Math.max(0, this.activePowerups.slowmo - dt);
    }

    // Keyboard movement
    const kSpd = Math.max(520, this.width * 0.65);
    if (this.keys.left) this.player.targetX -= kSpd * dt;
    if (this.keys.right) this.player.targetX += kSpd * dt;
    if (this.keys.up) this.player.targetY -= kSpd * 0.78 * dt;
    if (this.keys.down) this.player.targetY += kSpd * 0.78 * dt;

    // Clamp to arena
    this.player.targetX = Math.max(24, Math.min(this.width - 24, this.player.targetX));
    this.player.targetY = Math.max(82, Math.min(this.height - 32, this.player.targetY));

    const prevX = this.player.x;
    this.player.x += (this.player.targetX - this.player.x) * Math.min(1, dt * 16);
    this.player.y += (this.player.targetY - this.player.y) * Math.min(1, dt * 16);
    this.player.vx = (this.player.x - prevX) / Math.max(0.001, dt);
    this.player.tilt = Math.max(-0.42, Math.min(0.42, this.player.vx * 0.00055));
    this.player.trail.push({ x: this.player.x, y: this.player.y + 16, life: 0.24 });
    if (this.player.trail.length > 20) this.player.trail.shift();
    for (const t of this.player.trail) {
      t.y += this.speed * 0.42 * effDt;
      t.life -= dt;
    }
    this.player.trail = this.player.trail.filter((t) => t.life > 0);

    // Spawners
    const spawnInterval = Math.max(0.36, 0.98 - (this.level - 1) * 0.06);
    this.obstacleTimer -= effDt;
    if (this.obstacleTimer <= 0) {
      this.spawnObstacle();
      this.obstacleTimer = spawnInterval * (0.72 + Math.random() * 0.52);
    }

    this.orbTimer -= effDt;
    if (this.orbTimer <= 0) {
      this.spawnOrbCluster();
      this.orbTimer = 1.05 + Math.random() * 0.85;
    }

    this.powerupTimer -= dt;
    if (this.powerupTimer <= 0) {
      this.spawnPowerupItem();
      this.powerupTimer = 11 + Math.random() * 6;
    }

    // Obstacles & near-miss detection
    const nearMissPad = 24;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const ob = this.obstacles[i];
      ob.y += this.speed * effDt;
      let hit = false;
      let nearMiss = false;

      if (ob.type === 'diamond') {
        ob.x += ob.vx * effDt;
        ob.rot += ob.rotSpd * effDt;
        if (ob.x < ob.r + 12 || ob.x > this.width - ob.r - 12) ob.vx *= -1;
        const dSq = (this.player.x - ob.x) ** 2 + (this.player.y - ob.y) ** 2;
        const hitR = this.player.radius - 3 + ob.r - 4;
        const nmR = hitR + nearMissPad;
        hit = dSq < hitR * hitR;
        nearMiss = !hit && dSq < nmR * nmR;
      } else {
        const dSq = circleRectDistSq(
          this.player.x,
          this.player.y,
          ob.x,
          ob.y,
          ob.w,
          ob.h,
        );
        const hitR = this.player.radius - 3;
        const nmR = hitR + nearMissPad;
        hit = dSq < hitR * hitR;
        nearMiss = !hit && dSq < nmR * nmR;
      }

      if (hit) {
        if (this.activePowerups.shield) {
          this.activePowerups.shield = false;
          this.audio.shieldBreak();
          this.addShake(0.22, 9);
          this.burst(this.player.x, this.player.y, '#22d3ee', 24);
          this.addFloat(this.player.x, this.player.y - 26, 'SHIELD SAVED!', '#22d3ee', 15);
          this.obstacles.splice(i, 1);
          continue;
        } else {
          this.triggerGameOver();
          return;
        }
      }

      if (nearMiss && !ob.nearMissed) {
        ob.nearMissed = true;
        const bonus = 40 * this.combo;
        this.score += bonus;
        this.audio.nearMiss(this.combo);
        this.hitstopTimer = 0.022;
        this.addShake(0.11, 4.5);
        this.bumpCombo(
          `NEAR MISS! +${bonus}`,
          this.player.x,
          this.player.y - 28,
          '#fbbf24',
        );
      }

      if (ob.y > this.height + 100) this.obstacles.splice(i, 1);
    }

    // Orbs
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.pulse += dt * 6;
      o.y += this.speed * 0.85 * effDt;
      if (this.activePowerups.magnet > 0) {
        const dx = this.player.x - o.x;
        const dy = this.player.y - o.y;
        const d = Math.hypot(dx, dy);
        if (d < 260 && d > 1) {
          const pull = (1 - d / 260) * 680;
          o.x += (dx / d) * pull * dt;
          o.y += (dy / d) * pull * dt;
        }
      }
      const d = Math.hypot(this.player.x - o.x, this.player.y - o.y);
      if (d < this.player.radius + o.r + 6) {
        const pts = 35 * this.combo;
        this.score += pts;
        this.comboTimer = 4.0;
        this.audio.orb(this.combo);
        this.burst(o.x, o.y, '#fbbf24', 9);
        this.addFloat(o.x, o.y - 10, `+${pts}`, '#fde047', 13);
        this.orbs.splice(i, 1);
        continue;
      }
      if (o.y > this.height + 50) this.orbs.splice(i, 1);
    }

    // Power-ups
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const p = this.powerups[i];
      p.pulse += dt * 5;
      p.y += this.speed * 0.7 * effDt;
      const d = Math.hypot(this.player.x - p.x, this.player.y - p.y);
      if (d < this.player.radius + p.r + 8) {
        this.audio.powerup();
        if (p.type === 'shield') {
          this.activePowerups.shield = true;
          this.burst(p.x, p.y, '#22d3ee', 16);
          this.addFloat(p.x, p.y - 14, 'SHIELD', '#22d3ee', 14);
        } else if (p.type === 'magnet') {
          this.activePowerups.magnet = 7;
          this.burst(p.x, p.y, '#a855f7', 16);
          this.addFloat(p.x, p.y - 14, 'MAGNET', '#c084fc', 14);
        } else {
          this.activePowerups.slowmo = 5.5;
          this.burst(p.x, p.y, '#10b981', 16);
          this.addFloat(p.x, p.y - 14, 'SLOW-MO', '#34d399', 14);
        }
        this.powerups.splice(i, 1);
        continue;
      }
      if (p.y > this.height + 50) this.powerups.splice(i, 1);
    }

    // Bots
    this.updateBots(dt, effDt);

    // Room sync broadcast
    if (this.gameMode === 'room') {
      this.sync.publish({
        username: this.username,
        xNorm: this.player.x / Math.max(1, this.width),
        yNorm: this.player.y / Math.max(1, this.height),
        score: Math.floor(this.score),
        alive: true,
        color: this.player.color,
      });
    }

    this.updateParticles(dt);

    // Throttled UI updates (smooth HUD without 60fps React re-renders)
    this.hudEmitTimer -= dt;
    this.lbUpdateTimer -= dt;
    if (this.hudEmitTimer <= 0 || this.lbUpdateTimer <= 0) {
      const refreshLb = this.lbUpdateTimer <= 0;
      if (refreshLb) this.lbUpdateTimer = 0.25;
      this.hudEmitTimer = 0.06;
      this.emitSnapshot(refreshLb);
    }
  }

  private updateBots(dt: number, effDt: number): void {
    if (this.gameMode !== 'bots') return;
    for (const bot of this.bots) {
      if (!bot.alive) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          bot.alive = true;
          bot.x = 60 + Math.random() * Math.max(40, this.width - 120);
          bot.trail = [];
        }
        continue;
      }
      bot.score += this.speed * 0.028 * dt * (0.85 + bot.skill * 0.35);

      let threat: { cx: number; hw: number } | null = null;
      let minThreatY = Infinity;
      for (const ob of this.obstacles) {
        if (ob.y > bot.y + 30) continue;
        const obCenterX = ob.type === 'diamond' ? ob.x : ob.x + ob.w / 2;
        const obHalfW = ob.type === 'diamond' ? ob.r : ob.w / 2;
        const dy = bot.y - ob.y;
        if (dy > 0 && dy < 230 && Math.abs(bot.x - obCenterX) < obHalfW + 38) {
          if (dy < minThreatY) {
            minThreatY = dy;
            threat = { cx: obCenterX, hw: obHalfW };
          }
        }
      }

      if (threat && Math.random() < bot.skill) {
        const goLeft = threat.cx > this.width / 2;
        bot.targetX = goLeft
          ? Math.max(28, threat.cx - threat.hw - 58)
          : Math.min(this.width - 28, threat.cx + threat.hw + 58);
      } else {
        let targetOrb: Orb | null = null;
        let bestDist = 260;
        for (const o of this.orbs) {
          if (o.y < bot.y && o.y > -20) {
            const d = Math.hypot(o.x - bot.x, o.y - bot.y);
            if (d < bestDist) {
              bestDist = d;
              targetOrb = o;
            }
          }
        }
        if (targetOrb) bot.targetX = targetOrb.x;
      }

      const prevX = bot.x;
      bot.x += (bot.targetX - bot.x) * Math.min(1, dt * (5.5 + bot.skill * 2));
      bot.x = Math.max(24, Math.min(this.width - 24, bot.x));
      bot.vx = (bot.x - prevX) / Math.max(0.001, dt);
      bot.tilt = Math.max(-0.35, Math.min(0.35, bot.vx * 0.0005));
      bot.trail.push({ x: bot.x, y: bot.y + 15, life: 0.18 });
      if (bot.trail.length > 10) bot.trail.shift();
      for (const t of bot.trail) {
        t.y += this.speed * 0.36 * effDt;
        t.life -= dt;
      }
      bot.trail = bot.trail.filter((t) => t.life > 0);
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.y -= 54 * dt;
      f.life -= dt;
      if (f.life <= 0) this.floats.splice(i, 1);
    }
  }

  // --- Render Loop ---

  private drawShip(
    x: number,
    y: number,
    tilt: number,
    color: string,
    label: string,
    hasShield = false,
    isSelf = false,
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);

    if (label) {
      ctx.font = isSelf
        ? "700 10px 'JetBrains Mono', monospace"
        : "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(3,4,10,0.72)';
      const tw = ctx.measureText(label).width + 10;
      ctx.beginPath();
      ctx.roundRect(-tw / 2, -40, tw, 15, 4);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillText(label, 0, -28);
    }

    ctx.rotate(tilt);

    if (hasShield) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.2;
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.shadowColor = color;
    ctx.shadowBlur = isSelf ? 20 : 12;
    ctx.fillStyle = '#090f24';
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelf ? 2.4 : 2;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(15, 14);
    ctx.lineTo(0, 7);
    ctx.lineTo(-15, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(4, 3);
    ctx.lineTo(-4, 3);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private draw(): void {
    const ctx = this.ctx;
    ctx.save();
    if (this.shakeTime > 0) {
      const mag = this.shakeMag * (this.shakeTime / 0.45);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    // Background
    ctx.fillStyle = '#03040a';
    ctx.fillRect(0, 0, this.width, this.height);

    // Animated neon grid
    ctx.strokeStyle =
      this.activePowerups.slowmo > 0
        ? 'rgba(16, 185, 129, 0.14)'
        : 'rgba(34, 211, 238, 0.08)';
    ctx.lineWidth = 1;
    const cols = Math.max(6, Math.floor(this.width / 80));
    for (let i = 0; i <= cols; i++) {
      const gx = (i / cols) * this.width;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, this.height);
      ctx.stroke();
    }
    for (let gy = this.gridScroll; gy < this.height; gy += 56) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(this.width, gy);
      ctx.stroke();
    }

    // Stars
    for (const s of this.stars) {
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Orbs
    for (const o of this.orbs) {
      ctx.save();
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r + Math.sin(o.pulse) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Power-up pickups
    for (const p of this.powerups) {
      const col =
        p.type === 'shield' ? '#22d3ee' : p.type === 'magnet' ? '#a855f7' : '#10b981';
      const lbl = p.type === 'shield' ? 'S' : p.type === 'magnet' ? 'M' : 'T';
      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = 18;
      ctx.fillStyle = 'rgba(9, 15, 36, 0.85)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + Math.sin(p.pulse) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = col;
      ctx.font = "800 13px 'JetBrains Mono', monospace";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, p.x, p.y + 1);
      ctx.restore();
    }

    // Obstacles
    for (const ob of this.obstacles) {
      ctx.save();
      ctx.shadowColor = ob.color;
      ctx.shadowBlur = 16;
      if (ob.type === 'block') {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
        ctx.strokeStyle = ob.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(ob.x, ob.y, ob.w, ob.h, 8);
        ctx.fill();
        ctx.stroke();
      } else if (ob.type === 'bar') {
        ctx.fillStyle = ob.color;
        ctx.beginPath();
        ctx.roundRect(ob.x, ob.y, ob.w, ob.h, 7);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(ob.x + 8, ob.y + ob.h / 2 - 2, ob.w - 16, 4);
      } else {
        ctx.translate(ob.x, ob.y);
        ctx.rotate(ob.rot);
        ctx.fillStyle = 'rgba(251, 146, 60, 0.24)';
        ctx.strokeStyle = ob.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(0, -ob.r);
        ctx.lineTo(ob.r, 0);
        ctx.lineTo(0, ob.r);
        ctx.lineTo(-ob.r, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // AI Bots
    if (this.gameMode === 'bots' && this.state !== GameState.MENU) {
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        for (const t of bot.trail) {
          ctx.globalAlpha = (t.life / 0.18) * 0.35;
          ctx.fillStyle = bot.color;
          ctx.beginPath();
          ctx.arc(t.x, t.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 0.88;
        this.drawShip(bot.x, bot.y, bot.tilt, bot.color, bot.username, false, false);
      }
      ctx.globalAlpha = 1;
    }

    // Remote room sync peers
    if (this.gameMode === 'room' && this.state !== GameState.MENU) {
      for (const peer of this.sync.remotePeers.values()) {
        if (!peer.alive) continue;
        const px = peer.xNorm * this.width;
        const py = peer.yNorm * this.height;
        ctx.globalAlpha = 0.9;
        this.drawShip(
          px,
          py,
          0,
          peer.color || '#c084fc',
          peer.username,
          false,
          false,
        );
      }
      ctx.globalAlpha = 1;
    }

    // Player ship
    if (this.state === GameState.PLAYING || this.state === GameState.PAUSED) {
      for (const t of this.player.trail) {
        const a = t.life / 0.24;
        ctx.fillStyle = `rgba(34, 211, 238, ${a * 0.5})`;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 3 + a * 6.5, 0, Math.PI * 2);
        ctx.fill();
      }
      this.drawShip(
        this.player.x,
        this.player.y,
        this.player.tilt,
        this.player.color,
        this.username,
        this.activePowerups.shield,
        true,
      );
    }

    // Particles
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating texts
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of this.floats) {
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.font = `800 ${f.size}px 'JetBrains Mono', monospace`;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  private loop = (now: number): void => {
    if (!this.lastFrame) this.lastFrame = now;
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.update(dt);
    this.draw();
    this.rafId = window.requestAnimationFrame(this.loop);
  };
}
