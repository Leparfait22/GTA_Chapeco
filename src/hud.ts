import type { CityMapData, RoadData, TimeOfDay, Vec2, VehicleKind, WeatherType } from './types';
import type { Vehicle } from './vehicle';
import type { ActiveMissionInfo } from './missions';

export interface MinimapNpcDot {
  x: number;
  z: number;
}

export class Minimap {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly size: number;
  private readonly data: CityMapData;

  constructor(canvas: HTMLCanvasElement, data: CityMapData) {
    this.ctx = canvas.getContext('2d')!;
    this.size = canvas.width;
    this.data = data;
  }

  public draw(
    playerX: number,
    playerZ: number,
    playerHeading: number,
    vehicles: Vehicle[],
    activeVehicle: Vehicle | null,
    npcCars: MinimapNpcDot[],
    policeUnits: MinimapNpcDot[],
    gpsTarget: Vec2 | null,
    streamedRoads: RoadData[]
  ): void {
    const ctx = this.ctx;
    const s = this.size;
    const half = s / 2;
    const scale = 0.38;

    ctx.clearRect(0, 0, s, s);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, s, s);

    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(playerHeading);

    // Parks
    ctx.fillStyle = 'rgba(34, 197, 94, 0.25)';
    for (const park of this.data.parks) {
      if (park.points.length < 3) continue;
      ctx.beginPath();
      park.points.forEach(([px, pz], idx) => {
        const mx = (px - playerX) * scale;
        const mz = (pz - playerZ) * scale;
        if (idx === 0) ctx.moveTo(mx, mz);
        else ctx.lineTo(mx, mz);
      });
      ctx.closePath();
      ctx.fill();
    }

