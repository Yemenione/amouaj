import AgoraRTC, {
  type IAgoraRTCClient,
  type IAgoraRTCRemoteUser,
  type IBufferSourceAudioTrack,
  type ILocalAudioTrack,
  type IMicrophoneAudioTrack,
} from 'agora-rtc-sdk-ng';

// Silence verbose SDK console spam in production
AgoraRTC.setLogLevel(3);

export interface AgoraVoiceCallbacks {
  onPeerLevels: (levels: Record<string, number>) => void;
  onPeerStates: (states: Record<string, RTCPeerConnectionState>) => void;
  onAutoplayBlocked?: () => void;
}

/**
 * Agora Voice Engine (SFU over SD-RTN):
 * - Drop-in replacement for RoomVoiceMesh matching its exact API
 * - Ultra-low bandwidth mono speech optimized for weak 3G/Yemen networks
 * - Guests & listeners join as 'audience' instantly (no mic permission needed!)
 * - Seated speakers switch to 'host' and publish ONE single upstream track
 */
export class AgoraVoiceEngine {
  private appId: string;
  private channel: string;
  private myUid: string;
  private callbacks: AgoraVoiceCallbacks;

  private client: IAgoraRTCClient | null = null;
  private localTrack: ILocalAudioTrack | IMicrophoneAudioTrack | IBufferSourceAudioTrack | null = null;
  private currentRawTrackId: string | null = null;
  private remoteUsers = new Map<string, IAgoraRTCRemoteUser>();
  private mutedPeers = new Set<string>();
  private speakerVolume = 85;
  private localMuted = false;
  private role: 'audience' | 'host' = 'audience';
  private joined = false;
  private disposed = false;
  private peerLevels: Record<string, number> = {};
  private peerStates: Record<string, RTCPeerConnectionState> = {};

  constructor(params: {
    appId: string;
    roomId: string;
    myUid: string;
    myName: string;
    callbacks: AgoraVoiceCallbacks;
  }) {
    this.appId = params.appId;
    // Agora channel names allow [a-zA-Z0-9_-] up to 64 chars
    this.channel = params.roomId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
    this.myUid = params.myUid.slice(0, 64);
    this.callbacks = params.callbacks;
  }

  start(): void {
    if (this.client || this.disposed) return;

    const client = AgoraRTC.createClient({ mode: 'live', codec: 'vp8' });
    this.client = client;

    AgoraRTC.onAutoplayFailed = () => {
      if (!this.disposed) this.callbacks.onAutoplayBlocked?.();
    };

    client.on('user-published', async (user, mediaType) => {
      if (this.disposed || mediaType !== 'audio') return;
      try {
        await client.subscribe(user, mediaType);
        const uidStr = String(user.uid);
        this.remoteUsers.set(uidStr, user);
        this.peerStates[uidStr] = 'connected';
        this.callbacks.onPeerStates({ ...this.peerStates });
        const track = user.audioTrack;
        if (track) {
          track.setVolume(this.mutedPeers.has(uidStr) ? 0 : this.speakerVolume);
          track.play();
        }
      } catch {
        // transient subscribe error — Agora retries on next publish
      }
    });

    client.on('user-unpublished', (user, mediaType) => {
      if (this.disposed || mediaType !== 'audio') return;
      const uidStr = String(user.uid);
      this.peerLevels[uidStr] = 0;
      this.callbacks.onPeerLevels({ ...this.peerLevels });
    });

    client.on('user-left', (user) => {
      if (this.disposed) return;
      const uidStr = String(user.uid);
      this.remoteUsers.delete(uidStr);
      delete this.peerStates[uidStr];
      delete this.peerLevels[uidStr];
      this.callbacks.onPeerStates({ ...this.peerStates });
      this.callbacks.onPeerLevels({ ...this.peerLevels });
    });

    client.on('volume-indicator', (volumes) => {
      if (this.disposed) return;
      let changed = false;
      volumes.forEach((v) => {
        const uidStr = String(v.uid);
        if (uidStr === this.myUid) return;
        const level = v.level < 8 ? 0 : Math.min(100, Math.round(v.level * 1.15));
        const prev = this.peerLevels[uidStr] ?? 0;
        if (Math.abs(level - prev) >= 8 || (level === 0 && prev !== 0)) {
          this.peerLevels[uidStr] = this.mutedPeers.has(uidStr) ? 0 : level;
          changed = true;
        }
      });
      if (changed) {
        this.callbacks.onPeerLevels({ ...this.peerLevels });
      }
    });

    void this.joinChannel(client);
  }

