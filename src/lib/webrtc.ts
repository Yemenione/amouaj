import {
  collection,
  db,
  deleteDoc,
  doc,
  getDocs,
  handleFirestoreError,
  limit,
  onSnapshot,
  query,
  safeId,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from './db';
import {
  CallConnectionState,
  IceCandidateDoc,
  OperationType,
  RoomPeerSignal,
  SdpPayload,
  VoiceCallDoc,
} from '../types';

/**
 * Centralized ICE configuration.
 * Uses public Google STUN servers for zero-key peer-to-peer NAT traversal.
 * To support symmetric NATs in production, add TURN credentials here.
 */
function buildTurnIceServers(): RTCIceServer[] {
  const rawUrl = String(import.meta.env.VITE_TURN_URL || '').trim();
  const username = String(import.meta.env.VITE_TURN_USERNAME || '').trim() || undefined;
  const credential = String(import.meta.env.VITE_TURN_CREDENTIAL || '').trim() || undefined;

  if (rawUrl) {
    // Expand Metered.ca relay host into ALL 4 reliable ports (UDP 80, TCP 80, UDP 443, TLS 443)
    const hostMatch = rawUrl.match(/^(?:turns?:)?([^:/?]+)/i);
    const host = hostMatch ? hostMatch[1] : '';
    if (host.includes('metered.ca')) {
      return [
        { urls: 'stun:stun.relay.metered.ca:80' },
        { urls: `turn:${host}:80`, username, credential },
        { urls: `turn:${host}:80?transport=tcp`, username, credential },
        { urls: `turn:${host}:443`, username, credential },
        { urls: `turns:${host}:443?transport=tcp`, username, credential },
      ];
    }
    return [{ urls: rawUrl, username, credential }];
  }

  return [
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turns:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ];
}

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  ...buildTurnIceServers(),
];

export const RTC_CONFIG: RTCConfiguration = {
  iceServers: ICE_SERVERS,
  iceCandidatePoolSize: 6,
};

/**
 * Tune Opus SDP for ultra-low bandwidth & unstable/3G networks (e.g., Yemen):
 * - 16 kbps mono (~0.12 MB/min, ~5x less data than default stereo)
 * - usedtx=1 (sends ~0 bytes during silence)
 * - useinbandfec=1 (Forward Error Correction recovers dropped packets smoothly)
 */
function optimizeOpusSdp(sdp: string): string {
  if (!sdp) return sdp;
  const opusMatch = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000\/2/i);
  if (!opusMatch) return sdp;
  const pt = opusMatch[1];
  const params = 'minptime=20;useinbandfec=1;usedtx=1;stereo=0;sprop-stereo=0;maxaveragebitrate=16000;maxplaybackrate=16000;cbr=0';
  const fmtpRegex = new RegExp(`a=fmtp:${pt}\\s+([^\\r\\n]+)`, 'i');
  if (fmtpRegex.test(sdp)) {
    return sdp.replace(fmtpRegex, `a=fmtp:${pt} ${params}`);
  }
  return sdp.replace(
    new RegExp(`(a=rtpmap:${pt}\\s+opus\\/48000\\/2\\r?\\n)`, 'i'),
    `$1a=fmtp:${pt} ${params}\r\n`,
  );
}

function sanitizeCandidate(candidate: RTCIceCandidate): Record<string, unknown> {
  const json = candidate.toJSON();
  const clean: Record<string, unknown> = {};
  if (typeof json.candidate === 'string') clean.candidate = json.candidate;
  if (typeof json.sdpMid === 'string') clean.sdpMid = json.sdpMid;
  if (typeof json.sdpMLineIndex === 'number') clean.sdpMLineIndex = json.sdpMLineIndex;
  if (typeof json.usernameFragment === 'string') clean.usernameFragment = json.usernameFragment;
  return clean;
}

let singletonAnalyserCtx: AudioContext | null = null;

function getSharedAnalyserContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!singletonAnalyserCtx || singletonAnalyserCtx.state === 'closed') {
    singletonAnalyserCtx = new Ctx();
  }
  if (singletonAnalyserCtx.state === 'suspended') {
    void singletonAnalyserCtx.resume().catch(() => {});
  }
  return singletonAnalyserCtx;
}

