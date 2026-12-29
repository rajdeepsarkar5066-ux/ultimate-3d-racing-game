import type { CarSpec } from './types';

export class RacingAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineOscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private subGain: GainNode | null = null;
  private tireNoiseGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private nitroNoiseGain: GainNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private started = false;
  private soundProfile: CarSpec['soundProfile'] = 'v10';
  private lastGear = 1;
  private wasNitro = false;
  private rainActive = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.44, this.ctx.currentTime, 0.04);
    }
  }

  public setSoundProfile(profile: CarSpec['soundProfile']): void {
    this.soundProfile = profile;
    if (!this.engineOscA || !this.engineOscB || !this.subGain || !this.ctx) return;
    if (profile === 'v8') {
      this.engineOscA.type = 'sawtooth';
      this.engineOscB.type = 'square';
      this.subGain.gain.setTargetAtTime(0.65, this.ctx.currentTime, 0.08);
    } else if (profile === 'rally') {
      this.engineOscA.type = 'sawtooth';
      this.engineOscB.type = 'triangle';
      this.subGain.gain.setTargetAtTime(0.45, this.ctx.currentTime, 0.08);
    } else if (profile === 'hyper') {
      this.engineOscA.type = 'sine';
      this.engineOscB.type = 'sawtooth';
      this.subGain.gain.setTargetAtTime(0.22, this.ctx.currentTime, 0.08);
    } else {
      this.engineOscA.type = 'sawtooth';
      this.engineOscB.type = 'triangle';
      this.subGain.gain.setTargetAtTime(0.35, this.ctx.currentTime, 0.08);
    }
  }

  public setRainActive(active: boolean): void {
    this.rainActive = active;
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(active ? 0.065 : 0.0001, this.ctx.currentTime, 0.25);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.44;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Soft compressor keeps layered sounds rich and punchy without clipping
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.connect(master);

      // Shared white noise buffer for tire screech, wind, nitro jet, rain, and crashes
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = noiseBuf;

      // Triple-layer engine synthesizer (fundamental + harmonic + deep exhaust sub)
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 380;
      engineFilter.Q.value = 3.0;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0001;

      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 72;

      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 144;
      const oscBGain = ctx.createGain();
      oscBGain.gain.value = 0.36;

      const oscSub = ctx.createOscillator();
      oscSub.type = 'triangle';
      oscSub.frequency.value = 36;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.35;

      oscA.connect(engineFilter);
      oscB.connect(oscBGain);
      oscBGain.connect(engineFilter);
      oscSub.connect(subGain);
      subGain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(comp);

      oscA.start();
      oscB.start();
      oscSub.start();

      this.engineOscA = oscA;
      this.engineOscB = oscB;
      this.engineOscSub = oscSub;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;
      this.subGain = subGain;

      // Tire screech loop
      const tireSource = ctx.createBufferSource();
      tireSource.buffer = noiseBuf;
      tireSource.loop = true;
      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1280;
      tireFilter.Q.value = 6.2;
      const tireGain = ctx.createGain();
      tireGain.gain.value = 0.0001;
      tireSource.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(comp);
      tireSource.start();
      this.tireFilter = tireFilter;
      this.tireNoiseGain = tireGain;

      // Nitro whoosh jet
      const nitroSource = ctx.createBufferSource();
      nitroSource.buffer = noiseBuf;
      nitroSource.loop = true;
      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 520;
      nitroFilter.Q.value = 1.2;
      const nitroGain = ctx.createGain();
      nitroGain.gain.value = 0.0001;
      nitroSource.connect(nitroFilter);
      nitroFilter.connect(nitroGain);
      nitroGain.connect(comp);
      nitroSource.start();
      this.nitroFilter = nitroFilter;
      this.nitroNoiseGain = nitroGain;

      // Speed-scaled highway wind rush
      const windSource = ctx.createBufferSource();
      windSource.buffer = noiseBuf;
      windSource.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 420;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.0001;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(comp);
      windSource.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      // Ambient rain bed
      const rainSource = ctx.createBufferSource();
      rainSource.buffer = noiseBuf;
      rainSource.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1800;
      rainFilter.Q.value = 0.7;
      const rainGain = ctx.createGain();
      rainGain.gain.value = this.rainActive ? 0.065 : 0.0001;
      rainSource.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(comp);
      rainSource.start();
      this.rainGain = rainGain;

      this.setSoundProfile(this.soundProfile);
      this.started = true;
    } catch {
      // Audio unavailable
    }
  }

  public updateContinuous(params: {
    active: boolean;
    speedRatio: number;
    rpmRatio: number;
    gear: number;
    steerAmount: number;
    nitroActive: boolean;
  }): void {
    if (
      !this.started ||
      !this.ctx ||
      !this.engineOscA ||
      !this.engineOscB ||
      !this.engineOscSub ||
      !this.engineFilter ||
      !this.engineGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!params.active) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.09);
      this.tireNoiseGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      this.nitroNoiseGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      this.windGain?.gain.setTargetAtTime(0.0001, now, 0.1);
      this.wasNitro = false;
      return;
    }

    // Detect upshift -> subtle exhaust crackle pop
    if (params.gear > this.lastGear && params.speedRatio > 0.25) {
      this.playExhaustPop(0.8);
      if (this.soundProfile === 'rally') {
        this.playTurboFlutter();
      }
    }
    this.lastGear = params.gear;

    // Detect nitro release -> turbo blow-off valve hiss
    if (this.wasNitro && !params.nitroActive) {
      this.playTurboFlutter();
    }
    this.wasNitro = params.nitroActive;

    let baseFreq = 58 + params.rpmRatio * 155;
    let harmMult = 1.99;
    let filterBase = 280 + params.rpmRatio * 1050;
    if (this.soundProfile === 'v8') {
      baseFreq = 42 + params.rpmRatio * 102;
      harmMult = 1.5;
      filterBase = 220 + params.rpmRatio * 780;
    } else if (this.soundProfile === 'rally') {
      baseFreq = 54 + params.rpmRatio * 138;
      harmMult = 1.75;
      filterBase = 320 + params.rpmRatio * 980;
    } else if (this.soundProfile === 'hyper') {
      baseFreq = 92 + params.rpmRatio * 290;
      harmMult = 2.5;
      filterBase = 520 + params.rpmRatio * 1850;
    }

    const boostPitch = params.nitroActive ? 36 : 0;
    this.engineOscA.frequency.setTargetAtTime(baseFreq + boostPitch, now, 0.032);
    this.engineOscB.frequency.setTargetAtTime((baseFreq + boostPitch) * harmMult, now, 0.032);
    this.engineOscSub.frequency.setTargetAtTime((baseFreq + boostPitch) * 0.5, now, 0.038);
    this.engineFilter.frequency.setTargetAtTime(filterBase + (params.nitroActive ? 700 : 0), now, 0.04);
    this.engineGain.gain.setTargetAtTime(
      0.11 + params.speedRatio * 0.08 + (params.nitroActive ? 0.045 : 0),
      now,
      0.05,
    );

    const driftIntensity =
      Math.max(0, (Math.abs(params.steerAmount) - 0.5) * 1.9) * Math.min(1, params.speedRatio * 1.4);
    if (this.tireNoiseGain && this.tireFilter) {
      this.tireNoiseGain.gain.setTargetAtTime(driftIntensity * 0.08, now, 0.05);
      this.tireFilter.frequency.setTargetAtTime(1120 + params.speedRatio * 480, now, 0.05);
    }

    if (this.nitroNoiseGain && this.nitroFilter) {
      this.nitroNoiseGain.gain.setTargetAtTime(params.nitroActive ? 0.16 : 0.0001, now, 0.045);
      this.nitroFilter.frequency.setTargetAtTime(
        params.nitroActive ? 560 + params.speedRatio * 460 : 350,
        now,
        0.07,
      );
    }

    if (this.windGain && this.windFilter) {
      this.windGain.gain.setTargetAtTime(0.015 + params.speedRatio * 0.075, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(280 + params.speedRatio * 1250, now, 0.08);
    }
  }

  public playExhaustPop(intensity = 1): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.09);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.12);
  }

  public playTurboFlutter(): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const count = 3;
    for (let i = 0; i < count; i++) {
      const t = now + i * 0.055;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1850 - i * 280;
      filter.Q.value = 4.0;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.065 * (1 - i * 0.22), t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.055);
    }
  }

  public playCountdown(value: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const isGo = value <= 0;
    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.value = isGo ? 880 : 440;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isGo ? 0.22 : 0.15, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.42 : 0.18));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.44 : 0.2));
  }

  public playClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.04);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playNearMiss(combo: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const root = 520 + Math.min(combo, 10) * 52;
    osc.frequency.setValueAtTime(root, now);
    osc.frequency.exponentialRampToValueAtTime(root * 1.44, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1020, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.28);
      filter.Q.value = 1.6;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.18, now + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.31);
    }
  }

  public playPickup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [660, 880, 1174];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = now + idx * 0.045;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  public playCheckpoint(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t = now + idx * 0.055;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  public playCrash(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.3);
    gain.gain.setValueAtTime(0.46, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.38);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + 0.38);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.44, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.44);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.started = false;
  }
}
