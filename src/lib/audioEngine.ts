/**
 * Web Audio Engine for Mawj Live:
 * - Real microphone capture & live RMS volume metering
 * - Input device enumeration
 * - Synthesized gift chimes, seat feedback, and room sound effects (no external MP3 files)
 */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

export function playGiftChime(coins: number, volume = 0.6): void {
  if (volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes =
    coins >= 2500
      ? [523.25, 659.25, 783.99, 1046.5]
      : coins >= 500
        ? [523.25, 659.25, 783.99]
        : [587.33, 880];

  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = coins >= 1000 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.08);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
    gain.gain.exponentialRampToValueAtTime(0.14 * volume, now + idx * 0.08 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.08);
    osc.stop(now + idx * 0.08 + 0.48);
  });
}

export function playSeatTone(kind: 'join' | 'leave', volume = 0.5): void {
  if (volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(kind === 'join' ? 440 : 390, now);
  osc.frequency.exponentialRampToValueAtTime(kind === 'join' ? 660 : 260, now + 0.14);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.1 * volume, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.2);
}

export function playRoomEffect(
  effect: 'cheer' | 'drum' | 'pkWin' | 'welcome',
  volume = 0.6,
): void {
  if (volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  if (effect === 'drum') {
    [0, 0.16, 0.32].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140 - i * 12, now + offset);
      osc.frequency.exponentialRampToValueAtTime(48, now + offset + 0.18);
      gain.gain.setValueAtTime(0.24 * volume, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.24);
    });
    return;
  }

  if (effect === 'cheer') {
    // Filtered noise bursts simulating short warm room applause
    const bufferSize = Math.floor(ctx.sampleRate * 0.9);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      const flutter = 0.5 + 0.5 * Math.sin(i * 0.015);
      data[i] = (Math.random() * 2 - 1) * env * flutter * 0.35;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    gain.gain.value = 0.25 * volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
    return;
  }

  const seq = effect === 'pkWin' ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [392, 523.25, 659.25];
  seq.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + idx * 0.09);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
    gain.gain.exponentialRampToValueAtTime(0.14 * volume, now + idx * 0.09 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.5);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.09);
    osc.stop(now + idx * 0.09 + 0.52);
  });
}

export async function listAudioInputDevices(): Promise<MediaDeviceInfo[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'audioinput');
}

export function startRingtone(kind: 'incoming' | 'outgoing', volume = 0.4): () => void {
  let active = true;
  const playPulse = () => {
    if (!active || volume <= 0) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (kind === 'incoming') {
      [0, 0.22].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(idx === 0 ? 660 : 880, now + offset);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.11 * volume, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.22);
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(425, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.07 * volume, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.95);
    }
  };

  playPulse();
  const timer = window.setInterval(playPulse, kind === 'incoming' ? 1800 : 2800);
  return () => {
    active = false;
    window.clearInterval(timer);
  };
}

export function playCallEndTone(volume = 0.4): void {
  if (volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  [440, 330].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.14);
    gain.gain.setValueAtTime(0.08 * volume, now + idx * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.14);
    osc.stop(now + idx * 0.14 + 0.14);
  });
}

export interface MicMeterHandle {
  stream: MediaStream;
  setMuted: (muted: boolean) => void;
  stop: () => void;
}

export async function startMicLevelMonitor(
  onLevel: (level0to100: number) => void,
  deviceId?: string,
): Promise<MicMeterHandle> {
  const baseAudio: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
  let stream: MediaStream;
  if (deviceId) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { ...baseAudio, deviceId: { exact: deviceId } },
        video: false,
      });
    } catch {
      stream = await navigator.mediaDevices.getUserMedia({ audio: baseAudio, video: false });
    }
  } else {
    stream = await navigator.mediaDevices.getUserMedia({ audio: baseAudio, video: false });
  }

  const ctx = getAudioContext();
  let rafId = 0;
  let stopped = false;
  let muted = false;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;

  if (ctx) {
    try {
      source = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (stopped || !analyser) return;
        if (muted) {
          onLevel(0);
        } else {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          const level = Math.min(100, Math.round(rms * 320));
          onLevel(level);
        }
        rafId = window.requestAnimationFrame(tick);
      };
      tick();
    } catch {
      onLevel(0);
    }
  }

  return {
    stream,
    setMuted: (nextMuted: boolean) => {
      muted = nextMuted;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
      if (nextMuted) onLevel(0);
    },
    stop: () => {
      stopped = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      try {
        source?.disconnect();
        analyser?.disconnect();
      } catch {
        // ignore disconnect errors
      }
      stream.getTracks().forEach((t) => t.stop());
      onLevel(0);
    },
  };
}

export function calcWealthLevel(spentCoins = 0): { level: number; progressPct: number; nextAt: number } {
  const step = 1200;
  const level = Math.max(1, Math.floor(spentCoins / step) + 1);
  const intoLevel = spentCoins % step;
  return {
    level,
    progressPct: Math.min(100, Math.round((intoLevel / step) * 100)),
    nextAt: level * step,
  };
}

export function calcCharmLevel(diamonds = 0): { level: number; progressPct: number; nextAt: number } {
  const step = 2000;
  const level = Math.max(1, Math.floor(diamonds / step) + 1);
  const intoLevel = diamonds % step;
  return {
    level,
    progressPct: Math.min(100, Math.round((intoLevel / step) * 100)),
    nextAt: level * step,
  };
}
