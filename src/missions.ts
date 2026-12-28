import * as THREE from 'three';
import type { CityMapData, Vec2 } from './types';

export type MissionId = 'entrega-arena' | 'corrida-getulio' | 'fuga-pm';

export interface ActiveMissionInfo {
  id: MissionId;
  title: string;
  objective: string;
  timeLeft: number;
  reward: number;
  targetPos: Vec2 | null;
  progressText: string;
}

export class MissionSystem {
  public readonly group = new THREE.Group();
  public active: ActiveMissionInfo | null = null;

  private readonly beaconGroup: THREE.Group;
  private readonly ringMesh: THREE.Mesh;
  private readonly beamMesh: THREE.Mesh;
  private checkpoints: Vec2[] = [];
  private currentIndex = 0;
  private pulseTime = 0;

  private readonly desbPos: Vec2;
  private readonly catPos: Vec2;
  private readonly arenaPos: Vec2;

  constructor(data: CityMapData) {
    this.desbPos = data.landmarks.find((l) => l.id === 'desbravador')?.pos ?? [0, 0];
    this.catPos = data.landmarks.find((l) => l.id === 'catedral')?.pos ?? [80, 30];
    this.arenaPos = data.landmarks.find((l) => l.id === 'arena-conda')?.pos ?? [700, -60];

    // GTA-style glowing checkpoint beacon
    this.beaconGroup = new THREE.Group();
    const ringGeo = new THREE.TorusGeometry(4.2, 0.35, 10, 32);
    ringGeo.rotateX(Math.PI / 2);
    this.ringMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: '#facc15',
        emissiveIntensity: 2.2,
      })
    );
    this.ringMesh.position.y = 0.5;

    this.beamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.8, 42, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#facc15',
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.beamMesh.position.y = 21;

    this.beaconGroup.add(this.ringMesh, this.beamMesh);
    this.beaconGroup.visible = false;
    this.group.add(this.beaconGroup);
  }

  public startMission(id: MissionId, onPoliceWanted: (stars: number) => void): void {
    this.currentIndex = 0;

    if (id === 'entrega-arena') {
      const target: Vec2 = [this.arenaPos[0] - 78, this.arenaPos[1] + 5];
      this.checkpoints = [target];
      this.active = {
        id,
        title: 'Entrega Expressa: Arena Condá',
        objective: 'Leve o pedido até a entrada da Arena Condá antes do tempo acabar!',
        timeLeft: 65,
        reward: 1200,
        targetPos: target,
        progressText: '1 / 1',
      };
      this.showBeacon(target, '#22c55e');
    } else if (id === 'corrida-getulio') {
      this.checkpoints = [
        [this.desbPos[0], this.desbPos[1] - 180],
        [this.desbPos[0], this.desbPos[1] - 380],
        [this.desbPos[0], this.desbPos[1] - 60],
        [this.desbPos[0], this.desbPos[1] + 220],
        [this.catPos[0] - 24, this.catPos[1] + 20],
      ];
      this.active = {
        id,
        title: 'Corrida na Av. Getúlio Vargas',
        objective: 'Passe por todos os checkpoints em alta velocidade!',
        timeLeft: 75,
        reward: 1800,
        targetPos: this.checkpoints[0],
        progressText: `1 / ${this.checkpoints.length}`,
      };
      this.showBeacon(this.checkpoints[0], '#facc15');
    } else if (id === 'fuga-pm') {
      this.checkpoints = [];
      onPoliceWanted(3);
      this.active = {
        id,
        title: 'Fuga da PM-SC',
        objective: 'Despiste as viaturas da PM-SC ou sobreviva sem ser preso!',
        timeLeft: 25,
        reward: 2500,
        targetPos: null,
        progressText: 'SOBREVIVA',
      };
      this.beaconGroup.visible = false;
    }
  }

  public cancelMission(): void {
    this.active = null;
    this.checkpoints = [];
    this.beaconGroup.visible = false;
  }

  private showBeacon(pos: Vec2, colorHex: string): void {
    this.beaconGroup.position.set(pos[0], 0, pos[1]);
    this.beaconGroup.visible = true;
    (this.ringMesh.material as THREE.MeshStandardMaterial).color.set(colorHex);
    (this.ringMesh.material as THREE.MeshStandardMaterial).emissive.set(colorHex);
    (this.beamMesh.material as THREE.MeshBasicMaterial).color.set(colorHex);
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    policeWantedLevel: number
  ): { completed?: { title: string; reward: number }; failed?: string; checkpointHit?: boolean } {
    if (!this.active) return {};

    // Animate beacon
    if (this.beaconGroup.visible) {
      this.pulseTime += dt * 4;
      const scale = 1 + Math.sin(this.pulseTime) * 0.08;
      this.ringMesh.scale.set(scale, 1, scale);
    }

    this.active.timeLeft -= dt;

    // Special case: Fuga da PM wins when timer hits 0 OR player loses all stars!
    if (this.active.id === 'fuga-pm') {
      if (this.active.timeLeft <= 0 || policeWantedLevel === 0) {
        const res = { title: this.active.title, reward: this.active.reward };
        this.cancelMission();
        return { completed: res };
      }
      return {};
    }

    // Timeout failure for timed checkpoint missions
    if (this.active.timeLeft <= 0) {
      const title = this.active.title;
      this.cancelMission();
      return { failed: `${title} — Tempo esgotado!` };
    }

    // Check distance to active checkpoint
    const target = this.active.targetPos;
    if (target) {
      const dist = Math.hypot(playerX - target[0], playerZ - target[1]);
      if (dist < 10.5) {
        this.currentIndex++;
        if (this.currentIndex >= this.checkpoints.length) {
          const res = { title: this.active.title, reward: this.active.reward };
          this.cancelMission();
          return { completed: res };
        } else {
          const next = this.checkpoints[this.currentIndex];
          this.active.targetPos = next;
          this.active.progressText = `${this.currentIndex + 1} / ${this.checkpoints.length}`;
          this.showBeacon(next, '#facc15');
          return { checkpointHit: true };
        }
      }
    }

    return {};
  }
}

