import * as THREE from 'three';
import type { ColliderBox } from './types';

export interface PoliceUnit {
  group: THREE.Group;
  x: number;
  z: number;
  heading: number;
  speed: number;
  redMat: THREE.MeshStandardMaterial;
  blueMat: THREE.MeshStandardMaterial;
  light: THREE.PointLight;
}

function createPoliceCruiser(): {
  group: THREE.Group;
  redMat: THREE.MeshStandardMaterial;
  blueMat: THREE.MeshStandardMaterial;
  light: THREE.PointLight;
} {
  const group = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.35, metalness: 0.3 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.7 });
  const redStripe = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.4 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.85 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.78, 4.6), whiteMat);
  body.position.y = 0.8;
  body.castShadow = true;
  group.add(body);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 4.64), redStripe);
  stripe.position.y = 0.86;
  group.add(stripe);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.7, 2.3), darkMat);
  cabin.position.set(0, 1.48, 0.15);
  cabin.castShadow = true;
  group.add(cabin);

  const redMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#ef4444',
    emissiveIntensity: 3.0,
  });
  const blueMat = new THREE.MeshStandardMaterial({
    color: '#3b82f6',
    emissive: '#3b82f6',
    emissiveIntensity: 0.4,
  });

  const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 0.28), redMat);
  ledL.position.set(-0.34, 1.96, 0.05);
  const ledR = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 0.28), blueMat);
  ledR.position.set(0.34, 1.96, 0.05);
  group.add(ledL, ledR);

  const light = new THREE.PointLight('#ef4444', 14, 28);
  light.position.set(0, 2.5, 0.05);
  group.add(light);

  const wGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 10);
  wGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-1.08, -1.45],
    [1.08, -1.45],
    [-1.08, 1.45],
    [1.08, 1.45],
  ]) {
    const w = new THREE.Mesh(wGeo, wheelMat);
    w.position.set(wx, 0.38, wz);
    group.add(w);
  }

  return { group, redMat, blueMat, light };
}

export class PoliceSystem {
  public readonly group = new THREE.Group();
  public readonly units: PoliceUnit[] = [];
  public wantedLevel = 0; // 0..5
  public heat = 0; // internal points
  public cooldownTimer = 0;
  public bustProgress = 0; // 0..1

  private sirenPhase = 0;

  public addHeat(amount: number): void {
    this.heat = Math.min(500, this.heat + amount);
    this.wantedLevel = Math.min(5, Math.max(this.wantedLevel, Math.ceil(this.heat / 80)));
    this.cooldownTimer = 14 + this.wantedLevel * 3;
  }

  public setWantedLevel(level: number): void {
    this.wantedLevel = THREE.MathUtils.clamp(level, 0, 5);
    this.heat = this.wantedLevel * 80;
    this.cooldownTimer = this.wantedLevel > 0 ? 18 : 0;
    this.bustProgress = 0;
    if (this.wantedLevel === 0) {
      this.clearUnits();
    }
  }

  public clearWanted(): void {
    this.setWantedLevel(0);
  }

  private clearUnits(): void {
    for (const u of this.units) {
      this.group.remove(u.group);
    }
    this.units.length = 0;
    this.bustProgress = 0;
  }

  private spawnUnitNear(px: number, pz: number, bounds: { minX: number; maxX: number; minZ: number; maxZ: number }): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 65 + Math.random() * 35;
    const sx = THREE.MathUtils.clamp(px + Math.cos(angle) * dist, bounds.minX + 20, bounds.maxX - 20);
    const sz = THREE.MathUtils.clamp(pz + Math.sin(angle) * dist, bounds.minZ + 20, bounds.maxZ - 20);

    const { group, redMat, blueMat, light } = createPoliceCruiser();
    group.position.set(sx, 0, sz);
    this.group.add(group);

