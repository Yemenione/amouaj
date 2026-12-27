/**
 * Web Audio Engine for Mawj Live:
 * - Real microphone capture & live RMS volume metering
 * - Input device enumeration
 * - Synthesized gift chimes, seat feedback, and room sound effects (no external MP3 files)
 */

let sharedAudioCtx: AudioContext | null = null;
let sfxMasterGain: GainNode | null = null;
let activeSfxNodes: AudioScheduledSourceNode[] = [];
let lastSfxTimestamp = 0;
const SFX_COOLDOWN_MS = 1800;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
    sfxMasterGain = null;
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function getSfxDestination(ctx: AudioContext): AudioNode {
  if (!sfxMasterGain) {
    sfxMasterGain = ctx.createGain();
    // Hard ceiling so gift/VIP SFX never clip or drown out live room voices
    sfxMasterGain.gain.value = 0.42;
    sfxMasterGain.connect(ctx.destination);
  }
  return sfxMasterGain;
}

function registerSfxNode(node: AudioScheduledSourceNode): void {
  activeSfxNodes.push(node);
  node.onended = () => {
    activeSfxNodes = activeSfxNodes.filter((n) => n !== node);
    try {
      node.disconnect();
    } catch {
      // ignore
    }
  };
}

/**
 * Stops any currently playing gift or VIP sound effect immediately.
 * Prevents overlapping sounds, distortion, and stuck audio on rapid triggers.
 */
export function stopActiveSfx(): void {
  const nodes = activeSfxNodes;
  activeSfxNodes = [];
  nodes.forEach((node) => {
    try {
      node.onended = null;
      node.stop();
      node.disconnect();
    } catch {
      // ignore if already stopped
    }
  });
}

function canTriggerSfx(force = false): boolean {
  const now = Date.now();
  if (!force && now - lastSfxTimestamp < SFX_COOLDOWN_MS) {
    return false;
  }
  lastSfxTimestamp = now;
  stopActiveSfx();
  return true;
}

export function playGiftChime(coins: number, volume = 0.4): void {
  if (volume <= 0 || !canTriggerSfx()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const dest = getSfxDestination(ctx);

  const now = ctx.currentTime;
  const safeVol = Math.min(0.45, Math.max(0.05, volume * 0.65));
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
    gain.gain.exponentialRampToValueAtTime(0.18 * safeVol, now + idx * 0.08 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.42);
    osc.connect(gain);
    gain.connect(dest);
    registerSfxNode(osc);
    osc.start(now + idx * 0.08);
    osc.stop(now + idx * 0.08 + 0.45);
  });
}

function playEngineRevSound(ctx: AudioContext, baseHz: number, peakHz: number, duration: number, volume: number): void {
  const dest = getSfxDestination(ctx);
  const now = ctx.currentTime;
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc1.type = 'sawtooth';
  osc2.type = 'triangle';
  osc1.frequency.setValueAtTime(baseHz, now);
  osc1.frequency.exponentialRampToValueAtTime(peakHz, now + duration * 0.35);
  osc1.frequency.exponentialRampToValueAtTime(baseHz * 1.15, now + duration * 0.72);
  osc1.frequency.exponentialRampToValueAtTime(baseHz * 0.85, now + duration);

  osc2.frequency.setValueAtTime(baseHz * 0.5, now);
  osc2.frequency.exponentialRampToValueAtTime(peakHz * 0.5, now + duration * 0.35);
  osc2.frequency.exponentialRampToValueAtTime(baseHz * 0.55, now + duration);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(320, now);
  filter.frequency.exponentialRampToValueAtTime(980, now + duration * 0.38);
  filter.frequency.exponentialRampToValueAtTime(260, now + duration);

  const safeVol = Math.min(0.45, Math.max(0.05, volume));
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.2 * safeVol, now + 0.14);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc1.connect(filter);
  osc2.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  registerSfxNode(osc1);
  registerSfxNode(osc2);
  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + duration + 0.05);
  osc2.stop(now + duration + 0.05);
}

