import * as THREE from 'three';
import type { CityMapData, Vec2 } from './types';

interface Pedestrian {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  waypoints: Vec2[];
  wpIndex: number;
  forward: boolean;
  speed: number;
  phase: number;
  x: number;
  z: number;
  heading: number;
}

const SHIRT_COLORS = [
  '#16a34a', // Chapecoense green
  '#15803d',
  '#f8fafc',
  '#ef4444',
  '#2563eb',
  '#f59e0b',
  '#7c3aed',
  '#ec4899',
];

function createPedestrianMesh(shirtColor: string, skinColor: string): {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
} {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.8 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.88 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.7, 0.32), shirtMat);
  torso.position.y = 1.1;
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), skinMat);
  head.position.y = 1.65;
  head.castShadow = true;
  group.add(head);

  const armGeo = new THREE.BoxGeometry(0.18, 0.6, 0.18);
  armGeo.translate(0, -0.24, 0);
  const leftArm = new THREE.Mesh(armGeo, skinMat);
  leftArm.position.set(-0.37, 1.38, 0);
  const rightArm = new THREE.Mesh(armGeo, skinMat);
  rightArm.position.set(0.37, 1.38, 0);
  group.add(leftArm, rightArm);

  const legGeo = new THREE.BoxGeometry(0.2, 0.72, 0.2);
  legGeo.translate(0, -0.32, 0);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.15, 0.74, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.15, 0.74, 0);
  group.add(leftLeg, rightLeg);

  return { group, leftLeg, rightLeg, leftArm, rightArm };
}

export class PedestrianSystem {
  public readonly group = new THREE.Group();
  private readonly peds: Pedestrian[] = [];

  constructor(data: CityMapData, count = 34) {
    const desb = data.landmarks.find((l) => l.id === 'desbravador')?.pos ?? [0, 0];
    const cat = data.landmarks.find((l) => l.id === 'catedral')?.pos ?? [80, 30];
    const arena = data.landmarks.find((l) => l.id === 'arena-conda')?.pos ?? [700, -60];

    // Curated sidewalk & plaza loops around Centro de Chapecó
    const routes: Vec2[][] = [
      // Av. Getúlio Vargas West sidewalk
      [
        [desb[0] - 10, desb[1] - 260],
        [desb[0] - 10, desb[1] + 240],
      ],
      // Av. Getúlio Vargas East sidewalk
      [
        [desb[0] + 10, desb[1] + 240],
        [desb[0] + 10, desb[1] - 260],
      ],
      // Praça Coronel Bertaso / Catedral loop
      [
        [cat[0] - 28, cat[1] - 24],
        [cat[0] + 28, cat[1] - 24],
        [cat[0] + 28, cat[1] + 28],
        [cat[0] - 28, cat[1] + 28],
      ],
      // Rua Clevelândia / Arena Condá sidewalk
      [
        [arena[0] - 75, arena[1] - 58],
        [arena[0] + 72, arena[1] - 58],
        [arena[0] + 72, arena[1] + 58],
        [arena[0] - 75, arena[1] + 58],
      ],
      // Cross street near Desbravador
      [
        [desb[0] - 180, desb[1] + 14],
        [desb[0] + 180, desb[1] + 14],
      ],
      [
        [desb[0] + 180, desb[1] - 90],
        [desb[0] - 180, desb[1] - 90],
      ],
    ];

    const skins = ['#f1c27d', '#e0ac69', '#c68642', '#ffdbac', '#8d5524'];

    for (let i = 0; i < count; i++) {
      const route = routes[i % routes.length];
      const { group, leftLeg, rightLeg, leftArm, rightArm } = createPedestrianMesh(
        SHIRT_COLORS[i % SHIRT_COLORS.length],
        skins[i % skins.length]
      );
      this.group.add(group);

      const startIdx = i % route.length;
      const nextIdx = (startIdx + 1) % route.length;
      const frac = ((i * 0.29) % 0.9) + 0.05;
      const x = route[startIdx][0] + (route[nextIdx][0] - route[startIdx][0]) * frac;
      const z = route[startIdx][1] + (route[nextIdx][1] - route[startIdx][1]) * frac;

      group.position.set(x, 0, z);

      this.peds.push({
        group,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        waypoints: route,
        wpIndex: nextIdx,
        forward: i % 2 === 0,
        speed: 1.5 + (i % 4) * 0.35,
        phase: i * 1.3,
        x,
        z,
        heading: 0,
      });
    }
  }

  public update(dt: number, threatX: number, threatZ: number, threatSpeed: number): void {
    for (const p of this.peds) {
      const target = p.waypoints[p.wpIndex];
      let dx = target[0] - p.x;
      let dz = target[1] - p.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 1.2) {
        if (p.waypoints.length === 2) {
          p.wpIndex = p.wpIndex === 0 ? 1 : 0;
        } else {
          p.wpIndex = (p.wpIndex + (p.forward ? 1 : p.waypoints.length - 1)) % p.waypoints.length;
        }
        continue;
      }

      dx /= dist;
      dz /= dist;

      // Dodge if a moving vehicle gets close
      const tdx = p.x - threatX;
      const tdz = p.z - threatZ;
      const tDist = Math.hypot(tdx, tdz);
      let moveSpeed = p.speed;

      if (tDist < 6.5 && threatSpeed > 3) {
        const inv = 1 / (tDist || 1);
        dx = tdx * inv;
        dz = tdz * inv;
        moveSpeed = 5.0; // run away from car
      }

      p.x += dx * moveSpeed * dt;
      p.z += dz * moveSpeed * dt;
      p.heading = Math.atan2(-dx, -dz);

      p.group.position.set(p.x, 0, p.z);
      p.group.rotation.y = p.heading;

      p.phase += dt * moveSpeed * 3.8;
      const swing = Math.sin(p.phase) * 0.55;
      p.leftLeg.rotation.x = swing;
      p.rightLeg.rotation.x = -swing;
      p.leftArm.rotation.x = -swing * 0.7;
      p.rightArm.rotation.x = swing * 0.7;
    }
  }
}

