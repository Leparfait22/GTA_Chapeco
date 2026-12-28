import * as THREE from 'three';
import type { CityMapData, Vec2 } from './types';

interface TrafficCar {
  group: THREE.Group;
  route: Vec2[];
  segIndex: number;
  t: number; // 0..1 along current segment
  forward: boolean;
  speed: number;
  targetSpeed: number;
  laneOffset: number;
  heading: number;
  x: number;
  z: number;
}

export interface TrafficLightQuery {
  shouldStop: (x: number, z: number, dirX: number, dirZ: number) => boolean;
}

const NPC_COLORS = [
  '#e2e8f0',
  '#94a3b8',
  '#1e293b',
  '#b91c1c',
  '#1d4ed8',
  '#15803d',
  '#d97706',
  '#475569',
];

function createNpcCarMesh(colorHex: string, isPickup: boolean): THREE.Group {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.45 });
  const glass = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.85 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.85 });
  const hlMat = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fef08a', emissiveIntensity: 1.2 });
  const tlMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.9 });

  const len = isPickup ? 4.8 : 4.2;
  const h = isPickup ? 0.85 : 0.7;

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, h, len), paint);
  body.position.y = isPickup ? 0.9 : 0.75;
  body.castShadow = true;
  g.add(body);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.78, 0.65, isPickup ? 1.85 : 2.1),
    glass
  );
  cabin.position.set(0, isPickup ? 1.62 : 1.38, isPickup ? -0.45 : 0.15);
  cabin.castShadow = true;
  g.add(cabin);

  // Headlights (-Z) & taillights (+Z)
  for (const side of [-0.68, 0.68]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.08), hlMat);
    hl.position.set(side, isPickup ? 0.95 : 0.8, -len / 2 - 0.02);
    g.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.08), tlMat);
    tl.position.set(side, isPickup ? 0.95 : 0.8, len / 2 + 0.02);
    g.add(tl);
  }

  const wGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 10);
  wGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-1.0, -1.35],
    [1.0, -1.35],
    [-1.0, 1.35],
    [1.0, 1.35],
  ]) {
    const w = new THREE.Mesh(wGeo, wheelMat);
    w.position.set(wx, 0.38, wz);
    g.add(w);
  }

  return g;
}

export class TrafficSystem {
  public readonly group = new THREE.Group();
  public readonly cars: TrafficCar[] = [];

  constructor(data: CityMapData, count = 24) {
    // Pick major/long roads in Chapecó for realistic traffic flow
    const candidateRoutes: Vec2[][] = [];

    for (const road of data.roads) {
      if (road.points.length < 2) continue;
      const isMajor =
        road.type === 'primary' ||
        road.type === 'secondary' ||
        road.type === 'tertiary' ||
        road.type === 'trunk' ||
        road.name.toLowerCase().includes('getúlio vargas') ||
        road.name.toLowerCase().includes('nereu ramos') ||
        road.name.toLowerCase().includes('fernando machado') ||
        road.name.toLowerCase().includes('clevelândia');

      if (!isMajor) continue;

      let totalLen = 0;
      for (let i = 0; i < road.points.length - 1; i++) {
        totalLen += Math.hypot(
          road.points[i + 1][0] - road.points[i][0],
          road.points[i + 1][1] - road.points[i][1]
        );
      }
      if (totalLen >= 110) {
        candidateRoutes.push(road.points);
      }
    }

    // Fallback: main north-south corridor on Av. Getúlio Vargas
    if (candidateRoutes.length === 0) {
      candidateRoutes.push([
        [0, -450],
        [0, 450],
      ]);
    }

    for (let i = 0; i < count; i++) {
      const route = candidateRoutes[i % candidateRoutes.length];
      const forward = i % 2 === 0;
      const segCount = route.length - 1;
      const segIndex = (i * 3) % segCount;
      const t = ((i * 0.37) % 0.85) + 0.05;
      const color = NPC_COLORS[i % NPC_COLORS.length];
      const isPickup = i % 4 === 0;
      const mesh = createNpcCarMesh(color, isPickup);
      this.group.add(mesh);

      const car: TrafficCar = {
        group: mesh,
        route,
        segIndex,
        t,
        forward,
        speed: 9 + (i % 5) * 1.6,
        targetSpeed: 10 + (i % 5) * 1.6,
        laneOffset: 2.8,
        heading: 0,
        x: 0,
        z: 0,
      };
      this.syncCarTransform(car);
      this.cars.push(car);
    }
  }