export function createAudioLevelMonitor(
  stream: MediaStream,
  onLevel: (level0to100: number) => void,
): () => void {
  const ctx = getSharedAnalyserContext();
  if (!ctx) return () => {};

  let stopped = false;
  let timerId = 0;
  let lastLevel = -1;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;

  try {
    source = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    const sample = () => {
      if (stopped || !analyser) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);
      const raw = Math.min(100, Math.round(rms * 340));
      const level = raw < 9 ? 0 : raw;
      if (lastLevel < 0 || Math.abs(level - lastLevel) >= 8 || (level === 0 && lastLevel !== 0)) {
        lastLevel = level;
        onLevel(level);
      }
    };
    sample();
    timerId = window.setInterval(sample, 280);
  } catch {
    onLevel(0);
  }

  return () => {
    stopped = true;
    if (timerId) window.clearInterval(timerId);
    try {
      source?.disconnect();
      analyser?.disconnect();
    } catch {
      // ignore disconnect errors (keep shared AudioContext alive for other peers!)
    }
    onLevel(0);
  };
}

function makeAudioElement(
  stream: MediaStream,
  volume: number,
  muted: boolean,
  onBlocked?: () => void,
): HTMLAudioElement {
  const audio = document.createElement('audio');
  audio.autoplay = true;
  audio.setAttribute('playsinline', 'true');
  audio.style.display = 'none';
  audio.srcObject = stream;
  audio.volume = Math.max(0, Math.min(1, volume));
  audio.muted = muted;
  // Append to DOM so iOS Safari & Android Chrome always play remote WebRTC audio reliably
  if (typeof document !== 'undefined' && document.body && !audio.parentNode) {
    document.body.appendChild(audio);
  }
  if (typeof document !== 'undefined' && document.body) {
    document.body.appendChild(audio);
  }
  void audio.play().catch(() => {
    onBlocked?.();
  });
  return audio;
}

function removeAudioElement(audio: HTMLAudioElement | null): void {
  if (!audio) return;
  try {
    audio.pause();
    audio.srcObject = null;
    audio.remove();
  } catch {
    // ignore cleanup error
  }
}

async function captureMicStream(deviceId?: string): Promise<MediaStream> {
  const baseAudio: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
  if (deviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: { ...baseAudio, deviceId: { exact: deviceId } },
        video: false,
      });
    } catch {
      // Fallback to default device if saved device was unplugged
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio: baseAudio, video: false });
}

function mapPeerStateToCallState(state: RTCPeerConnectionState): CallConnectionState | null {
  switch (state) {
    case 'new':
    case 'connecting':
      return 'connecting';
    case 'connected':
      return 'connected';
    case 'disconnected':
      return 'reconnecting';
    case 'failed':
    case 'closed':
      return 'ended';
    default:
      return null;
  }
}

export interface DirectCallCallbacks {
  onStateChange: (state: CallConnectionState) => void;
  onLocalLevel: (level: number) => void;
  onRemoteLevel: (level: number) => void;
  onError: (message: string) => void;
  onRemoteEnded: (status: VoiceCallDoc['status']) => void;
}

export class DirectCallController {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private remoteAudio: HTMLAudioElement | null = null;
  private stopLocalMeter: (() => void) | null = null;
  private stopRemoteMeter: (() => void) | null = null;
  private unsubCall: Unsubscribe | null = null;
  private unsubCandidates: Unsubscribe | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private remoteDescriptionReady = false;
  private seenCandidateIds = new Set<string>();
  private callId: string | null = null;
  private disposed = false;
  private muted = false;
  private speakerVolume = 0.85;
  private callbacks: DirectCallCallbacks;

  constructor(callbacks: DirectCallCallbacks) {
    this.callbacks = callbacks;
  }

