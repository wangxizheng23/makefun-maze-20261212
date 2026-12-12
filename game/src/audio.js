/**
 * Procedural Web Audio synthesizer for The Lantern Archive.
 * Zero external audio assets: synthesizes stone footsteps, brass key chimes,
 * iron gate unlocks, oil refills, chalk scratches, compass pulses, water drips,
 * floor-ascend fanfare, and flood rumble, with an instant mute toggle (M).
 */

export function createArchiveAudio() {
  let ctx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone({ type = 'sine', freqStart, freqEnd, duration, gain = 0.12, delay = 0 }) {
    const audio = ensureContext();
    if (!audio) return;
    const t0 = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    }
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(amp);
    amp.connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function playNoiseBurst({ duration = 0.06, gain = 0.06, filterFreq = 900, filterType = 'bandpass' }) {
    const audio = ensureContext();
    if (!audio) return;
    const sampleCount = Math.max(1, Math.floor(audio.sampleRate * duration));
    const buffer = audio.createBuffer(1, sampleCount, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.45));
    }
    const src = audio.createBufferSource();
    src.buffer = buffer;

    const filter = audio.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;

    const amp = audio.createGain();
    amp.gain.value = gain;

    src.connect(filter);
    filter.connect(amp);
    amp.connect(audio.destination);
    src.start();
  }

  return {
    unlock() {
      ensureContext();
    },
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    playStep(isWet = false) {
      playNoiseBurst({
        duration: 0.045,
        gain: isWet ? 0.055 : 0.038,
        filterFreq: isWet ? 1450 : 620,
      });
    },
    playKeyPickup() {
      playTone({ type: 'triangle', freqStart: 784, freqEnd: 880, duration: 0.14, gain: 0.12 });
      playTone({ type: 'sine', freqStart: 1175, freqEnd: 1568, duration: 0.24, gain: 0.11, delay: 0.07 });
    },
    playOilPickup() {
      playTone({ type: 'sine', freqStart: 320, freqEnd: 520, duration: 0.15, gain: 0.1 });
      playTone({ type: 'sine', freqStart: 480, freqEnd: 740, duration: 0.18, gain: 0.09, delay: 0.08 });
    },
    playGateUnlock() {
      playTone({ type: 'sawtooth', freqStart: 190, freqEnd: 120, duration: 0.16, gain: 0.08 });
      playTone({ type: 'triangle', freqStart: 523, freqEnd: 784, duration: 0.22, gain: 0.12, delay: 0.08 });
    },
    playGateLocked() {
      playTone({ type: 'square', freqStart: 140, freqEnd: 95, duration: 0.11, gain: 0.06 });
    },
    playChalkMark() {
      playNoiseBurst({ duration: 0.09, gain: 0.06, filterFreq: 2600, filterType: 'highpass' });
    },
    playCompassPulse() {
      playTone({ type: 'sine', freqStart: 440, freqEnd: 660, duration: 0.42, gain: 0.11 });
      playTone({ type: 'triangle', freqStart: 880, freqEnd: 1320, duration: 0.55, gain: 0.08, delay: 0.05 });
    },
    playDeadEndDrip() {
      playTone({ type: 'sine', freqStart: 920, freqEnd: 540, duration: 0.13, gain: 0.07 });
    },
    playFloorWin() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        playTone({ type: 'triangle', freqStart: freq, duration: 0.28, gain: 0.11, delay: idx * 0.09 });
      });
    },
    playFloodLoss() {
      playTone({ type: 'sawtooth', freqStart: 180, freqEnd: 68, duration: 0.55, gain: 0.11 });
      playNoiseBurst({ duration: 0.45, gain: 0.07, filterFreq: 380, filterType: 'lowpass' });
    },
  };
}