  private async joinChannel(client: IAgoraRTCClient): Promise<void> {
    try {
      await client.setClientRole('audience');
      this.role = 'audience';
      await client.join(this.appId, this.channel, null, this.myUid);
      this.joined = true;
      client.enableAudioVolumeIndicator();
    } catch {
      // handled gracefully; room chat still works
    }
  }

  // Agora manages peer subscriptions automatically over SD-RTN
  syncPeers(_activePeerUids: string[]): void {
    // no-op for SFU architecture
  }

  async attachLocalStream(stream: MediaStream | null, muted = false): Promise<void> {
    this.localMuted = muted;
    const client = this.client;
    if (!client || this.disposed) return;

    if (!stream) {
      await this.unpublishLocal();
      return;
    }

    const rawTrack = stream.getAudioTracks()[0];
    if (!rawTrack) return;

    // Wait briefly if join is still completing
    if (!this.joined) {
      for (let i = 0; i < 20 && !this.joined && !this.disposed; i++) {
        await new Promise((r) => window.setTimeout(r, 150));
      }
      if (!this.joined || this.disposed) return;
    }

    if (this.currentRawTrackId === rawTrack.id && this.localTrack) {
      await this.localTrack.setEnabled(!muted).catch(() => {});
      return;
    }

    await this.unpublishLocal();

    try {
      if (this.role !== 'host') {
        await client.setClientRole('host');
        this.role = 'host';
      }
      const customTrack = AgoraRTC.createCustomAudioTrack({
        mediaStreamTrack: rawTrack,
        encoderConfig: 'speech_low_quality',
      });
      this.localTrack = customTrack;
      this.currentRawTrackId = rawTrack.id;
      await customTrack.setEnabled(!muted);
      if (!muted) {
        await client.publish([customTrack]);
      } else {
        // Still publish track muted so unmuting is instant with zero renegotiation delay
        await client.publish([customTrack]);
      }
    } catch {
      // ignore transient publish race
    }
  }

  private async unpublishLocal(): Promise<void> {
    const client = this.client;
    const track = this.localTrack;
    this.localTrack = null;
    this.currentRawTrackId = null;
    if (track && client) {
      try {
        await client.unpublish([track]);
      } catch {
        // ignore
      }
      try {
        track.stop();
        track.close();
      } catch {
        // ignore
      }
    }
    if (client && this.role === 'host' && this.joined && !this.disposed) {
      try {
        await client.setClientRole('audience');
        this.role = 'audience';
      } catch {
        // ignore
      }
    }
  }

  setLocalMuted(muted: boolean): void {
    this.localMuted = muted;
    if (this.localTrack) {
      void this.localTrack.setEnabled(!muted).catch(() => {});
    }
  }

  setSpeakerVolume(volume0to100: number): void {
    this.speakerVolume = Math.max(0, Math.min(100, Math.round(volume0to100)));
    this.remoteUsers.forEach((user, uidStr) => {
      if (user.audioTrack) {
        user.audioTrack.setVolume(this.mutedPeers.has(uidStr) ? 0 : this.speakerVolume);
      }
    });
  }

  setPeerMuted(peerUid: string, muted: boolean): void {
    if (muted) this.mutedPeers.add(peerUid);
    else this.mutedPeers.delete(peerUid);
    const user = this.remoteUsers.get(peerUid);
    if (user?.audioTrack) {
      user.audioTrack.setVolume(muted ? 0 : this.speakerVolume);
    }
    if (muted) {
      this.peerLevels[peerUid] = 0;
      this.callbacks.onPeerLevels({ ...this.peerLevels });
    }
  }

  unlockAudio(): void {
    this.remoteUsers.forEach((user, uidStr) => {
      if (user.audioTrack) {
        try {
          user.audioTrack.setVolume(this.mutedPeers.has(uidStr) ? 0 : this.speakerVolume);
          user.audioTrack.play();
        } catch {
          // ignore
        }
      }
    });
  }

  dispose(): void {
    this.disposed = true;
    const client = this.client;
    this.client = null;
    const track = this.localTrack;
    this.localTrack = null;
    this.currentRawTrackId = null;

    if (track) {
      try {
        track.stop();
        track.close();
      } catch {
        // ignore
      }
    }

    this.remoteUsers.clear();
    if (client && this.joined) {
      this.joined = false;
      void client.leave().catch(() => {});
    }
  }
}
