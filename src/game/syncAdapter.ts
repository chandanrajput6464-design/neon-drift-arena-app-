import { RemotePeer } from './types';

interface SyncPublishPayload {
  username: string;
  xNorm: number;
  yNorm: number;
  score: number;
  alive: boolean;
  color: string;
}

interface SyncMessage extends Partial<SyncPublishPayload> {
  type?: 'state' | 'leave';
  peerId?: string;
}

export class NeonSyncAdapter {
  private channel: BroadcastChannel | null = null;
  public roomCode = '';
  public readonly peerId = 'p_' + Math.random().toString(36).slice(2, 10);
  public readonly remotePeers = new Map<string, RemotePeer>();
  private lastBroadcast = 0;

  public sanitizeRoomCode(raw: string): string {
    return (
      (raw || 'DRIFT1')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 10) || 'DRIFT1'
    );
  }

  public connect(rawCode: string, onStatus?: (status: string) => void): string {
    this.disconnect();
    this.roomCode = this.sanitizeRoomCode(rawCode);
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('neon_drift_room_' + this.roomCode);
      this.channel.onmessage = (ev: MessageEvent<SyncMessage>) => {
        const data = ev.data;
        if (!data || !data.peerId || data.peerId === this.peerId) return;
        if (data.type === 'state') {
          this.remotePeers.set(data.peerId, {
            peerId: data.peerId,
            username: String(data.username || 'Rival').slice(0, 14),
            xNorm: Number(data.xNorm) || 0.5,
            yNorm: Number(data.yNorm) || 0.8,
            score: Number(data.score) || 0,
            alive: Boolean(data.alive),
            color: data.color || '#c084fc',
            updatedAt: Date.now(),
          });
        } else if (data.type === 'leave') {
          this.remotePeers.delete(data.peerId);
        }
      };
      onStatus?.(`Room ${this.roomCode} active`);
    } else {
      onStatus?.('BroadcastChannel unavailable');
    }
    return this.roomCode;
  }

  public publish(payload: SyncPublishPayload, force = false): void {
    const now = performance.now();
    if (!force && now - this.lastBroadcast < 50) return; // ~20Hz sync
    this.lastBroadcast = now;
    if (this.channel) {
      try {
        this.channel.postMessage({
          type: 'state',
          peerId: this.peerId,
          ...payload,
        });
      } catch {
        // Ignore postMessage failures
      }
    }
    const cutoff = Date.now() - 4000;
    for (const [id, peer] of this.remotePeers.entries()) {
      if (peer.updatedAt < cutoff) {
        this.remotePeers.delete(id);
      }
    }
  }

  public disconnect(): void {
    if (this.channel) {
      try {
        this.channel.postMessage({ type: 'leave', peerId: this.peerId });
        this.channel.close();
      } catch {
        // Ignore close errors
      }
      this.channel = null;
    }
    this.remotePeers.clear();
  }
}
