import { useEffect, useRef, useState } from 'react';
import { Pause, Trophy, Volume2, VolumeX } from 'lucide-react';
import { NeonDriftEngine } from './game/engine';
import { GameMode, GameState, HudSnapshot, StandingsEntry } from './game/types';

const INITIAL_SNAPSHOT: HudSnapshot = {
  state: GameState.MENU,
  mode: 'bots',
  username: 'Drifter',
  roomCode: 'DRIFT1',
  roomStatus: 'Multi-tab sync',
  score: 0,
  highScore: 0,
  level: 1,
  levelPct: 0,
  combo: 1,
  maxCombo: 1,
  isNewBest: false,
  muted: false,
  activePowerups: { shield: false, magnet: 0, slowmo: 0 },
  standings: [],
  levelBannerNonce: 0,
  levelBannerLevel: 1,
};

function StandingsRows({ entries }: { entries: StandingsEntry[] }) {
  return (
    <>
      {entries.map((entry, idx) => (
        <div
          key={`${entry.name}-${idx}`}
          className={`flex items-center justify-between gap-2 ${
            entry.isSelf ? 'text-cyan-300 font-bold' : 'text-slate-300'
          }`}
        >
          <span className="truncate">
            <span className="text-slate-500 mr-1">{idx + 1}.</span>
            <span
              className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle"
              style={{ background: entry.color }}
            />
            {entry.name}
          </span>
          <span className="text-slate-100">{entry.score}</span>
        </div>
      ))}
    </>
  );
}