  private syncCarTransform(car: TrafficCar): void {
    const pA = car.route[car.segIndex];
    const pB = car.route[car.segIndex + 1];
    const from = car.forward ? pA : pB;
    const to = car.forward ? pB : pA;

    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;

    // Right-hand lane offset
    const rightX = -uz;
    const rightZ = ux;

    car.x = from[0] + dx * car.t + rightX * car.laneOffset;
    car.z = from[1] + dz * car.t + rightZ * car.laneOffset;
    car.heading = Math.atan2(-ux, -uz);

    car.group.position.set(car.x, 0, car.z);
    car.group.rotation.y = car.heading;
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    lights: TrafficLightQuery
  ): void {
    for (const car of this.cars) {
      const pA = car.route[car.segIndex];
      const pB = car.route[car.segIndex + 1];
      const from = car.forward ? pA : pB;
      const to = car.forward ? pB : pA;

      const dx = to[0] - from[0];
      const dz = to[1] - from[1];
      const segLen = Math.hypot(dx, dz) || 1;
      const ux = dx / segLen;
      const uz = dz / segLen;

      // Check obstacle (player) ahead
      let blocked = false;
      const pdx = playerX - car.x;
      const pdz = playerZ - car.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist < 13) {
        const dot = (pdx * ux + pdz * uz) / (pDist || 1);
        if (dot > 0.62) blocked = true;
      }

      // Check red traffic light ahead
      if (!blocked && lights.shouldStop(car.x, car.z, ux, uz)) {
        blocked = true;
      }

      // Check another NPC car directly ahead
      if (!blocked) {
        for (const other of this.cars) {
          if (other === car) continue;
          const odx = other.x - car.x;
          const odz = other.z - car.z;
          const oDist = Math.hypot(odx, odz);
          if (oDist < 9.5) {
            const dot = (odx * ux + odz * uz) / (oDist || 1);
            if (dot > 0.78) {
              blocked = true;
              break;
            }
          }
        }
      }

      const desired = blocked ? 0 : car.targetSpeed;
      car.speed = THREE.MathUtils.lerp(car.speed, desired, Math.min(1, dt * (blocked ? 7 : 2.5)));

      car.t += (car.speed * dt) / segLen;

      if (car.t >= 1) {
        car.t -= 1;
        if (car.forward) {
          if (car.segIndex < car.route.length - 2) {
            car.segIndex++;
          } else {
            // Turn around onto opposite lane
            car.forward = false;
            car.t = 0;
          }
        } else {
          if (car.segIndex > 0) {
            car.segIndex--;
          } else {
            car.forward = true;
            car.t = 0;
          }
        }
      }

      this.syncCarTransform(car);
    }
  }

  /** Soft bump collision between player vehicle and NPC traffic */
  public resolvePlayerCollision(
    px: number,
    pz: number,
    pRadius: number
  ): { hit: boolean; pushX: number; pushZ: number } {
    for (const car of this.cars) {
      const dx = px - car.x;
      const dz = pz - car.z;
      const minDist = pRadius + 2.0;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.01 && dist < minDist) {
        const overlap = minDist - dist;
        car.speed = 0;
        return {
          hit: true,
          pushX: (dx / dist) * overlap,
          pushZ: (dz / dist) * overlap,
        };
      }
    }
    return { hit: false, pushX: 0, pushZ: 0 };
  }
}