export function playGiftAnimationSound(
  iconKey:
    | 'rose'
    | 'dallah'
    | 'gem'
    | 'lantern'
    | 'car'
    | 'crown'
    | 'falcon'
    | 'plane'
    | 'castle'
    | 'lion'
    | 'flag_sa'
    | 'flag_ae'
    | 'flag_ye'
    | 'flag_eg'
    | 'flag_kw'
    | 'flag_qa'
    | 'flag_iq'
    | 'flag_ma',
  volume = 0.35,
): void {
  if (volume <= 0 || !canTriggerSfx()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const dest = getSfxDestination(ctx);
  const safeVol = Math.min(0.45, Math.max(0.05, volume));
  const now = ctx.currentTime;

  if (iconKey === 'plane') {
    const dur = 1.9;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(1350, now + dur * 0.45);
    filter.frequency.exponentialRampToValueAtTime(220, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.28 * safeVol, now + dur * 0.4);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    registerSfxNode(noise);
    noise.start(now);
    noise.stop(now + dur + 0.05);

    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.38 + idx * 0.08);
      og.gain.setValueAtTime(0.0001, now + 0.38 + idx * 0.08);
      og.gain.exponentialRampToValueAtTime(0.14 * safeVol, now + 0.41 + idx * 0.08);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 1.05 + idx * 0.08);
      osc.connect(og);
      og.connect(dest);
      registerSfxNode(osc);
      osc.start(now + 0.38 + idx * 0.08);
      osc.stop(now + 1.1 + idx * 0.08);
    });
    return;
  }

  if (iconKey === 'car') {
    playEngineRevSound(ctx, 72, 185, 1.55, safeVol);
    return;
  }

  if (iconKey === 'castle') {
    [0, 0.36, 0.72].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150 - idx * 14, now + offset);
      osc.frequency.exponentialRampToValueAtTime(38, now + offset + 0.32);
      g.gain.setValueAtTime(0.28 * safeVol, now + offset);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.35);
      osc.connect(g);
      g.connect(dest);
      registerSfxNode(osc);
      osc.start(now + offset);
      osc.stop(now + offset + 0.38);
    });
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.16 + idx * 0.09);
      g.gain.setValueAtTime(0.0001, now + 0.16 + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.15 * safeVol, now + 0.2 + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95 + idx * 0.09);
      osc.connect(g);
      g.connect(dest);
      registerSfxNode(osc);
      osc.start(now + 0.16 + idx * 0.09);
      osc.stop(now + 1.0 + idx * 0.09);
    });
    return;
  }

  if (iconKey === 'crown') {
    [440, 554.37, 659.25, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      g.gain.setValueAtTime(0.0001, now + idx * 0.08);
      g.gain.exponentialRampToValueAtTime(0.16 * safeVol, now + idx * 0.08 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.65);
      osc.connect(g);
      g.connect(dest);
      registerSfxNode(osc);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.68);
    });
    return;
  }

  if (iconKey === 'gem') {
    [783.99, 1046.5, 1318.5, 1567.98].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      g.gain.setValueAtTime(0.0001, now + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.13 * safeVol, now + idx * 0.06 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.45);
      osc.connect(g);
      g.connect(dest);
      registerSfxNode(osc);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.48);
    });
    return;
  }

  if (iconKey === 'lion') {
    // Deep majestic roar sweep + royal brass chord
    const dur = 1.6;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.65;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + 0.32);
    filter.frequency.exponentialRampToValueAtTime(160, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.32 * safeVol, now + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(filter);
    filter.connect(g);
    g.connect(dest);
    registerSfxNode(noise);
    noise.start(now);
    noise.stop(now + dur + 0.05);
    [293.66, 440, 587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.25 + idx * 0.09);
      og.gain.setValueAtTime(0.0001, now + 0.25 + idx * 0.09);
      og.gain.exponentialRampToValueAtTime(0.16 * safeVol, now + 0.29 + idx * 0.09);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 1.1 + idx * 0.09);
      osc.connect(og);
      og.connect(dest);
      registerSfxNode(osc);
      osc.start(now + 0.25 + idx * 0.09);
      osc.stop(now + 1.15 + idx * 0.09);
    });
    return;
  }

  if (iconKey === 'falcon') {
    // High soaring wind whoosh + noble chime
    const dur = 1.45;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.1;
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(1900, now + 0.45);
    filter.frequency.exponentialRampToValueAtTime(520, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24 * safeVol, now + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(filter);
    filter.connect(g);
    g.connect(dest);
    registerSfxNode(noise);
    noise.start(now);
    noise.stop(now + dur + 0.05);
    [659.25, 880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.22 + idx * 0.08);
      og.gain.setValueAtTime(0.0001, now + 0.22 + idx * 0.08);
      og.gain.exponentialRampToValueAtTime(0.14 * safeVol, now + 0.26 + idx * 0.08);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 0.9 + idx * 0.08);
      osc.connect(og);
      og.connect(dest);
      registerSfxNode(osc);
      osc.start(now + 0.22 + idx * 0.08);
      osc.stop(now + 0.95 + idx * 0.08);
    });
    return;
  }

  if (iconKey === 'dallah' || iconKey === 'lantern') {
    const notes = iconKey === 'dallah' ? [392, 493.88, 587.33, 783.99] : [587.33, 739.99, 880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      g.gain.setValueAtTime(0.0001, now + idx * 0.08);
      g.gain.exponentialRampToValueAtTime(0.14 * safeVol, now + idx * 0.08 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.52);
      osc.connect(g);
      g.connect(dest);
      registerSfxNode(osc);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.55);
    });
    return;
  }

  // Rose
  [523.25, 659.25, 783.99, 987.77].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.08);
    g.gain.setValueAtTime(0.0001, now + idx * 0.08);
    g.gain.exponentialRampToValueAtTime(0.12 * safeVol, now + idx * 0.08 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.48);
    osc.connect(g);
    g.connect(dest);
    registerSfxNode(osc);
    osc.start(now + idx * 0.08);
    osc.stop(now + idx * 0.08 + 0.52);
  });
}

