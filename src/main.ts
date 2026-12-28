import * as THREE from 'three';
import type { CityMapData, TimeOfDay, WeatherType } from './types';
import { buildChapecoCity, type BuiltCity } from './cityBuilder';
import { Vehicle } from './vehicle';
import { Player } from './player';
import { GameHUD } from './hud';
import { TrafficSystem } from './traffic';
import { PedestrianSystem } from './pedestrians';
import { CityEnvironment } from './environment';
import { PoliceSystem } from './police';
import { MissionSystem, type MissionId } from './missions';
import { GameAudio } from './audio';
import { GraphicsPipeline } from './graphics';
import { OpenFreeMapStreamer } from './tileStreamer';

const audio = new GameAudio();

async function init() {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const playBtn = document.getElementById('play-btn') as HTMLButtonElement;
  const startOverlay = document.getElementById('start-overlay')!;
  const hudEl = document.getElementById('hud')!;

  const missionsModal = document.getElementById('missions-modal')!;
  const garageModal = document.getElementById('garage-modal')!;
  const garageMoneyEl = document.getElementById('garage-money')!;
  const garageVehicleEl = document.getElementById('garage-vehicle')!;
  const turboLvlEl = document.getElementById('turbo-lvl')!;
  const turboNextEl = document.getElementById('turbo-next')!;
  const turboPriceEl = document.getElementById('turbo-price')!;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 2200);
  const graphics = new GraphicsPipeline(renderer, scene, camera);

  const hemiLight = new THREE.HemisphereLight('#dbeafe', '#334155', 0.8);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fffbeb', 1.7);
  sunLight.position.set(160, 260, 120);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 700;
  const shadowSpan = 160;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Load real Chapecó OSM map data
  const res = await fetch('/data/chapeco-center.json');
  const mapData: CityMapData = await res.json();

  const city: BuiltCity = buildChapecoCity(mapData);
  scene.add(city.group);

  // Open-source live streaming for ALL of Chapecó via OpenFreeMap (MVT)
  const streamer = new OpenFreeMapStreamer({
    originLat: mapData.origin.lat,
    originLon: mapData.origin.lon,
    coreBounds: mapData.bounds,
    roadMaterial: city.roadMaterial,
    buildingMaterials: city.buildingMaterials,
  });
  scene.add(streamer.group);

  // Full Chapecó playable bounds (24 km x 24 km!)
  const worldBounds = { minX: -12000, maxX: 12000, minZ: -12000, maxZ: 12000 };

  // Phase 2 & 3 systems
  const env = new CityEnvironment(mapData);
  scene.add(env.group);

  const traffic = new TrafficSystem(mapData, 24);
  scene.add(traffic.group);

  const pedestrians = new PedestrianSystem(mapData, 36);
  scene.add(pedestrians.group);

  const police = new PoliceSystem();
  scene.add(police.group);

  const missions = new MissionSystem(mapData);
  scene.add(missions.group);

  // Spawn drivable vehicles around Centro de Chapecó
  const desbPos = mapData.landmarks.find((l) => l.id === 'desbravador')?.pos ?? [0, 0];
  const catPos = mapData.landmarks.find((l) => l.id === 'catedral')?.pos ?? [80, 30];
  const arenaPos = mapData.landmarks.find((l) => l.id === 'arena-conda')?.pos ?? [700, -60];

  const vehicles: Vehicle[] = [
    new Vehicle('#16a34a', desbPos[0] - 4, desbPos[1] + 28, 0, 'sports'),
    new Vehicle('#dc2626', desbPos[0] + 6, desbPos[1] + 34, 0, 'moto'),
    new Vehicle('#ffffff', desbPos[0] - 5, desbPos[1] + 50, 0, 'police'),
    new Vehicle('#f8fafc', catPos[0] - 24, catPos[1] + 24, Math.PI / 2, 'pickup'),
    new Vehicle('#0284c7', desbPos[0] + 5, desbPos[1] - 75, Math.PI, 'bus'),
    new Vehicle('#facc15', arenaPos[0] - 78, arenaPos[1] + 10, 0, 'sports'),
    new Vehicle('#0284c7', arenaPos[0] - 78, arenaPos[1] + 35, 0, 'bus'),
  ];
  for (const v of vehicles) scene.add(v.group);

  let activeVehicle: Vehicle | null = vehicles[0];
  const player = new Player(vehicles[0].position.x - 3, vehicles[0].position.z);
  scene.add(player.group);

  // Economy & state
  let money = 500;
  let driftTimer = 0;
  let hitHeatCooldown = 0;

  const times: TimeOfDay[] = ['day', 'sunset', 'night'];
  let timeIndex = 0;
  let weather: WeatherType = 'clear';

  function isModalOpen(): boolean {
    return !missionsModal.classList.contains('hidden') || !garageModal.classList.contains('hidden');
  }

  function closeModals(): void {
    missionsModal.classList.add('hidden');
    garageModal.classList.add('hidden');
  }

  function syncGarageUI(): void {
    garageMoneyEl.textContent = `R$ ${money.toLocaleString('pt-BR')}`;
    if (!activeVehicle) {
      garageVehicleEl.textContent = 'Entre em um veículo primeiro!';
      return;
    }
    garageVehicleEl.textContent = activeVehicle.spec.label;
    turboLvlEl.textContent = String(activeVehicle.turboLevel);
    if (activeVehicle.turboLevel >= 3) {
      turboNextEl.textContent = 'MAX';
      turboPriceEl.textContent = 'MÁXIMO';
    } else {
      turboNextEl.textContent = String(activeVehicle.turboLevel + 1);
      const price = activeVehicle.turboLevel === 1 ? 600 : 1200;
      turboPriceEl.textContent = `R$ ${price.toLocaleString('pt-BR')}`;
    }
  }

  function openMissions(): void {
    garageModal.classList.add('hidden');
    missionsModal.classList.toggle('hidden');
  }

  function openGarage(): void {
    if (!activeVehicle) {
      hud.showToast('Entre em um veículo para usar a Garagem!');
      return;
    }
    missionsModal.classList.add('hidden');
    syncGarageUI();
    garageModal.classList.toggle('hidden');
  }

  // Wire modal buttons
  document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModals());
  });

  document.querySelectorAll<HTMLButtonElement>('[data-mission]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.mission as MissionId;
      missions.startMission(id, (stars) => police.setWantedLevel(stars));
      closeModals();
      audio.playChime([440, 554, 659], 0.1);
      hud.showBanner('MISSÃO INICIADA', missions.active?.title ?? '');
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.color-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!activeVehicle) return;
      if (money < 200) {
        hud.showToast('Saldo insuficiente (precisa R$ 200)');
        return;
      }
      const hex = btn.dataset.color;
      if (!hex) return;
      money -= 200;
      activeVehicle.setPaintColor(hex);
      audio.playChime([523, 659], 0.08);
      syncGarageUI();
      hud.showToast('Pintura aplicada! -R$ 200');
    });
  });

  document.getElementById('btn-upgrade-turbo')!.addEventListener('click', () => {
    if (!activeVehicle) return;
    if (activeVehicle.turboLevel >= 3) {
      hud.showToast('Turbo já está no nível máximo!');
      return;
    }
    const price = activeVehicle.turboLevel === 1 ? 600 : 1200;
    if (money < price) {
      hud.showToast(`Saldo insuficiente (precisa R$ ${price})`);
      return;
    }
    money -= price;
    activeVehicle.upgradeTurbo();
    audio.playChime([523, 659, 784], 0.09);
    syncGarageUI();
    hud.showToast(`Turbo Nível ${activeVehicle.turboLevel} instalado!`);
  });

  document.getElementById('btn-clear-wanted')!.addEventListener('click', () => {
    if (police.wantedLevel === 0) {
      hud.showToast('Você não está sendo procurado pela PM-SC!');
      return;
    }
    if (money < 400) {
      hud.showToast('Saldo insuficiente (precisa R$ 400)');
      return;
    }
    money -= 400;
    police.clearWanted();
    audio.playChime([392, 523, 659], 0.1);
    syncGarageUI();
    closeModals();
    hud.showBanner('ESTRELAS LIMPAS!', 'Pay \'n\' Spray Chapecó (-R$ 400)');
  });

  function applyAtmosphere() {
    const tod = times[timeIndex];
    const isRain = weather === 'rain';
    const isNight = tod === 'night';
    const isSunset = tod === 'sunset';

    env.setRaining(isRain);
    graphics.updateAtmosphere(tod, weather);

    // Wet reflective asphalt when raining!
    city.roadMaterial.roughness = isRain ? 0.16 : 0.88;
    city.roadMaterial.metalness = isRain ? 0.38 : 0.08;
    city.roadMaterial.envMapIntensity = isRain ? 1.8 : 0.9;

    if (tod === 'day') {
      scene.fog = new THREE.Fog(isRain ? '#64748b' : '#bae6fd', isRain ? 65 : 280, isRain ? 340 : 1050);
      hemiLight.color.set(isRain ? '#94a3b8' : '#e0f2fe');
      hemiLight.groundColor.set('#334155');
      hemiLight.intensity = isRain ? 0.65 : 0.85;
      sunLight.color.set(isRain ? '#cbd5e1' : '#fffbeb');
      sunLight.intensity = isRain ? 0.75 : 1.75;
    } else if (tod === 'sunset') {
      scene.fog = new THREE.Fog(isRain ? '#6b4c47' : '#f59e0b', isRain ? 60 : 210, isRain ? 320 : 880);
      hemiLight.color.set(isRain ? '#cbd5e1' : '#fed7aa');
      hemiLight.groundColor.set('#3b0764');
      hemiLight.intensity = isRain ? 0.55 : 0.7;
      sunLight.color.set('#fdba74');
      sunLight.intensity = isRain ? 0.7 : 1.65;
    } else {
      scene.fog = new THREE.Fog('#0b1120', isRain ? 45 : 160, isRain ? 260 : 720);
      hemiLight.color.set('#1e3a8a');
      hemiLight.groundColor.set('#020617');
      hemiLight.intensity = 0.45;
      sunLight.color.set('#93c5fd');
      sunLight.intensity = 0.35;
    }

    for (const mat of city.buildingMaterials) {
      mat.emissiveIntensity = isNight ? 1.1 : isSunset || isRain ? 0.45 : 0.0;
    }
    for (const l of city.nightLights) {
      l.intensity = isNight ? 48 : isSunset || isRain ? 18 : 0;
    }
    city.lampBulbs.emissiveIntensity = isNight ? 2.4 : isSunset || isRain ? 1.1 : 0.1;
    for (const v of vehicles) {
      v.setHeadlights(isNight ? 34 : isSunset || isRain ? 14 : 0);
    }

    hud.setTimeLabel(tod);
    hud.setWeatherLabel(weather);
  }

  function teleportToLandmark(id: string) {
    let tx = desbPos[0] - 8;
    let tz = desbPos[1] + 24;
    let heading = 0;

    if (id === 'terminal') {
      tx = desbPos[0] - 12;
      tz = desbPos[1] - 180;
    } else if (id === 'ecoparque') {
      tx = desbPos[0] - 165;
      tz = desbPos[1] - 160;
      heading = Math.PI / 2;
    } else if (id === 'shopping') {
      const [sx, sz] = streamer.lonLatToWorld(-52.6258, -27.0897);
      tx = sx;
      tz = sz;
    } else if (id === 'efapi') {
      const [ex, ez] = streamer.lonLatToWorld(-52.6656, -27.0928);
      tx = ex;
      tz = ez;
    } else if (id === 'aeroporto') {
      const [ax, az] = streamer.lonLatToWorld(-52.6565, -27.134);
      tx = ax;
      tz = az;
    } else {
      const lm = mapData.landmarks.find((l) => l.id === id);
      if (!lm) return;
      const offsetX = id === 'arena-conda' ? -78 : -8;
      const offsetZ = id === 'arena-conda' ? 0 : 24;
      tx = lm.pos[0] + offsetX;
      tz = lm.pos[1] + offsetZ;
      heading = id === 'arena-conda' ? -Math.PI / 2 : 0;
    }

    if (activeVehicle) {
      activeVehicle.position.set(tx, 0, tz);
      activeVehicle.speed = 0;
      activeVehicle.lateralSpeed = 0;
      activeVehicle.heading = heading;
    } else {
      player.position.set(tx, 0, tz);
    }
  }

  function cycleRadioStation() {
    const st = audio.cycleRadio();
    hud.setRadioLabel(st.name);
    hud.showToast(st.name);
  }

  const hud = new GameHUD(mapData, {
    onCycleTime: () => {
      timeIndex = (timeIndex + 1) % times.length;
      applyAtmosphere();
    },
    onToggleWeather: () => {
      weather = weather === 'clear' ? 'rain' : 'clear';
      applyAtmosphere();
    },
    onTeleport: teleportToLandmark,
    onOpenMissions: openMissions,
    onOpenGarage: openGarage,
    onCancelMission: () => {
      missions.cancelMission();
      hud.showToast('Missão cancelada');
    },
    onCycleRadio: cycleRadioStation,
    onToggleMute: () => {
      const muted = audio.toggleMute();
      hud.setMutedLabel(muted);
      hud.showToast(muted ? '🔇 Som desativado' : '🔊 Som ativado');
    },
  });
  applyAtmosphere();

  playBtn.disabled = false;
  playBtn.textContent = 'ENTRAR EM CHAPECÓ ▶';

  let started = false;
  let cinematicMode = false;

  function toggleCinematicMode() {
    cinematicMode = !cinematicMode;
    hudEl.classList.toggle('hidden', cinematicMode);
  }

  document.getElementById('btn-cine')?.addEventListener('click', (e) => {
    (e.currentTarget as HTMLButtonElement).blur();
    toggleCinematicMode();
  });

  playBtn.addEventListener('click', () => {
    started = true;
    audio.init();
    startOverlay.classList.add('hidden');
    hudEl.classList.remove('hidden');
  });

  const keys = new Set<string>();
  let camYawOffset = 0;
  let camPitch = 0.26;
  let dragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    keys.add(code);
    if (!started) return;

    if (code === 'Escape') {
      closeModals();
      return;
    }
    if (code === 'KeyM') {
      openMissions();
      return;
    }
    if (code === 'KeyG') {
      openGarage();
      return;
    }
    if (isModalOpen()) return;

    if (code === 'KeyF' || code === 'KeyE') {
      toggleVehicle();
    } else if (code === 'KeyT') {
      timeIndex = (timeIndex + 1) % times.length;
      applyAtmosphere();
    } else if (code === 'KeyC') {
      weather = weather === 'clear' ? 'rain' : 'clear';
      applyAtmosphere();
    } else if (code === 'KeyQ') {
      cycleRadioStation();
    } else if (code === 'KeyV') {
      toggleCinematicMode();
    } else if (code === 'KeyH' && activeVehicle) {
      if (activeVehicle.kind === 'police') {
        activeVehicle.sirenActive = !activeVehicle.sirenActive;
      }
      audio.playHorn(activeVehicle.kind === 'police');
    } else if (code === 'KeyR' && activeVehicle) {
      activeVehicle.speed = 0;
      activeVehicle.lateralSpeed = 0;
      activeVehicle.position.x = desbPos[0] - 4;
      activeVehicle.position.z = desbPos[1] + 28;
      activeVehicle.heading = 0;
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  // Mobile Touch button bindings
  document.querySelectorAll<HTMLButtonElement>('#touch-controls [data-key]').forEach((btn) => {
    const code = btn.dataset.key!;
    const press = (ev: Event) => {
      ev.preventDefault();
      keys.add(code);
    };
    const release = (ev: Event) => {
      ev.preventDefault();
      keys.delete(code);
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointerleave', release);
    btn.addEventListener('pointercancel', release);
  });
  document.getElementById('touch-enter')?.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    if (started && !isModalOpen()) toggleVehicle();
  });

  canvas.addEventListener('mousedown', (e) => {
    if (!started || isModalOpen()) return;
    dragging = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  });

  window.addEventListener('mouseup', () => {
    dragging = false;
  });

  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    camYawOffset -= dx * 0.006;
    camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.004, 0.08, 0.95);
  });

  function findNearbyVehicle(maxDist = 5.5): Vehicle | null {
    let best: Vehicle | null = null;
    let bestD = maxDist;
    for (const v of vehicles) {
      const d = Math.hypot(v.position.x - player.position.x, v.position.z - player.position.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  function toggleVehicle() {
    if (activeVehicle) {
      const sideX = -Math.cos(activeVehicle.heading) * activeVehicle.spec.exitOffset;
      const sideZ = Math.sin(activeVehicle.heading) * activeVehicle.spec.exitOffset;
      player.position.set(activeVehicle.position.x + sideX, 0, activeVehicle.position.z + sideZ);
      player.heading = activeVehicle.heading;
      player.setVisible(true);
      activeVehicle = null;
      camYawOffset = 0;
    } else {
      const near = findNearbyVehicle(5.8);
      if (near) {
        activeVehicle = near;
        player.setVisible(false);
        camYawOffset = 0;
      }
    }
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    graphics.resize(window.innerWidth, window.innerHeight);
  });

  let lastTime = performance.now();
  let streetTimer = 0;
  let currentStreet = 'Av. Getúlio Vargas';
  const smoothCamPos = new THREE.Vector3(desbPos[0] - 4, 8, desbPos[1] + 42);
  const smoothCamLook = new THREE.Vector3(desbPos[0] - 4, 2, desbPos[1] + 24);
  let camYaw = 0;

  function animate(now: number) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (hitHeatCooldown > 0) hitHeatCooldown -= dt;

    if (started && !isModalOpen()) {
      const forward = keys.has('KeyW') || keys.has('ArrowUp');
      const backward = keys.has('KeyS') || keys.has('ArrowDown');
      const left = keys.has('KeyA') || keys.has('ArrowLeft');
      const right = keys.has('KeyD') || keys.has('ArrowRight');
      const space = keys.has('Space');
      const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');

      const activeColliders = city.colliders.concat(streamer.getStreamedColliders());

      for (const v of vehicles) {
        if (v === activeVehicle) {
          v.update(
            dt,
            { forward, backward, left, right, handbrake: space, turbo: shift },
            activeColliders,
            worldBounds
          );

          // Drift reward combo
          if (space && Math.abs(v.speed) > 9 && Math.abs(v.steerAngle) > 0.25) {
            driftTimer += dt;
            if (driftTimer >= 1.25) {
              driftTimer = 0;
              money += 50;
              hud.showToast('+R$ 50 DRIFT!');
            }
          } else {
            driftTimer = Math.max(0, driftTimer - dt * 2);
          }

          // Collide with NPC traffic -> raises police wanted stars!
          const bump = traffic.resolvePlayerCollision(v.position.x, v.position.z, v.spec.radius);
          if (bump.hit) {
            const impactSpeed = Math.abs(v.speed);
            v.position.x += bump.pushX;
            v.position.z += bump.pushZ;
            v.speed *= 0.55;
            if (impactSpeed > 7 && hitHeatCooldown <= 0) {
              hitHeatCooldown = 2.0;
              police.addHeat(impactSpeed > 18 ? 90 : 55);
              hud.showToast('🚔 Infração! PM-SC acionada!');
            }
          }
        } else {
          v.update(dt, null, activeColliders, worldBounds);
        }
      }

      if (!activeVehicle) {
        player.update(
          dt,
          { forward, backward, left, right, sprint: shift, jump: space },
          camYaw,
          activeColliders,
          worldBounds
        );
      }
    }

    const targetPos = activeVehicle ? activeVehicle.position : player.position;
    const targetHeading = activeVehicle ? activeVehicle.heading : player.heading;
    const targetSpeed = activeVehicle ? Math.abs(activeVehicle.speed) : 0;

    // Stream OpenFreeMap 3D city tiles around the player in real time!
    streamer.update(targetPos.x, targetPos.z);

    // Keep ground plane centered under player (snapped to 100m grid so texture stays steady)
    city.groundMesh.position.set(
      Math.round(targetPos.x / 100) * 100,
      0,
      Math.round(targetPos.z / 100) * 100
    );

    // Update city life
    env.update(dt, targetPos.x, targetPos.z);
    traffic.update(dt, targetPos.x, targetPos.z, env);
    pedestrians.update(dt, targetPos.x, targetPos.z, targetSpeed);

    // Update Police & Missions when playing
    if (started && !isModalOpen()) {
      const polRes = police.update(
        dt,
        targetPos.x,
        targetPos.z,
        targetSpeed,
        city.colliders.concat(streamer.getStreamedColliders()),
        worldBounds
      );
      if (polRes.hitPlayer && activeVehicle) {
        activeVehicle.position.x += polRes.pushX;
        activeVehicle.position.z += polRes.pushZ;
        activeVehicle.speed *= 0.65;
      }
      if (polRes.busted) {
        const fine = Math.min(money, 250);
        money -= fine;
        missions.cancelMission();
        teleportToLandmark('desbravador');
        audio.playChime([260, 220, 180], 0.18);
        hud.showBanner('PRESO!', `Fiança na Delegacia: -R$ ${fine}`, true);
      } else if (polRes.escaped) {
        money += 150;
        audio.playChime([523, 659, 784], 0.12);
        hud.showBanner('FUGA CONCLUÍDA!', 'Você despistou a PM-SC (+R$ 150)');
      }

      const misRes = missions.update(dt, targetPos.x, targetPos.z, police.wantedLevel);
      if (misRes.checkpointHit) {
        audio.playChime([660, 880], 0.08);
        hud.showToast('✓ Checkpoint!');
      } else if (misRes.completed) {
        money += misRes.completed.reward;
        if (misRes.completed.title.includes('Fuga')) police.clearWanted();
        audio.playChime([523, 659, 784, 1046], 0.12);
        hud.showBanner(
          'MISSÃO CONCLUÍDA!',
          `${misRes.completed.title} (+R$ ${misRes.completed.reward.toLocaleString('pt-BR')})`
        );
      } else if (misRes.failed) {
        audio.playChime([300, 240, 190], 0.16);
        hud.showBanner('MISSÃO FALHOU', misRes.failed, true);
      }

      // Dynamic Web Audio update (engine, drift screech, siren, Rádio Chapecó)
      const isDrifting =
        Boolean(activeVehicle) &&
        keys.has('Space') &&
        Math.abs(activeVehicle!.speed) > 8 &&
        Math.abs(activeVehicle!.steerAngle) > 0.2;
      const sirenOn =
        police.wantedLevel > 0 ||
        Boolean(activeVehicle && activeVehicle.kind === 'police' && activeVehicle.sirenActive);

      audio.update({
        dt,
        inVehicle: Boolean(activeVehicle),
        vehicleKind: activeVehicle?.kind ?? null,
        speed: activeVehicle?.speed ?? 0,
        drifting: isDrifting,
        turbo: keys.has('ShiftLeft') || keys.has('ShiftRight'),
        sirenOn,
      });
    }

    // Camera follow
    if (!dragging && activeVehicle && Math.abs(activeVehicle.speed) > 1.5) {
      camYawOffset = THREE.MathUtils.lerp(camYawOffset, 0, Math.min(1, dt * 2.5));
    }

    const desiredYaw = targetHeading + camYawOffset;
    if (activeVehicle) {
      let diff = desiredYaw - camYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      camYaw += diff * Math.min(1, dt * 5.5);
    } else {
      camYaw = targetHeading + camYawOffset;
    }

    const baseDist = activeVehicle ? activeVehicle.spec.camDist : 6.2;
    const baseHeight = activeVehicle ? activeVehicle.spec.camHeight : 2.6;
    const camDist = activeVehicle
      ? baseDist + Math.min(3.5, Math.abs(activeVehicle.speed) * 0.08)
      : baseDist;
    const camHeight = baseHeight + camPitch * (activeVehicle ? 6.5 : 4.5);

    const idealCamX = targetPos.x + Math.sin(camYaw) * camDist;
    const idealCamZ = targetPos.z + Math.cos(camYaw) * camDist;
    const idealCamY = targetPos.y + camHeight;

    smoothCamPos.lerp(new THREE.Vector3(idealCamX, idealCamY, idealCamZ), Math.min(1, dt * 8));
    const lookTarget = new THREE.Vector3(
      targetPos.x - Math.sin(camYaw) * (activeVehicle ? 4 : 1.5),
      targetPos.y + (activeVehicle ? 1.8 : 1.5),
      targetPos.z - Math.cos(camYaw) * (activeVehicle ? 4 : 1.5)
    );
    smoothCamLook.lerp(lookTarget, Math.min(1, dt * 10));

    camera.position.copy(smoothCamPos);
    camera.lookAt(smoothCamLook);

    sunLight.target.position.set(targetPos.x, 0, targetPos.z);
    if (times[timeIndex] === 'day') {
      sunLight.position.set(targetPos.x + 120, 220, targetPos.z + 90);
    } else if (times[timeIndex] === 'sunset') {
      sunLight.position.set(targetPos.x - 180, 75, targetPos.z - 80);
    } else {
      sunLight.position.set(targetPos.x - 90, 180, targetPos.z + 90);
    }

    streetTimer += dt;
    if (streetTimer > 0.35) {
      streetTimer = 0;
      const inCore =
        targetPos.x > mapData.bounds.minX &&
        targetPos.x < mapData.bounds.maxX &&
        targetPos.z > mapData.bounds.minZ &&
        targetPos.z < mapData.bounds.maxZ;
      currentStreet = inCore
        ? city.findNearestStreet(targetPos.x, targetPos.z)
        : streamer.findNearestStreet(targetPos.x, targetPos.z) ?? 'Chapecó — SC';
    }

    let promptText: string | null = null;
    if (!activeVehicle) {
      const near = findNearbyVehicle(5.8);
      if (near) {
        promptText = `Pressione <kbd>F</kbd> para entrar: <strong>${near.spec.label}</strong>`;
      }
    }

    if (started) {
      hud.update({
        activeVehicle,
        speedKmh: activeVehicle ? activeVehicle.getKmh() : 0,
        streetName: currentStreet,
        promptText,
        money,
        wantedLevel: police.wantedLevel,
        bustProgress: police.bustProgress,
        mission: missions.active,
        x: targetPos.x,
        z: targetPos.z,
        heading: targetHeading,
        vehicles,
        npcCars: traffic.cars,
        policeUnits: police.units,
        streamedRoads: streamer.getStreamedRoads(),
        streamStatus:
          streamer.loadingCount > 0
            ? `CHAPECÓ-SC • ⏳ CARREGANDO BAIRRO (${streamer.loadedCount} SETORES)`
            : `CHAPECÓ-SC • 🗺 ${streamer.loadedCount} SETORES ATIVOS`,
      });
    }

    graphics.render();
  }

  requestAnimationFrame(animate);
}

init().catch((err) => {
  console.error('Erro ao iniciar GTA Chapecó:', err);
  const btn = document.getElementById('play-btn');
  if (btn) btn.textContent = 'Erro ao carregar mapa — veja o console';
});
