import { MaterialCategory } from './types';

export class BiologicalAudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private muted = false;
  private initialized = false;
  private lastStepTime = 0;
  private lastBreathTime = 0;
  private ambientPulseTimer = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.08);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
      this.startAmbientSoundscape();
      this.initialized = true;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private startAmbientSoundscape(): void {
    if (!this.ctx || !this.masterGain) return;

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.22;
    this.ambientGain.connect(this.masterGain);

    // Filtered pink/brown fluid noise for microscopic submersion / damp membrane air
    const bufferSize = this.ctx.sampleRate * 3;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.025 * white) / 1.025;
      data[i] = lastOut * 2.8;
    }

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const lpFilter = this.ctx.createBiquadFilter();
    lpFilter.type = 'lowpass';
    lpFilter.frequency.value = 260;
    lpFilter.Q.value = 1.4;

    // Gentle LFO modulating filter cutoff like slow fluid tides
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain);
    lfoGain.connect(lpFilter.frequency);
    lfo.start();

    noiseSource.connect(lpFilter);
    lpFilter.connect(this.ambientGain);
    noiseSource.start();

    // Subtle deep biological resonance drone
    const droneOsc = this.ctx.createOscillator();
    droneOsc.type = 'sine';
    droneOsc.frequency.value = 58;
    const droneGain = this.ctx.createGain();
    droneGain.gain.value = 0.07;
    droneOsc.connect(droneGain);
    droneGain.connect(this.ambientGain);
    droneOsc.start();
  }

  public update(dt: number, isMoving: boolean, moveSpeed: number, inWater: boolean, hasMineral: boolean): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running' || this.muted) return;

    const now = this.ctx.currentTime;

    // Subtle biological breathing cadence when calm
    if (!isMoving && now - this.lastBreathTime > 3.1) {
      this.lastBreathTime = now;
      this.playBreathingCycle();
    }

    // Organic footsteps synced to movement speed
    if (isMoving && moveSpeed > 0.35) {
      const stepInterval = Math.max(0.19, 0.38 - moveSpeed * 0.032);
      if (now - this.lastStepTime > stepInterval) {
        this.lastStepTime = now;
        this.playFootstep(inWater, hasMineral);
      }
    }

    // Occasional distant microorganism clicks / fluid bubbles
    this.ambientPulseTimer -= dt;
    if (this.ambientPulseTimer <= 0) {
      this.ambientPulseTimer = 3.5 + Math.random() * 5.5;
      this.playDistantMicroSound();
    }
  }

  private playBreathingCycle(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.7);
    osc.frequency.exponentialRampToValueAtTime(98, now + 1.8);

    filter.type = 'bandpass';
    filter.frequency.value = 240;
    filter.Q.value = 3.0;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.025, now + 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.9);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 2.0);
  }

  private playFootstep(inWater: boolean, hasMineral: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    if (inWater) {
      osc.type = 'sine';
      const base = 320 + Math.random() * 140;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.9, now + 0.08);
      filter.type = 'bandpass';
      filter.frequency.value = 650;
      filter.Q.value = 2.5;
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    } else if (hasMineral) {
      osc.type = 'triangle';
      const base = 155 + Math.random() * 35;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.06);
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    } else {
      // Soft damp membrane pad squelch
      osc.type = 'sine';
      const base = 95 + Math.random() * 25;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.075);
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    }

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playJump(flexible: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(flexible ? 150 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(flexible ? 320 : 230, now + 0.16);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playAbsorptionStart(category: MaterialCategory): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Dorsal mouth dilation & wet suction resonance
    const suctionOsc = this.ctx.createOscillator();
    const suctionFilter = this.ctx.createBiquadFilter();
    const suctionGain = this.ctx.createGain();

    suctionOsc.type = 'sawtooth';
    suctionOsc.frequency.setValueAtTime(68, now);
    suctionOsc.frequency.exponentialRampToValueAtTime(145, now + 0.8);

    suctionFilter.type = 'bandpass';
    suctionFilter.frequency.setValueAtTime(190, now);
    suctionFilter.frequency.exponentialRampToValueAtTime(520, now + 0.85);
    suctionFilter.Q.value = 4.5;

    suctionGain.gain.setValueAtTime(0.0001, now);
    suctionGain.gain.linearRampToValueAtTime(0.08, now + 0.25);
    suctionGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    suctionOsc.connect(suctionFilter);
    suctionFilter.connect(suctionGain);
    suctionGain.connect(this.masterGain);

    suctionOsc.start(now);
    suctionOsc.stop(now + 1.2);

    // Material-specific breakdown texture
    this.playMaterialSignature(category, now + 0.45);
  }

  private playMaterialSignature(category: MaterialCategory, startTime: number): void {
    if (!this.ctx || !this.masterGain) return;

    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (category === 'mineral') {
      // Crystalline glassy silica shimmer
      osc.type = 'sine';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(880, startTime);
      osc.frequency.exponentialRampToValueAtTime(520, startTime + 0.85);
      osc2.frequency.setValueAtTime(1320, startTime);
      osc2.frequency.exponentialRampToValueAtTime(790, startTime + 0.85);
    } else if (category === 'water') {
      // Resonant fluid droplet ripple
      osc.type = 'sine';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(280, startTime);
      osc.frequency.exponentialRampToValueAtTime(640, startTime + 0.45);
      osc2.frequency.setValueAtTime(420, startTime + 0.12);
      osc2.frequency.exponentialRampToValueAtTime(860, startTime + 0.7);
    } else if (category === 'bioluminescent') {
      // Warm harmonic photoprotein shimmer
      osc.type = 'sine';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(392, startTime);
      osc.frequency.exponentialRampToValueAtTime(587.33, startTime + 0.9);
      osc2.frequency.setValueAtTime(587.33, startTime + 0.1);
      osc2.frequency.exponentialRampToValueAtTime(784, startTime + 1.0);
    } else if (category === 'flexible') {
      // Elastic fiber recoil sweep
      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(190, startTime);
      osc.frequency.exponentialRampToValueAtTime(410, startTime + 0.4);
      osc.frequency.exponentialRampToValueAtTime(260, startTime + 0.9);
      osc2.frequency.setValueAtTime(285, startTime);
    } else {
      // Organic fibrous cellular pulse
      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(160, startTime);
      osc.frequency.exponentialRampToValueAtTime(240, startTime + 0.75);
      osc2.frequency.setValueAtTime(240, startTime);
      osc2.frequency.exponentialRampToValueAtTime(320, startTime + 0.85);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(0.075, startTime + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 1.15);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.masterGain);

    osc.start(startTime);
    osc2.start(startTime);
    osc.stop(startTime + 1.2);
    osc2.stop(startTime + 1.2);
  }

  public playAbsorptionComplete(category: MaterialCategory): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Deep biological integration thrum + subtle harmonic confirmation
    const root =
      category === 'bioluminescent'
        ? 293.66
        : category === 'water'
          ? 261.63
          : category === 'mineral'
            ? 220
            : category === 'flexible'
              ? 246.94
              : 196;

    const sub = this.ctx.createOscillator();
    const over = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    sub.type = 'sine';
    sub.frequency.setValueAtTime(root * 0.5, now);
    sub.frequency.exponentialRampToValueAtTime(root * 0.48, now + 0.7);

    over.type = 'sine';
    over.frequency.setValueAtTime(root * 1.5, now);
    over.frequency.exponentialRampToValueAtTime(root * 2.0, now + 0.45);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);

    sub.connect(gain);
    over.connect(gain);
    gain.connect(this.masterGain);

    sub.start(now);
    over.start(now);
    sub.stop(now + 0.9);
    over.stop(now + 0.9);
  }

  private playDistantMicroSound(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    const freq = 480 + Math.random() * 620;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * (0.7 + Math.random() * 0.7), now + 0.14);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.014, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