    // Roads (Centro + live streamed OpenFreeMap roads)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const drawRoads = (list: RoadData[]) => {
      for (const road of list) {
        if (road.points.length < 2) continue;
        // Quick distance cull
        const p0 = road.points[0];
        if (Math.abs(p0[0] - playerX) > 750 && Math.abs(p0[1] - playerZ) > 750) continue;
        const isMajor =
          road.type === 'primary' ||
          road.type === 'secondary' ||
          road.type === 'trunk' ||
          road.type === 'motorway' ||
          road.name.toLowerCase().includes('getúlio vargas');
        ctx.strokeStyle = isMajor ? '#94a3b8' : '#475569';
        ctx.lineWidth = isMajor ? 4.2 : 2.2;

        ctx.beginPath();
        road.points.forEach(([px, pz], idx) => {
          const mx = (px - playerX) * scale;
          const mz = (pz - playerZ) * scale;
          if (idx === 0) ctx.moveTo(mx, mz);
          else ctx.lineTo(mx, mz);
        });
        ctx.stroke();
      }
    };
    drawRoads(this.data.roads);
    drawRoads(streamedRoads);

    // GPS Route line (L-shaped city street guide to mission objective!)
    if (gpsTarget) {
      const gx = (gpsTarget[0] - playerX) * scale;
      const gz = (gpsTarget[1] - playerZ) * scale;
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, gz);
      ctx.lineTo(gx, gz);
      ctx.stroke();

      // Pulsing GPS target icon (clamped to minimap border if far)
      const dist = Math.hypot(gx, gz);
      const maxR = half - 12;
      const dx = dist > maxR ? (gx / dist) * maxR : gx;
      const dy = dist > maxR ? (gz / dist) * maxR : gz;
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(dx, dy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // NPC Traffic dots
    ctx.fillStyle = 'rgba(226, 232, 240, 0.65)';
    for (const npc of npcCars) {
      const mx = (npc.x - playerX) * scale;
      const mz = (npc.z - playerZ) * scale;
      if (Math.abs(mx) > half + 8 || Math.abs(mz) > half + 8) continue;
      ctx.fillRect(mx - 1.5, mz - 1.5, 3, 3);
    }

    // Drivable parked vehicles
    for (const v of vehicles) {
      if (v === activeVehicle) continue;
      const mx = (v.position.x - playerX) * scale;
      const mz = (v.position.z - playerZ) * scale;
      if (Math.abs(mx) > half + 10 || Math.abs(mz) > half + 10) continue;
      ctx.fillStyle = v.kind === 'police' ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(mx, mz, 3.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active pursuing Police cruisers (flashing red/blue)
    const flashBlue = Math.floor(performance.now() / 220) % 2 === 0;
    for (const p of policeUnits) {
      const mx = (p.x - playerX) * scale;
      const mz = (p.z - playerZ) * scale;
      const dist = Math.hypot(mx, mz);
      const maxR = half - 10;
      const dx = dist > maxR ? (mx / dist) * maxR : mx;
      const dy = dist > maxR ? (mz / dist) * maxR : mz;
      ctx.fillStyle = flashBlue ? '#3b82f6' : '#ef4444';
      ctx.beginPath();
      ctx.arc(dx, dy, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Landmarks
    for (const lm of this.data.landmarks) {
      const mx = (lm.pos[0] - playerX) * scale;
      const mz = (lm.pos[1] - playerZ) * scale;
      const dist = Math.hypot(mx, mz);
      const maxR = half - 11;
      const drawX = dist > maxR ? (mx / dist) * maxR : mx;
      const drawY = dist > maxR ? (mz / dist) * maxR : mz;

      ctx.fillStyle = lm.id === 'arena-conda' ? '#22c55e' : '#facc15';
      ctx.beginPath();
      ctx.arc(drawX, drawY, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();

    // Player arrow
    ctx.save();
    ctx.translate(half, half);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // North compass
    const nx = half + Math.sin(playerHeading) * (half - 10);
    const ny = half - Math.cos(playerHeading) * (half - 10);
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
  }
}

const VEHICLE_ICONS: Record<VehicleKind, string> = {
  sports: '🚗',
  pickup: '🛻',
  moto: '🏍',
  bus: '🚌',
  police: '🚔',
};

export class GameHUD {
  private readonly modePill = document.getElementById('mode-pill')!;
  private readonly moneyEl = document.getElementById('money-display')!;
  private readonly starsEl = document.getElementById('stars-display')!;
  private readonly speedoEl = document.getElementById('speedo')!;
  private readonly speedValEl = document.getElementById('speed-val')!;
  private readonly districtNameEl = document.getElementById('district-name')!;
  private readonly streetNameEl = document.getElementById('street-name')!;
  private readonly actionPromptEl = document.getElementById('action-prompt')!;
  private readonly timeBtn = document.getElementById('btn-time')!;
  private readonly weatherBtn = document.getElementById('btn-weather')!;
  private readonly radioBtn = document.getElementById('btn-radio')!;
  private readonly muteBtn = document.getElementById('btn-mute')!;

  private readonly missionBox = document.getElementById('mission-box')!;
  private readonly missionTitle = document.getElementById('mission-title')!;
  private readonly missionTimer = document.getElementById('mission-timer')!;
  private readonly missionObj = document.getElementById('mission-objective')!;
  private readonly missionProgress = document.getElementById('mission-progress')!;

  private readonly bannerEl = document.getElementById('gta-banner')!;
  private readonly bannerTitle = document.getElementById('gta-banner-title')!;
  private readonly bannerSub = document.getElementById('gta-banner-sub')!;
  private bannerTimeout: number | null = null;

  private readonly toastEl = document.getElementById('toast-notice')!;
  private toastTimeout: number | null = null;

  private readonly bustWrap = document.getElementById('bust-bar-wrap')!;
  private readonly bustFill = document.getElementById('bust-fill')!;

  private readonly minimap: Minimap;

  constructor(
    data: CityMapData,
    callbacks: {
      onCycleTime: () => void;
      onToggleWeather: () => void;
      onTeleport: (id: string) => void;
      onOpenMissions: () => void;
      onOpenGarage: () => void;
      onCancelMission: () => void;
      onCycleRadio: () => void;
      onToggleMute: () => void;
    }
  ) {
    const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
    this.minimap = new Minimap(minimapCanvas, data);

    this.timeBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      callbacks.onCycleTime();
    });
    this.weatherBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      callbacks.onToggleWeather();
    });
    this.radioBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      callbacks.onCycleRadio();
    });
    this.muteBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      callbacks.onToggleMute();
    });
    document.getElementById('btn-missions')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      callbacks.onOpenMissions();
    });
    document.getElementById('btn-garage')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      callbacks.onOpenGarage();
    });
    document.getElementById('btn-cancel-mission')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      callbacks.onCancelMission();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-tp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur();
        const id = btn.dataset.tp;
        if (id) callbacks.onTeleport(id);
      });
    });
  }

  public setTimeLabel(time: TimeOfDay): void {
    const labels: Record<TimeOfDay, string> = {
      day: '☀ Dia',
      sunset: '🌇 Pôr do Sol',
      night: '🌙 Noite',
    };
    this.timeBtn.textContent = labels[time];
  }

  public setWeatherLabel(weather: WeatherType): void {
    this.weatherBtn.textContent = weather === 'rain' ? '🌧 Chuva' : '🌤 Limpo';
  }

  public setRadioLabel(label: string): void {
    this.radioBtn.textContent = label.split('—')[0].trim();
  }

  public setMutedLabel(muted: boolean): void {
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
  }

  public showBanner(title: string, subtitle: string, danger = false): void {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = subtitle;
    this.bannerEl.classList.toggle('danger', danger);
    this.bannerEl.classList.remove('hidden');
    if (this.bannerTimeout) window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.bannerEl.classList.add('hidden');
    }, 3400);
  }

  public showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    if (this.toastTimeout) window.clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 1800);
  }

  public update(params: {
    activeVehicle: Vehicle | null;
    speedKmh: number;
    streetName: string;
    promptText: string | null;
    money: number;
    wantedLevel: number;
    bustProgress: number;
    mission: ActiveMissionInfo | null;
    x: number;
    z: number;
    heading: number;
    vehicles: Vehicle[];
    npcCars: MinimapNpcDot[];
    policeUnits: MinimapNpcDot[];
    streamedRoads: RoadData[];
    streamStatus: string;
  }): void {
    const v = params.activeVehicle;
    this.modePill.textContent = v
      ? `${VEHICLE_ICONS[v.kind]} ${v.spec.label.toUpperCase()}`
      : '🚶 A PÉ';
    this.speedoEl.classList.toggle('hidden', !v);
    this.speedValEl.textContent = String(params.speedKmh);
    this.districtNameEl.textContent = params.streamStatus;
    this.streetNameEl.textContent = params.streetName;
    this.moneyEl.textContent = `R$ ${params.money.toLocaleString('pt-BR')}`;

    const stars = '★ '.repeat(params.wantedLevel) + '☆ '.repeat(5 - params.wantedLevel);
    this.starsEl.textContent = stars.trim();
    this.starsEl.classList.toggle('flashing', params.wantedLevel > 0);

    if (params.bustProgress > 0.05) {
      this.bustWrap.classList.remove('hidden');
      this.bustFill.style.width = `${Math.round(params.bustProgress * 100)}%`;
    } else {
      this.bustWrap.classList.add('hidden');
    }

    if (params.mission) {
      this.missionBox.classList.remove('hidden');
      this.missionTitle.textContent = params.mission.title;
      this.missionObj.textContent = params.mission.objective;
      const secs = Math.max(0, Math.ceil(params.mission.timeLeft));
      const mm = String(Math.floor(secs / 60)).padStart(2, '0');
      const ss = String(secs % 60).padStart(2, '0');
      this.missionTimer.textContent = `${mm}:${ss}`;
      this.missionProgress.textContent = params.mission.progressText;
    } else {
      this.missionBox.classList.add('hidden');
    }

    if (params.promptText) {
      this.actionPromptEl.innerHTML = params.promptText;
      this.actionPromptEl.classList.remove('hidden');
    } else {
      this.actionPromptEl.classList.add('hidden');
    }

    this.minimap.draw(
      params.x,
      params.z,
      params.heading,
      params.vehicles,
      v,
      params.npcCars,
      params.policeUnits,
      params.mission?.targetPos ?? null,
      params.streamedRoads
    );
  }
}