const MODE_OPTIONS: {
  id: GameMode;
  title: string;
  titleClass: string;
  subtitle: string;
}[] = [
  { id: 'solo', title: 'Solo', titleClass: 'text-white', subtitle: 'Offline levels' },
  { id: 'bots', title: 'Vs Bots', titleClass: 'text-cyan-300', subtitle: '3 AI Rivals' },
  { id: 'room', title: 'Room Sync', titleClass: 'text-fuchsia-300', subtitle: 'Beta / Tabs' },
];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<NeonDriftEngine | null>(null);
  const [snap, setSnap] = useState<HudSnapshot>(INITIAL_SNAPSHOT);
  const [lbVisibleMobile, setLbVisibleMobile] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new NeonDriftEngine(canvas, (next) => {
      setSnap(next);
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const showLb = snap.mode !== 'solo';
  const lbTitle =
    snap.mode === 'room' ? 'Room Sync' : snap.mode === 'bots' ? 'Live Rivals' : 'Solo';

  const handleStart = () => {
    setLbVisibleMobile(false);
    engineRef.current?.startRun();
  };

  return (
    <div className="arena-root">
      <canvas ref={canvasRef} className="arena-canvas" />

      {/* Level Up Celebratory Banner */}
      {snap.levelBannerNonce > 0 && (
        <div key={snap.levelBannerNonce} className="level-banner show text-center">
          <div className="hud-pill px-6 py-3 rounded-2xl border border-cyan-400/60 shadow-[0_0_32px_rgba(34,211,238,0.45)]">
            <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-300">
              Level Up
            </div>
            <div className="text-3xl sm:text-4xl font-black text-white font-mono-tech">
              LVL {snap.levelBannerLevel}
            </div>
          </div>
        </div>
      )}

      {/* Top HUD */}
      {snap.state !== GameState.MENU && (
        <div className="hud-safe absolute top-0 left-0 right-0 flex items-start justify-between gap-2 pointer-events-none z-10">
          {/* Left: Score, Level Bar, Combo */}
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center gap-2">
              <div className="hud-pill rounded-xl px-2.5 py-1 flex items-center gap-2">
                <span className="text-xs font-black font-mono-tech text-cyan-300">
                  LVL {snap.level}
                </span>
                <div className="w-16 sm:w-24 h-2 rounded-full bg-slate-800/90 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 transition-[width] duration-150"
                    style={{ width: `${snap.levelPct}%` }}
                  />
                </div>
              </div>
              <div className="hud-pill rounded-xl px-2.5 py-1 text-xs font-black font-mono-tech text-amber-300 border-amber-400/30">
                x{snap.combo}
              </div>
            </div>

            <div className="flex items-baseline gap-2.5 pl-1">
              <div className="text-2xl sm:text-3xl font-black font-mono-tech text-white drop-shadow-[0_0_12px_rgba(34,211,238,0.6)] leading-none">
                {snap.score}
              </div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 font-mono-tech">
                BEST {Math.max(snap.highScore, snap.score)}
              </div>
            </div>

            {/* Active Power-up Pills */}
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {snap.activePowerups.shield && (
                <span className="hud-pill px-2 py-0.5 rounded-full text-[10px] font-bold text-cyan-300 border-cyan-400/40">
                  SHIELD
                </span>
              )}
              {snap.activePowerups.magnet > 0 && (
                <span className="hud-pill px-2 py-0.5 rounded-full text-[10px] font-bold text-fuchsia-300 border-fuchsia-400/40">
                  MAG {snap.activePowerups.magnet.toFixed(1)}s
                </span>
              )}
              {snap.activePowerups.slowmo > 0 && (
                <span className="hud-pill px-2 py-0.5 rounded-full text-[10px] font-bold text-emerald-300 border-emerald-400/40">
                  SLOW {snap.activePowerups.slowmo.toFixed(1)}s
                </span>
              )}
            </div>
          </div>

          {/* Right: Compact Controls + Mini Leaderboard */}
          <div className="flex flex-col items-end gap-2 pointer-events-auto">
            <div className="flex items-center gap-1.5">
              {showLb && (
                <button
                  type="button"
                  onClick={() => setLbVisibleMobile((v) => !v)}
                  className="hud-pill icon-action text-slate-200 sm:hidden"
                  aria-label="Toggle Leaderboard"
                  title="Leaderboard"
                >
                  <Trophy className="w-[18px] h-[18px]" strokeWidth={2.2} />
                </button>
              )}
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                className="hud-pill icon-action text-slate-200"
                aria-label="Toggle Sound"
                title="Sound"
              >
                {snap.muted ? (
                  <VolumeX className="w-[18px] h-[18px]" strokeWidth={2.2} />
                ) : (
                  <Volume2 className="w-[18px] h-[18px]" strokeWidth={2.2} />
                )}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="hud-pill icon-action text-slate-200"
                aria-label="Pause"
                title="Pause"
              >
                <Pause className="w-[17px] h-[17px] fill-current" />
              </button>
            </div>

            {showLb && (
              <div
                className={`hud-pill rounded-xl px-2.5 py-2 w-40 sm:w-48 text-[11px] pointer-events-none ${
                  lbVisibleMobile ? 'block' : 'hidden sm:block'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">
                  <span>{lbTitle}</span>
                  {snap.mode === 'room' && (
                    <span className="text-cyan-400 font-mono-tech">#{snap.roomCode}</span>
                  )}
                </div>
                <div className="flex flex-col gap-1 font-mono-tech">
                  <StandingsRows entries={snap.standings} />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* START OVERLAY */}
      {snap.state === GameState.MENU && (
        <div className="overlay-backdrop absolute inset-0 flex items-center justify-center p-4 z-20 overflow-y-auto">
          <div className="glass-card animate-pop w-full max-w-md rounded-3xl p-6 sm:p-7 flex flex-col gap-4">
            <div className="text-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300 mb-2">
                Arcade Multiplayer Ready
              </div>
              <h1 className="neon-title text-3xl sm:text-4xl font-black uppercase tracking-wider leading-tight">
                Neon Drift Arena
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Chain near-misses, dodge neon hazards, clear levels, and top the arena.
              </p>
            </div>

            {/* Username */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="usernameInput"
                className="text-[11px] font-bold uppercase tracking-wider text-slate-300"
              >
                Pilot Username
              </label>
              <input
                id="usernameInput"
                type="text"
                maxLength={14}
                placeholder="Drifter"
                value={snap.username}
                onChange={(e) => engineRef.current?.setUsername(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleStart();
                }}
                className="neon-input w-full rounded-xl px-3.5 py-2.5 text-sm font-bold font-mono-tech"
              />
            </div>

            {/* Mode Selector */}
            <div className="flex flex-col gap-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Select Mode
              </div>
              <div className="grid grid-cols-3 gap-2">
                {MODE_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => engineRef.current?.setMode(m.id)}
                    className={`mode-btn rounded-xl p-2.5 text-left cursor-pointer ${
                      snap.mode === m.id ? 'active' : ''
                    }`}
                  >
                    <div className={`text-xs font-extrabold ${m.titleClass}`}>{m.title}</div>
                    <div className="text-[10px] text-slate-400 leading-tight mt-0.5">
                      {m.subtitle}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Room Sync Controls */}
            {snap.mode === 'room' && (
              <div className="flex flex-col gap-2 p-3 rounded-xl bg-slate-900/70 border border-fuchsia-500/30">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-fuchsia-300">
                    Room Code
                  </span>
                  <span className="text-[10px] font-mono-tech text-slate-400">
                    {snap.roomStatus}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    id="roomCodeInput"
                    type="text"
                    maxLength={10}
                    placeholder="DRIFT1"
                    value={snap.roomCode}
                    onChange={(e) => engineRef.current?.setRoomCode(e.target.value)}
                    className="neon-input flex-1 rounded-lg px-3 py-2 text-xs font-bold font-mono-tech uppercase"
                  />
                  <button
                    type="button"
                    onClick={() => engineRef.current?.joinRoom()}
                    className="px-3 py-2 rounded-lg bg-fuchsia-500/20 border border-fuchsia-400/50 text-fuchsia-200 text-xs font-bold uppercase tracking-wider hover:bg-fuchsia-500/30 cursor-pointer"
                  >
                    Join
                  </button>
                </div>
              </div>
            )}

            {/* Stats Row */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-slate-900/75 border border-slate-700/50 p-2.5 text-center">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Personal Best
                </div>
                <div className="text-lg font-black font-mono-tech text-amber-300">
                  {snap.highScore}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/75 border border-slate-700/50 p-2.5 text-center">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Controls
                </div>
                <div className="text-[11px] font-bold text-cyan-200 mt-1">
                  Touch / Mouse / WASD
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStart}
              className="btn-glow w-full py-3.5 rounded-2xl text-sm sm:text-base font-black uppercase tracking-[0.14em] text-slate-950 cursor-pointer"
            >
              Launch Arena
            </button>
          </div>
        </div>
      )}

      {/* PAUSE OVERLAY */}
      {snap.state === GameState.PAUSED && (
        <div className="overlay-backdrop absolute inset-0 flex items-center justify-center p-4 z-20">
          <div className="glass-card animate-pop w-full max-w-xs rounded-3xl p-6 flex flex-col gap-3 text-center">
            <h2 className="text-2xl font-black uppercase tracking-wider text-cyan-300">
              Paused
            </h2>
            <p className="text-xs text-slate-400">Systems holding position.</p>
            <button
              type="button"
              onClick={() => engineRef.current?.resumeGame()}
              className="btn-glow w-full py-3 rounded-xl text-sm font-black uppercase tracking-wider text-slate-950 cursor-pointer"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={handleStart}
              className="w-full py-2.5 rounded-xl bg-slate-800/80 border border-slate-600/40 text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-slate-700/80 cursor-pointer"
            >
              Restart Run
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.returnToMenu()}
              className="w-full py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-white cursor-pointer"
            >
              Main Menu
            </button>
          </div>
        </div>
      )}

      {/* GAME OVER OVERLAY */}
      {snap.state === GameState.GAMEOVER && (
        <div className="overlay-backdrop absolute inset-0 flex items-center justify-center p-4 z-20">
          <div className="glass-card animate-pop w-full max-w-sm rounded-3xl p-6 flex flex-col gap-4 text-center">
            <div>
              {snap.isNewBest && (
                <div className="inline-block px-3 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/50 text-amber-300 text-[10px] font-black uppercase tracking-widest mb-1.5">
                  New Personal Best!
                </div>
              )}
              <h2 className="text-3xl font-black uppercase tracking-wider text-rose-400 drop-shadow-[0_0_16px_rgba(244,63,94,0.45)]">
                Crashed
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/50 p-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Score
                </div>
                <div className="text-xl font-black font-mono-tech text-white">
                  {snap.score}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/50 p-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Best
                </div>
                <div className="text-xl font-black font-mono-tech text-amber-300">
                  {snap.highScore}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/50 p-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Level Reached
                </div>
                <div className="text-lg font-black font-mono-tech text-cyan-300">
                  {snap.level}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/50 p-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Max Combo
                </div>
                <div className="text-lg font-black font-mono-tech text-fuchsia-300">
                  x{snap.maxCombo}
                </div>
              </div>
            </div>

            {/* Final Leaderboard */}
            <div className="rounded-xl bg-slate-900/70 border border-slate-700/50 p-3 text-left">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">
                Arena Standings
              </div>
              <div className="flex flex-col gap-1 text-xs font-mono-tech">
                <StandingsRows entries={snap.standings} />
              </div>
            </div>

            <button
              type="button"
              onClick={handleStart}
              className="btn-glow w-full py-3.5 rounded-2xl text-sm font-black uppercase tracking-[0.14em] text-slate-950 cursor-pointer"
            >
              Instant Retry
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.returnToMenu()}
              className="w-full py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-white cursor-pointer"
            >
              Change Mode / Username
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
