import type { VehicleKind } from './types';

export interface RadioStation {
  id: string;
  name: string;
  bpm: number;
  bassNotes: number[];
  leadNotes: number[];
  wave: OscillatorType;
}

const STATIONS: RadioStation[] = [
  {
    id: 'off',
    name: '🔇 Rádio Desligada',
    bpm: 0,
    bassNotes: [],
    leadNotes: [],
    wave: 'sine',
  },
  {
    id: 'oeste-fm',
    name: '📻 Oeste FM — Synthwave 80s',
    bpm: 118,
    bassNotes: [110, 110, 87.31, 87.31, 98, 98, 82.41, 98],
    leadNotes: [440, 523.25, 659.25, 523.25, 392, 493.88, 587.33, 493.88],
    wave: 'sawtooth',
  },
  {
    id: 'chapeco-lofi',
    name: '📻 Chapecó Lo-Fi — Chill',
    bpm: 84,
    bassNotes: [130.81, 130.81, 110, 110, 146.83, 146.83, 98, 98],
    leadNotes: [329.63, 392, 493.88, 392, 349.23, 440, 523.25, 392],
    wave: 'triangle',
  },
  {
    id: 'radio-verdao',
    name: '📻 Rádio Verdão — Ritmo',
    bpm: 132,
    bassNotes: [146.83, 146.83, 164.81, 164.81, 196, 196, 146.83, 130.81],
    leadNotes: [587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 587.33, 440],
    wave: 'square',
  },
];

export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  public muted = false;
  public stationIndex = 0; // starts off until user switches or turns on
  private radioStep = 0;
  private radioTimer = 0;
  private sirenPhase = 0;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.7;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine continuous oscillator
      const engineOsc = ctx.createOscillator();
      const engineFilter = ctx.createBiquadFilter();
      const engineGain = ctx.createGain();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 58;
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 260;
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      this.engineOsc = engineOsc;
      this.engineGain = engineGain;

      // Drift tire screech (filtered noise)
      const bufSize = ctx.sampleRate * 1.5;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const out = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) out[i] = Math.random() * 2 - 1;
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 1350;
      bandpass.Q.value = 5;

      const screechGain = ctx.createGain();
      screechGain.gain.value = 0;
      noiseSrc.connect(bandpass);
      bandpass.connect(screechGain);
      screechGain.connect(master);
      noiseSrc.start();
      this.screechGain = screechGain;

      // Police siren oscillator
      const sirenOsc = ctx.createOscillator();
      const sirenGain = ctx.createGain();
      sirenOsc.type = 'triangle';
      sirenOsc.frequency.value = 650;
      sirenGain.gain.value = 0;
      sirenOsc.connect(sirenGain);
      sirenGain.connect(master);
      sirenOsc.start();
      this.sirenOsc = sirenOsc;
      this.sirenGain = sirenGain;
    } catch {
      // Audio blocked by browser policy
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  public cycleRadio(): RadioStation {
    this.init();
    this.stationIndex = (this.stationIndex + 1) % STATIONS.length;
    this.radioStep = 0;
    this.radioTimer = 0;
    return STATIONS[this.stationIndex];
  }

  public getCurrentStation(): RadioStation {
    return STATIONS[this.stationIndex];
  }

  public playHorn(isPolice = false): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = isPolice ? [660, 880] : [392, 493.88];
    for (const freq of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isPolice ? 'square' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      if (isPolice) {
        osc.frequency.linearRampToValueAtTime(freq * 1.25, now + 0.16);
        osc.frequency.linearRampToValueAtTime(freq, now + 0.34);
      }
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  }

  public playChime(notes: number[], duration = 0.13): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    notes.forEach((freq, idx) => {
      const start = this.ctx!.currentTime + idx * duration;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.1, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration * 1.4);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + duration * 1.5);
    });
  }

  public update(params: {
    dt: number;
    inVehicle: boolean;
    vehicleKind: VehicleKind | null;
    speed: number;
    drifting: boolean;
    turbo: boolean;
    sirenOn: boolean;
  }): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // 1. Engine sound
    if (this.engineOsc && this.engineGain) {
      if (params.inVehicle) {
        const baseFreq =
          params.vehicleKind === 'moto'
            ? 88
            : params.vehicleKind === 'bus'
            ? 42
            : params.vehicleKind === 'pickup'
            ? 50
            : 62;
        const speedNorm = Math.min(1, Math.abs(params.speed) / 42);
        const turboBoost = params.turbo ? 28 : 0;
        const targetFreq = baseFreq + speedNorm * (params.vehicleKind === 'moto' ? 145 : 95) + turboBoost;
        this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.06);
        this.engineGain.gain.setTargetAtTime(0.045 + speedNorm * 0.05, now, 0.08);
      } else {
        this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      }
    }

    // 2. Drift screech
    if (this.screechGain) {
      this.screechGain.gain.setTargetAtTime(params.drifting ? 0.055 : 0, now, 0.05);
    }

    // 3. Police siren
    if (this.sirenOsc && this.sirenGain) {
      if (params.sirenOn) {
        this.sirenPhase += params.dt * 5.2;
        const freq = 640 + Math.sin(this.sirenPhase) * 230;
        this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.03);
        this.sirenGain.gain.setTargetAtTime(0.042, now, 0.08);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.1);
      }
    }

    // 4. Rádio Chapecó procedural synth loop (only audible inside vehicle)
    const station = STATIONS[this.stationIndex];
    if (params.inVehicle && station.bpm > 0) {
      const stepDur = 60 / station.bpm / 2; // 8th notes
      this.radioTimer += params.dt;
      if (this.radioTimer >= stepDur) {
        this.radioTimer -= stepDur;
        this.playRadioNote(station, this.radioStep, stepDur);
        this.radioStep = (this.radioStep + 1) % station.bassNotes.length;
      }
    }
  }

  private playRadioNote(station: RadioStation, step: number, dur: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Bass pulse
    const bassFreq = station.bassNotes[step % station.bassNotes.length];
    const bassOsc = this.ctx.createOscillator();
    const bassGain = this.ctx.createGain();
    bassOsc.type = 'triangle';
    bassOsc.frequency.setValueAtTime(bassFreq, now);
    bassGain.gain.setValueAtTime(0.055, now);
    bassGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);
    bassOsc.connect(bassGain);
    bassGain.connect(this.masterGain);
    bassOsc.start(now);
    bassOsc.stop(now + dur);

    // Lead melody on alternating steps
    if (step % 2 === 0 || station.id === 'radio-verdao') {
      const leadFreq = station.leadNotes[step % station.leadNotes.length];
      const leadOsc = this.ctx.createOscillator();
      const leadFilter = this.ctx.createBiquadFilter();
      const leadGain = this.ctx.createGain();
      leadOsc.type = station.wave;
      leadOsc.frequency.setValueAtTime(leadFreq, now);
      leadFilter.type = 'lowpass';
      leadFilter.frequency.value = 1600;
      leadGain.gain.setValueAtTime(0.028, now);
      leadGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.85);
      leadOsc.connect(leadFilter);
      leadFilter.connect(leadGain);
      leadGain.connect(this.masterGain);
      leadOsc.start(now);
      leadOsc.stop(now + dur);
    }
  }
}