export function playVipEntranceSound(
  tier: 'knight' | 'prince' | 'king' | 'emperor',
  volume = 0.35,
): void {
  if (volume <= 0 || !canTriggerSfx()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const dest = getSfxDestination(ctx);
  const safeVol = Math.min(0.42, Math.max(0.05, volume));
  const now = ctx.currentTime;

  if (tier === 'knight') {
    playEngineRevSound(ctx, 82, 215, 1.3, safeVol);
  } else if (tier === 'prince') {
    playEngineRevSound(ctx, 64, 145, 1.45, safeVol * 0.9);
  } else if (tier === 'king') {
    playEngineRevSound(ctx, 56, 125, 1.5, safeVol * 0.9);
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.35 + idx * 0.1);
      g.gain.setValueAtTime(0.0001, now + 0.35 + idx * 0.1);
      g.gain.exponentialRampToValueAtTime(0.14 * safeVol, now + 0.4 + idx * 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.05 + idx * 0.1);
      osc.connect(g);
      g.connect(dest);
      registerSfxNode(osc);
      osc.start(now + 0.35 + idx * 0.1);
      osc.stop(now + 1.1 + idx * 0.1);
    });
  } else {
    const horn = ctx.createOscillator();
    const hGain = ctx.createGain();
    horn.type = 'sawtooth';
    horn.frequency.setValueAtTime(110, now);
    const hf = ctx.createBiquadFilter();
    hf.type = 'lowpass';
    hf.frequency.value = 300;
    hGain.gain.setValueAtTime(0.0001, now);
    hGain.gain.linearRampToValueAtTime(0.2 * safeVol, now + 0.18);
    hGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.3);
    horn.connect(hf);
    hf.connect(hGain);
    hGain.connect(dest);
    registerSfxNode(horn);
    horn.start(now);
    horn.stop(now + 1.35);

    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.3 + idx * 0.09);
      g.gain.setValueAtTime(0.0001, now + 0.3 + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.12 * safeVol, now + 0.34 + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.05 + idx * 0.09);
      osc.connect(g);
      g.connect(dest);
      registerSfxNode(osc);
      osc.start(now + 0.3 + idx * 0.09);
      osc.stop(now + 1.1 + idx * 0.09);
    });
  }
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
  let timerId = 0;
  let lastLevel = -1;
  let stopped = false;
  let muted = false;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;

  if (ctx) {
    try {
      source = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const sample = () => {
        if (stopped || !analyser) return;
        if (muted) {
          if (lastLevel !== 0) {
            lastLevel = 0;
            onLevel(0);
          }
          return;
        }
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        const raw = Math.min(100, Math.round(rms * 320));
        const level = raw < 6 ? 0 : raw;
        if (lastLevel < 0 || Math.abs(level - lastLevel) >= 4 || (level === 0 && lastLevel !== 0)) {
          lastLevel = level;
          onLevel(level);
        }
      };
      sample();
      timerId = window.setInterval(sample, 140);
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
      if (nextMuted && lastLevel !== 0) {
        lastLevel = 0;
        onLevel(0);
      }
    },
    stop: () => {
      stopped = true;
      if (timerId) window.clearInterval(timerId);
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

const MAX_LEVEL = 99;

function computeProgressiveLevel(
  xp: number,
  baseFactor: number,
  exponent: number,
): { level: number; progressPct: number; nextAt: number } {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  const thresholdFor = (lvl: number) =>
    lvl <= 1 ? 0 : Math.round(baseFactor * Math.pow(lvl, exponent));

  let level = 1;
  while (level < MAX_LEVEL && safeXp >= thresholdFor(level + 1)) {
    level += 1;
  }

  if (level >= MAX_LEVEL) {
    return { level: MAX_LEVEL, progressPct: 100, nextAt: thresholdFor(MAX_LEVEL) };
  }

  const curStart = thresholdFor(level);
  const nextAt = thresholdFor(level + 1);
  const span = Math.max(1, nextAt - curStart);
  const progressPct = Math.min(100, Math.max(0, Math.round(((safeXp - curStart) / span) * 100)));

  return { level, progressPct, nextAt };
}

/**
 * Progressive exponential Wealth Level curve (Lv.1 -> Lv.99),
 * modeled after Yalla / Bigo Live / SoulChill / TikTok Live:
 * Lv.2 ≈ 1.3K · Lv.5 ≈ 11K · Lv.10 ≈ 56K · Lv.20 ≈ 285K · Lv.50 ≈ 2.45M coins
 */
export function calcWealthLevel(spentCoins = 0): { level: number; progressPct: number; nextAt: number } {
  return computeProgressiveLevel(spentCoins, 250, 2.35);
}

/**
 * Progressive exponential Charm / Host Level curve (Lv.1 -> Lv.99),
 * harder than wealth so high host levels carry real prestige:
 * Lv.2 ≈ 2K · Lv.5 ≈ 17.5K · Lv.10 ≈ 89K · Lv.20 ≈ 455K · Lv.50 ≈ 3.9M diamonds
 */
export function calcCharmLevel(diamonds = 0): { level: number; progressPct: number; nextAt: number } {
  return computeProgressiveLevel(diamonds, 400, 2.35);
}

export function getLevelTierMeta(level: number): { label: string; colorClass: string } {
  if (level >= 50) {
    return {
      label: 'إمبراطوري',
      colorClass: 'bg-gradient-to-l from-rose-600/30 to-amber-500/30 border-amber-300/60 text-amber-100',
    };
  }
  if (level >= 35) {
    return {
      label: 'ألماسي',
      colorClass: 'bg-sky-500/20 border-sky-400/50 text-sky-200',
    };
  }
  if (level >= 20) {
    return {
      label: 'ذهبي',
      colorClass: 'bg-amber-500/20 border-amber-400/50 text-[#FDE68A]',
    };
  }
  if (level >= 10) {
    return {
      label: 'فضي',
      colorClass: 'bg-slate-400/20 border-slate-300/45 text-slate-200',
    };
  }
  return {
    label: 'برونزي',
    colorClass: 'bg-amber-800/25 border-amber-600/45 text-amber-200',
  };
}
