import AgoraRTC, {
  type IAgoraRTCClient,
  type IAgoraRTCRemoteUser,
  type IBufferSourceAudioTrack,
  type ILocalAudioTrack,
  type IMicrophoneAudioTrack,
} from 'agora-rtc-sdk-ng';

// Show warnings and errors so issues surface cleanly
AgoraRTC.setLogLevel(2);

export interface AgoraVoiceCallbacks {
  onPeerLevels: (levels: Record<string, number>) => void;
  onPeerStates: (states: Record<string, RTCPeerConnectionState>) => void;
  onAutoplayBlocked?: () => void;
  onError?: (message: string) => void;
}

/**
 * Agora Voice Engine (SFU over SD-RTN, mode: 'rtc'):
 * - Instant join for BOTH signed-in members and unauthenticated guests (zero role-switch bugs!)
 * - Listeners receive audio with zero mic permission prompt
 * - Speakers publish ONE single low-bandwidth mono track (speech_low_quality = 24 kbps)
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
    this.channel = params.roomId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
    this.myUid = params.myUid.slice(0, 64);
    this.callbacks = params.callbacks;
  }

  start(): void {
    if (this.client || this.disposed) return;

    const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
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
      } catch (err) {
        this.callbacks.onError?.(`تعذر تشغيل صوت عضو: ${err instanceof Error ? err.message : String(err)}`);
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
      await client.join(this.appId, this.channel, null, this.myUid);
      this.joined = true;
      client.enableAudioVolumeIndicator();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/dynamic use static key|token/i.test(msg)) {
        this.callbacks.onError?.(
          'مشروع Agora يتطلب Token (App Certificate مفعّل). عطّل Certificate في لوحة Agora أو أضف Token.',
        );
      } else {
        this.callbacks.onError?.(`تعذر الاتصال بخادم الصوت Agora: ${msg}`);
      }
    }
  }

  syncPeers(_activePeerUids: string[]): void {
    // SFU manages subscriptions automatically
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

    // Wait briefly if join is still finishing
    if (!this.joined) {
      for (let i = 0; i < 30 && !this.joined && !this.disposed; i++) {
        await new Promise((r) => window.setTimeout(r, 150));
      }
      if (!this.joined || this.disposed) return;
    }

    if (this.currentRawTrackId === rawTrack.id && this.localTrack) {
      await this.localTrack.setMuted(muted).catch(() => {});
      return;
    }

    await this.unpublishLocal();

    try {
      rawTrack.enabled = true;
      const customTrack = AgoraRTC.createCustomAudioTrack({
        mediaStreamTrack: rawTrack,
        encoderConfig: 'speech_low_quality',
      });
      this.localTrack = customTrack;
      this.currentRawTrackId = rawTrack.id;
      await client.publish([customTrack]);
      if (muted) {
        await customTrack.setMuted(true).catch(() => {});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.callbacks.onError?.(`تعذر بث صوت الميكروفون عبر Agora: ${msg}`);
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
  }

  setLocalMuted(muted: boolean): void {
    this.localMuted = muted;
    if (this.localTrack) {
      void this.localTrack.setMuted(muted).catch(() => {});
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