    this.units.push({
      group,
      x: sx,
      z: sz,
      heading: 0,
      speed: 14,
      redMat,
      blueMat,
      light,
    });
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerSpeed: number,
    colliders: ColliderBox[],
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): { busted: boolean; hitPlayer: boolean; pushX: number; pushZ: number; escaped: boolean } {
    if (this.wantedLevel === 0) {
      if (this.units.length > 0) this.clearUnits();
      return { busted: false, hitPlayer: false, pushX: 0, pushZ: 0, escaped: false };
    }

    // Spawn units matching wanted level (1 star -> 1 unit, up to 5 units)
    const desiredUnits = Math.min(5, this.wantedLevel);
    while (this.units.length < desiredUnits) {
      this.spawnUnitNear(playerX, playerZ, bounds);
    }

    this.sirenPhase += dt * 9;
    const redOn = Math.sin(this.sirenPhase) > 0;

    let closestDist = Infinity;
    let hitPlayer = false;
    let pushX = 0;
    let pushZ = 0;

    const chaseSpeed = 19 + this.wantedLevel * 3.4;

    for (const u of this.units) {
      // Flash giroflex
      u.redMat.emissiveIntensity = redOn ? 3.8 : 0.2;
      u.blueMat.emissiveIntensity = redOn ? 0.2 : 3.8;
      u.light.color.set(redOn ? '#ef4444' : '#3b82f6');

      const dx = playerX - u.x;
      const dz = playerZ - u.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (dist < closestDist) closestDist = dist;

      // Steer smoothly toward player
      const desiredHeading = Math.atan2(-dx, -dz);
      let diff = desiredHeading - u.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      u.heading += diff * Math.min(1, dt * 3.8);

      const targetSpd = dist < 9 ? Math.max(8, playerSpeed + 4) : chaseSpeed;
      u.speed = THREE.MathUtils.lerp(u.speed, targetSpd, Math.min(1, dt * 3.2));

      let nx = THREE.MathUtils.clamp(u.x - Math.sin(u.heading) * u.speed * dt, bounds.minX + 12, bounds.maxX - 12);
      let nz = THREE.MathUtils.clamp(u.z - Math.cos(u.heading) * u.speed * dt, bounds.minZ + 12, bounds.maxZ - 12);

      // Slide along buildings
      const r = 2.0;
      for (const box of colliders) {
        if (nx + r > box.minX && nx - r < box.maxX && nz + r > box.minZ && nz - r < box.maxZ) {
          const oL = nx + r - box.minX;
          const oR = box.maxX - (nx - r);
          const oT = nz + r - box.minZ;
          const oB = box.maxZ - (nz - r);
          const minO = Math.min(oL, oR, oT, oB);
          if (minO === oL) nx = box.minX - r;
          else if (minO === oR) nx = box.maxX + r;
          else if (minO === oT) nz = box.minZ - r;
          else nz = box.maxZ + r;
          u.speed *= 0.65;
        }
      }

      u.x = nx;
      u.z = nz;
      u.group.position.set(u.x, 0, u.z);
      u.group.rotation.y = u.heading;

      // Check collision with player
      if (dist < 4.2) {
        hitPlayer = true;
        pushX += (dx / dist) * (4.2 - dist);
        pushZ += (dz / dist) * (4.2 - dist);
      }
    }

    // Bust logic: police right next to slow/stopped player
    if (closestDist < 8.5 && Math.abs(playerSpeed) < 3.5) {
      this.bustProgress += dt * 0.42; // ~2.4s to get busted
      if (this.bustProgress >= 1) {
        this.clearWanted();
        return { busted: true, hitPlayer, pushX, pushZ, escaped: false };
      }
    } else {
      this.bustProgress = Math.max(0, this.bustProgress - dt * 0.6);
    }

    // Escape cooldown if player gets far from police
    if (closestDist > 95) {
      this.cooldownTimer -= dt * 1.4;
      if (this.cooldownTimer <= 0) {
        this.clearWanted();
        return { busted: false, hitPlayer, pushX, pushZ, escaped: true };
      }
    } else {
      this.cooldownTimer = Math.min(18, this.cooldownTimer + dt * 0.4);
    }

    return { busted: false, hitPlayer, pushX, pushZ, escaped: false };
  }
}