  private async setupPeer(callId: string, myUid: string, deviceId?: string): Promise<RTCPeerConnection> {
    this.callId = callId;
    this.disposed = false;
    this.remoteDescriptionReady = false;
    this.pendingCandidates = [];
    this.seenCandidateIds.clear();

    const stream = await captureMicStream(deviceId);
    this.localStream = stream;
    this.localStream.getAudioTracks().forEach((t) => {
      t.enabled = !this.muted;
    });
    this.stopLocalMeter = createAudioLevelMonitor(stream, (lvl) => {
      if (this.muted) this.callbacks.onLocalLevel(0);
      else this.callbacks.onLocalLevel(lvl);
    });

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc = pc;

    stream.getTracks().forEach((track) => {
      pc.addTrack(track, stream);
    });

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.disposed || !this.callId) return;
      const candId = safeId('ice');
      const candPath = `calls/${this.callId}/candidates`;
      void setDoc(doc(db, candPath, candId), {
        id: candId,
        fromUid: myUid,
        candidate: sanitizeCandidate(event.candidate),
        createdAt: serverTimestamp(),
      }).catch(() => {
        // non-fatal trickle failure
      });
    };

    pc.ontrack = (event) => {
      const incomingStream = event.streams[0] || new MediaStream([event.track]);
      this.remoteStream = incomingStream;
      if (this.remoteAudio) {
        this.remoteAudio.srcObject = incomingStream;
      } else {
        this.remoteAudio = makeAudioElement(incomingStream, this.speakerVolume, false);
      }
      this.stopRemoteMeter?.();
      this.stopRemoteMeter = createAudioLevelMonitor(incomingStream, (lvl) => {
        this.callbacks.onRemoteLevel(lvl);
      });
    };

    pc.onconnectionstatechange = () => {
      if (this.disposed) return;
      const mapped = mapPeerStateToCallState(pc.connectionState);
      if (mapped) {
        this.callbacks.onStateChange(mapped);
      }
    };

    // Listen to remote ICE candidates
    const candPath = `calls/${callId}/candidates`;
    this.unsubCandidates = onSnapshot(
      query(collection(db, candPath), limit(100)),
      (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          if (this.seenCandidateIds.has(change.doc.id)) return;
          const data = change.doc.data() as IceCandidateDoc;
          if (!data || data.fromUid === myUid || !data.candidate) return;
          this.seenCandidateIds.add(change.doc.id);
          if (this.remoteDescriptionReady && this.pc) {
            void this.pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
          } else {
            this.pendingCandidates.push(data.candidate);
          }
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, candPath);
      },
    );

    return pc;
  }

  private async flushPendingCandidates(): Promise<void> {
    if (!this.pc) return;
    const queue = [...this.pendingCandidates];
    this.pendingCandidates = [];
    for (const c of queue) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }

  async startOutgoingCall(params: {
    callId: string;
    callerUid: string;
    callerName: string;
    callerAvatar?: string;
    calleeUid: string;
    calleeName: string;
    calleeAvatar?: string;
    deviceId?: string;
  }): Promise<void> {
    try {
      this.callbacks.onStateChange('ringing');
      const pc = await this.setupPeer(params.callId, params.callerUid, params.deviceId);
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);

      const sdpOffer: SdpPayload = {
        type: 'offer',
        sdp: optimizeOpusSdp(offer.sdp || '').slice(0, 16000),
      };

      const callRef = doc(db, 'calls', params.callId);
      const docPayload: Record<string, unknown> = {
        id: params.callId,
        callerId: params.callerUid,
        callerName: params.callerName.slice(0, 80),
        calleeId: params.calleeUid,
        calleeName: params.calleeName.slice(0, 80),
        status: 'ringing',
        offer: sdpOffer,
        durationSec: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.callerAvatar) docPayload.callerAvatar = params.callerAvatar.slice(0, 500);
      if (params.calleeAvatar) docPayload.calleeAvatar = params.calleeAvatar.slice(0, 500);

      await setDoc(callRef, docPayload);

      this.unsubCall = onSnapshot(
        callRef,
        async (snap) => {
          if (this.disposed || !snap.exists()) return;
          const call = snap.data() as VoiceCallDoc;

          if (call.status === 'rejected' || call.status === 'ended') {
            this.callbacks.onRemoteEnded(call.status);
            this.dispose();
            return;
          }

          if (call.status === 'accepted' && !this.remoteDescriptionReady) {
            this.callbacks.onStateChange('connecting');
          }

          if (call.answer && this.pc && !this.remoteDescriptionReady) {
            try {
              await this.pc.setRemoteDescription(new RTCSessionDescription(call.answer));
              this.remoteDescriptionReady = true;
              await this.flushPendingCandidates();
            } catch {
              this.callbacks.onError('تعذر إتمام الربط الصوتي بين الجهازين.');
            }
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `calls/${params.callId}`);
        },
      );
    } catch {
      this.callbacks.onError('تعذر تشغيل الميكروفون أو بدء المكالمة. تأكد من صلاحية الصوت.');
      this.dispose();
      throw new Error('OUTGOING_CALL_FAILED');
    }
  }

  async answerIncomingCall(params: {
    call: VoiceCallDoc;
    calleeUid: string;
    deviceId?: string;
  }): Promise<void> {
    try {
      this.callbacks.onStateChange('connecting');
      const pc = await this.setupPeer(params.call.id, params.calleeUid, params.deviceId);

      if (params.call.offer) {
        await pc.setRemoteDescription(new RTCSessionDescription(params.call.offer));
        this.remoteDescriptionReady = true;
        await this.flushPendingCandidates();
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      const sdpAnswer: SdpPayload = {
        type: 'answer',
        sdp: optimizeOpusSdp(answer.sdp || '').slice(0, 16000),
      };

      const callRef = doc(db, 'calls', params.call.id);
      await updateDoc(callRef, {
        status: 'accepted',
        answer: sdpAnswer,
        updatedAt: serverTimestamp(),
      });

      this.unsubCall = onSnapshot(
        callRef,
        async (snap) => {
          if (this.disposed || !snap.exists()) return;
          const live = snap.data() as VoiceCallDoc;
          if (live.status === 'ended' || live.status === 'rejected') {
            this.callbacks.onRemoteEnded(live.status);
            this.dispose();
            return;
          }
          if (live.offer && this.pc && !this.remoteDescriptionReady) {
            try {
              await this.pc.setRemoteDescription(new RTCSessionDescription(live.offer));
              this.remoteDescriptionReady = true;
              await this.flushPendingCandidates();
            } catch {
              this.callbacks.onError('تعذر استقبال إشارة الاتصال.');
            }
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `calls/${params.call.id}`);
        },
      );
    } catch {
      this.callbacks.onError('تعذر الرد على المكالمة. تأكد من السماح باستخدام الميكروفون.');
      this.dispose();
      throw new Error('ANSWER_CALL_FAILED');
    }
  }

  async rejectCall(callId: string): Promise<void> {
    try {
      await updateDoc(doc(db, 'calls', callId), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore if already ended
    }
    this.dispose();
  }

  async hangUp(durationSec = 0): Promise<void> {
    const id = this.callId;
    if (id) {
      try {
        await updateDoc(doc(db, 'calls', id), {
          status: 'ended',
          durationSec: Math.max(0, Math.min(86400, Math.round(durationSec))),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore if already ended
      }
      // Best-effort cleanup of candidate docs
      void getDocs(query(collection(db, `calls/${id}/candidates`), limit(60)))
        .then((snap) => {
          snap.docs.forEach((d) => {
            void deleteDoc(d.ref).catch(() => {});
          });
        })
        .catch(() => {});
    }
    this.dispose();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.localStream?.getAudioTracks().forEach((t) => {
      t.enabled = !muted;
    });
    if (muted) this.callbacks.onLocalLevel(0);
  }

  setSpeakerVolume(volume0to100: number): void {
    this.speakerVolume = Math.max(0, Math.min(1, volume0to100 / 100));
    if (this.remoteAudio) {
      this.remoteAudio.volume = this.speakerVolume;
    }
  }

  async switchMicDevice(deviceId: string): Promise<void> {
    if (!this.pc || !this.localStream) return;
    const newStream = await captureMicStream(deviceId || undefined);
    const newTrack = newStream.getAudioTracks()[0];
    if (!newTrack) return;
    newTrack.enabled = !this.muted;

    const sender = this.pc.getSenders().find((s) => s.track?.kind === 'audio');
    if (sender) {
      await sender.replaceTrack(newTrack);
    }

    this.stopLocalMeter?.();
    this.localStream.getTracks().forEach((t) => t.stop());
    this.localStream = newStream;
    this.stopLocalMeter = createAudioLevelMonitor(newStream, (lvl) => {
      if (this.muted) this.callbacks.onLocalLevel(0);
      else this.callbacks.onLocalLevel(lvl);
    });
  }

  dispose(): void {
    this.disposed = true;
    this.unsubCall?.();
    this.unsubCall = null;
    this.unsubCandidates?.();
    this.unsubCandidates = null;
    this.stopLocalMeter?.();
    this.stopLocalMeter = null;
    this.stopRemoteMeter?.();
    this.stopRemoteMeter = null;
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    if (this.remoteAudio) {
      removeAudioElement(this.remoteAudio);
      this.remoteAudio = null;
    }
    this.remoteStream = null;
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
    this.callId = null;
    this.pendingCandidates = [];
    this.remoteDescriptionReady = false;
    this.seenCandidateIds.clear();
  }
}

/* -------------------------------------------------------------------------- */
/* Multi-user 8-seat WebRTC Audio Mesh for Voice Rooms                        */
/* -------------------------------------------------------------------------- */

interface PeerEntry {
  peerUid: string;
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement | null;
  trackId: string | null;
  stopMeter: (() => void) | null;
  reconnectTimer: number | null;
  pendingIce: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  creatingOffer: boolean;
  state: RTCPeerConnectionState;
}

export interface RoomVoiceMeshCallbacks {
  onPeerLevels: (levels: Record<string, number>) => void;
  onPeerStates: (states: Record<string, RTCPeerConnectionState>) => void;
  onAutoplayBlocked?: () => void;
}

export class RoomVoiceMesh {
  private roomId: string;
  private myUid: string;
  private myName: string;
  private callbacks: RoomVoiceMeshCallbacks;
  private peers = new Map<string, PeerEntry>();
  private peerLevels: Record<string, number> = {};
  private peerStates: Record<string, RTCPeerConnectionState> = {};
  private localStream: MediaStream | null = null;
  private localMuted = false;
  private speakerVolume = 0.8;
  private mutedPeers = new Set<string>();
  private seenSignalIds = new Set<string>();
  private levelEmitTimer: number | null = null;
  private levelsDirty = false;
  private unsubSignals: Unsubscribe | null = null;
  private disposed = false;

  constructor(params: {
    roomId: string;
    myUid: string;
    myName: string;
    callbacks: RoomVoiceMeshCallbacks;
  }) {
    this.roomId = params.roomId;
    this.myUid = params.myUid;
    this.myName = params.myName;
    this.callbacks = params.callbacks;
  }

  private get signalPath(): string {
    return `liveRooms/${this.roomId}/peerSignals`;
  }

  start(): void {
    if (this.unsubSignals || this.disposed) return;
    const q = query(
      collection(db, this.signalPath),
      where('toUid', '==', this.myUid),
      limit(120),
    );
    this.unsubSignals = onSnapshot(
      q,
      (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          const sigId = change.doc.id;
          if (this.seenSignalIds.has(sigId)) return;
          this.seenSignalIds.add(sigId);
          if (this.seenSignalIds.size > 500) {
            const first = this.seenSignalIds.values().next().value;
            if (first) this.seenSignalIds.delete(first);
          }
          const sig = { id: sigId, ...change.doc.data() } as RoomPeerSignal;
          void this.handleSignal(sig);
          // Delete consumed signal to keep subcollection clean
          void deleteDoc(change.doc.ref).catch(() => {});
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, this.signalPath);
      },
    );
  }

  private emitStates(): void {
    this.callbacks.onPeerStates({ ...this.peerStates });
  }

  private emitLevels(): void {
    this.levelsDirty = true;
    if (this.levelEmitTimer !== null) return;
    this.levelEmitTimer = window.setTimeout(() => {
      this.levelEmitTimer = null;
      if (!this.disposed && this.levelsDirty) {
        this.levelsDirty = false;
        this.callbacks.onPeerLevels({ ...this.peerLevels });
      }
    }, 260);
  }

  private async sendSignal(
    toUid: string,
    type: RoomPeerSignal['type'],
    payload?: Record<string, unknown>,
  ): Promise<void> {
    if (this.disposed || toUid === this.myUid) return;
    const sigId = safeId('sig');
    const docData: Record<string, unknown> = {
      id: sigId,
      roomId: this.roomId,
      fromUid: this.myUid,
      fromName: this.myName.slice(0, 80),
      toUid,
      type,
      createdAt: serverTimestamp(),
    };
    if (payload) docData.payload = payload;
    try {
      await setDoc(doc(db, this.signalPath, sigId), docData);
    } catch {
      // ignore transient network failure
    }
  }

  private ensurePeer(peerUid: string): PeerEntry {
    const existing = this.peers.get(peerUid);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry: PeerEntry = {
      peerUid,
      pc,
      audioEl: null,
      trackId: null,
      stopMeter: null,
      reconnectTimer: null,
      pendingIce: [],
      remoteDescSet: false,
      creatingOffer: false,
      state: pc.connectionState,
    };

    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !this.localMuted;
        pc.addTrack(track, this.localStream!);
      });
    } else {
      // Listeners receive audio even without climbing on a mic seat
      try {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch {
        // ignore if unsupported
      }
    }

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.disposed) return;
      void this.sendSignal(peerUid, 'ice', sanitizeCandidate(event.candidate));
    };

    pc.ontrack = (event) => {
      const incomingTrackId = event.track?.id || null;
      const stream = event.streams[0] || new MediaStream([event.track]);
      if (entry.audioEl && entry.trackId === incomingTrackId) {
        if (entry.audioEl.paused) {
          void entry.audioEl.play().catch(() => {
            this.callbacks.onAutoplayBlocked?.();
          });
        }
        return;
      }
      entry.trackId = incomingTrackId;
      if (entry.audioEl) {
        entry.audioEl.srcObject = stream;
        void entry.audioEl.play().catch(() => {
          this.callbacks.onAutoplayBlocked?.();
        });
      } else {
        entry.audioEl = makeAudioElement(
          stream,
          this.speakerVolume,
          this.mutedPeers.has(peerUid),
          () => this.callbacks.onAutoplayBlocked?.(),
        );
      }
      entry.stopMeter?.();
      entry.stopMeter = createAudioLevelMonitor(stream, (lvl) => {
        this.peerLevels[peerUid] = this.mutedPeers.has(peerUid) ? 0 : lvl;
        this.emitLevels();
      });
    };

    pc.onconnectionstatechange = () => {
      entry.state = pc.connectionState;
      this.peerStates[peerUid] = pc.connectionState;
      this.emitStates();
      if (entry.reconnectTimer !== null) {
        window.clearTimeout(entry.reconnectTimer);
        entry.reconnectTimer = null;
      }
      if (pc.connectionState === 'failed' && !this.disposed) {
        try {
          pc.restartIce?.();
        } catch {
          // ignore if unsupported
        }
      } else if (pc.connectionState === 'disconnected' && !this.disposed) {
        entry.reconnectTimer = window.setTimeout(() => {
          entry.reconnectTimer = null;
          if (!this.disposed && pc.connectionState === 'disconnected') {
            try {
              pc.restartIce?.();
            } catch {
              // ignore
            }
          }
        }, 3500);
      }
    };

    this.peers.set(peerUid, entry);
    this.peerStates[peerUid] = pc.connectionState;
    this.emitStates();
    return entry;
  }

  private async initiateOffer(peerUid: string): Promise<void> {
    if (this.disposed || peerUid === this.myUid) return;
    const entry = this.ensurePeer(peerUid);
    if (entry.creatingOffer) return;
    entry.creatingOffer = true;
    try {
      const offer = await entry.pc.createOffer({ offerToReceiveAudio: true });
      await entry.pc.setLocalDescription(offer);
      await this.sendSignal(peerUid, 'offer', {
        type: 'offer',
        sdp: optimizeOpusSdp(offer.sdp || '').slice(0, 16000),
      });
    } catch {
      // ignore renegotiation race
    } finally {
      entry.creatingOffer = false;
    }
  }

  private async handleSignal(sig: RoomPeerSignal): Promise<void> {
    if (this.disposed || sig.fromUid === this.myUid) return;
    if (sig.type === 'bye') {
      this.closePeer(sig.fromUid);
      return;
    }

    const entry = this.ensurePeer(sig.fromUid);

    if (sig.type === 'offer' && sig.payload) {
      try {
        const sdp = sig.payload as unknown as RTCSessionDescriptionInit;
        const isPolite = this.myUid > sig.fromUid;
        if (entry.pc.signalingState !== 'stable') {
          if (!isPolite) return;
          await entry.pc.setLocalDescription({ type: 'rollback' });
        }
        await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
        entry.remoteDescSet = true;
        await this.flushPeerIce(entry);
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        await this.sendSignal(sig.fromUid, 'answer', {
          type: 'answer',
          sdp: optimizeOpusSdp(answer.sdp || '').slice(0, 16000),
        });
      } catch {
        // ignore transient glare
      }
      return;
    }

    if (sig.type === 'answer' && sig.payload) {
      if (entry.pc.signalingState !== 'have-local-offer') return;
      try {
        const sdp = sig.payload as unknown as RTCSessionDescriptionInit;
        await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
        entry.remoteDescSet = true;
        await this.flushPeerIce(entry);
      } catch {
        // ignore duplicate answer
      }
      return;
    }

    if (sig.type === 'ice' && sig.payload) {
      const candidate = sig.payload as unknown as RTCIceCandidateInit;
      if (entry.remoteDescSet) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      } else {
        entry.pendingIce.push(candidate);
      }
    }
  }

  private async flushPeerIce(entry: PeerEntry): Promise<void> {
    const queue = [...entry.pendingIce];
    entry.pendingIce = [];
    for (const c of queue) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore
      }
    }
  }

  syncPeers(activePeerUids: string[]): void {
    const target = new Set(activePeerUids.filter((u) => Boolean(u) && u !== this.myUid));

    // Close peers who left seats
    for (const peerUid of Array.from(this.peers.keys())) {
      if (!target.has(peerUid)) {
        this.closePeer(peerUid);
      }
    }

    // Listeners always initiate recvonly offers so speakers hear them immediately;
    // between two seated speakers use deterministic myUid < peerUid to prevent glare.
    for (const peerUid of target) {
      if (!this.peers.has(peerUid)) {
        this.ensurePeer(peerUid);
        if (!this.localStream || this.myUid < peerUid) {
          void this.initiateOffer(peerUid);
        }
      }
    }
  }

  async attachLocalStream(stream: MediaStream | null, muted = false): Promise<void> {
    this.localStream = stream;
    this.localMuted = muted;

    for (const [peerUid, entry] of this.peers.entries()) {
      const sender = entry.pc.getSenders().find((s) => s.track?.kind === 'audio');
      if (stream) {
        const track = stream.getAudioTracks()[0];
        if (!track) continue;
        track.enabled = !muted;
        if (sender) {
          await sender.replaceTrack(track).catch(() => {});
        } else {
          // Upgrade recvonly transceiver if present, else addTrack
          const transceiver = entry.pc
            .getTransceivers()
            .find((t) => t.receiver.track?.kind === 'audio');
          if (transceiver) {
            transceiver.direction = 'sendrecv';
            await transceiver.sender.replaceTrack(track).catch(() => {});
          } else {
            entry.pc.addTrack(track, stream);
          }
          // Renegotiate with deterministic initiator or speaker push
          void this.initiateOffer(peerUid);
        }
      } else if (sender) {
        await sender.replaceTrack(null).catch(() => {});
      }
    }
  }

  setLocalMuted(muted: boolean): void {
    this.localMuted = muted;
    this.localStream?.getAudioTracks().forEach((t) => {
      t.enabled = !muted;
    });
  }

  setSpeakerVolume(volume0to100: number): void {
    this.speakerVolume = Math.max(0, Math.min(1, volume0to100 / 100));
    for (const entry of this.peers.values()) {
      if (entry.audioEl) {
        entry.audioEl.volume = this.speakerVolume;
      }
    }
  }

  setPeerMuted(peerUid: string, muted: boolean): void {
    if (muted) this.mutedPeers.add(peerUid);
    else this.mutedPeers.delete(peerUid);
    const entry = this.peers.get(peerUid);
    if (entry?.audioEl) {
      entry.audioEl.muted = muted;
    }
    if (muted) {
      this.peerLevels[peerUid] = 0;
      this.emitLevels();
    }
  }

  unlockAudio(): void {
    for (const entry of this.peers.values()) {
      if (entry.audioEl && entry.audioEl.paused) {
        void entry.audioEl.play().catch(() => {});
      }
    }
  }

  private closePeer(peerUid: string): void {
    const entry = this.peers.get(peerUid);
    if (!entry) return;
    if (entry.reconnectTimer !== null) {
      window.clearTimeout(entry.reconnectTimer);
      entry.reconnectTimer = null;
    }
    entry.stopMeter?.();
    removeAudioElement(entry.audioEl);
    entry.audioEl = null;
    entry.trackId = null;
    entry.pc.close();
    this.peers.delete(peerUid);
    delete this.peerLevels[peerUid];
    delete this.peerStates[peerUid];
    this.emitLevels();
    this.emitStates();
  }

  dispose(): void {
    this.disposed = true;
    if (this.levelEmitTimer !== null) {
      window.clearTimeout(this.levelEmitTimer);
      this.levelEmitTimer = null;
    }
    this.unsubSignals?.();
    this.unsubSignals = null;
    for (const peerUid of Array.from(this.peers.keys())) {
      void this.sendSignal(peerUid, 'bye');
      this.closePeer(peerUid);
    }
    this.seenSignalIds.clear();
    this.localStream = null;
  }
}
