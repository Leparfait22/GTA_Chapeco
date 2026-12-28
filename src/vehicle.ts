import * as THREE from 'three';
import type { ColliderBox, VehicleKind } from './types';
import { tryLoadGlbModel } from './modelLoader';

export interface VehicleInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  turbo: boolean;
}

interface VehicleSpec {
  label: string;
  accel: number;
  turboAccel: number;
  maxSpeed: number;
  turboMaxSpeed: number;
  reverseMax: number;
  turnGrip: number;
  radius: number;
  exitOffset: number;
  camDist: number;
  camHeight: number;
}

const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  sports: {
    label: 'Esportivo',
    accel: 24,
    turboAccel: 36,
    maxSpeed: 36,
    turboMaxSpeed: 50,
    reverseMax: -12,
    turnGrip: 2.4,
    radius: 2.0,
    exitOffset: 2.5,
    camDist: 10.5,
    camHeight: 3.8,
  },
  pickup: {
    label: 'Caminhonete 4x4',
    accel: 20,
    turboAccel: 30,
    maxSpeed: 32,
    turboMaxSpeed: 43,
    reverseMax: -11,
    turnGrip: 2.1,
    radius: 2.3,
    exitOffset: 2.7,
    camDist: 11.5,
    camHeight: 4.3,
  },
  moto: {
    label: 'Moto Esportiva',
    accel: 29,
    turboAccel: 42,
    maxSpeed: 40,
    turboMaxSpeed: 55,
    reverseMax: -6,
    turnGrip: 3.1,
    radius: 1.15,
    exitOffset: 1.7,
    camDist: 8.2,
    camHeight: 3.1,
  },
  bus: {
    label: 'Ônibus Urbano Chapecó',
    accel: 12,
    turboAccel: 18,
    maxSpeed: 23,
    turboMaxSpeed: 30,
    reverseMax: -8,
    turnGrip: 1.55,
    radius: 3.1,
    exitOffset: 3.3,
    camDist: 16.5,
    camHeight: 6.2,
  },
  police: {
    label: 'Viatura PM-SC',
    accel: 26,
    turboAccel: 39,
    maxSpeed: 39,
    turboMaxSpeed: 53,
    reverseMax: -13,
    turnGrip: 2.55,
    radius: 2.1,
    exitOffset: 2.6,
    camDist: 11.0,
    camHeight: 4.0,
  },
};

export class Vehicle {
  public readonly group: THREE.Group;
  public readonly position: THREE.Vector3;
  public readonly kind: VehicleKind;
  public readonly spec: VehicleSpec;
  public heading = 0;
  public speed = 0;
  public lateralSpeed = 0;
  public steerAngle = 0;
  public sirenActive = false;
  public turboLevel = 1; // 1..3

  private readonly frontWheels: THREE.Group[] = [];
  private readonly allWheelMeshes: THREE.Mesh[] = [];
  private readonly brakeLightMat: THREE.MeshStandardMaterial;
  private readonly paintMat: THREE.MeshStandardMaterial;
  private readonly headLights: THREE.SpotLight[] = [];
  private readonly bodyGroup: THREE.Group;
  private readonly turboFlame: THREE.Mesh;

  // Police lightbar
  private sirenRedMat: THREE.MeshStandardMaterial | null = null;
  private sirenBlueMat: THREE.MeshStandardMaterial | null = null;
  private sirenLight: THREE.PointLight | null = null;
  private sirenTimer = 0;

  constructor(
    colorHex: string,
    startX: number,
    startZ: number,
    heading = 0,
    kind: VehicleKind = 'sports'
  ) {
    this.kind = kind;
    this.spec = VEHICLE_SPECS[kind];
    this.group = new THREE.Group();
    this.position = this.group.position;
    this.position.set(startX, 0, startZ);
    this.heading = heading;
    this.group.rotation.y = heading;

    this.bodyGroup = new THREE.Group();
    this.group.add(this.bodyGroup);

    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: '#991b1b',
      emissive: '#ef4444',
      emissiveIntensity: 0.35,
    });

    this.paintMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.2,
      metalness: 0.72,
      envMapIntensity: 1.4,
    });
    const paintMat = this.paintMat;
    const darkMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.72 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.12,
      metalness: 0.88,
    });
    const headLightMat = new THREE.MeshStandardMaterial({
      color: '#fef9c3',
      emissive: '#fef08a',
      emissiveIntensity: 1.5,
    });

    if (kind === 'moto') {
      this.buildMoto(paintMat, darkMat, headLightMat);
    } else if (kind === 'bus') {
      this.buildBus(darkMat, glassMat, headLightMat);
    } else if (kind === 'pickup') {
      this.buildPickup(paintMat, darkMat, glassMat, headLightMat);
    } else if (kind === 'police') {
      this.buildPolice(darkMat, glassMat, headLightMat);
      this.sirenActive = true;
    } else {
      this.buildSports(paintMat, darkMat, glassMat, headLightMat);
    }

    // Blue turbo exhaust glow (visible when holding SHIFT at speed)
    const flameGeo = new THREE.ConeGeometry(kind === 'bus' ? 0.35 : 0.22, 1.3, 8);
    flameGeo.rotateX(Math.PI / 2);
    this.turboFlame = new THREE.Mesh(
      flameGeo,
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.85 })
    );
    const rearZ = kind === 'bus' ? 5.2 : kind === 'moto' ? 1.4 : 2.8;
    this.turboFlame.position.set(0, 0.55, rearZ);
    this.turboFlame.visible = false;
    this.bodyGroup.add(this.turboFlame);

    // Optional automatic .glb override from /models/car-<kind>.glb
    const targetLen = kind === 'bus' ? 9.4 : kind === 'moto' ? 2.1 : kind === 'pickup' ? 5.2 : 4.55;
    tryLoadGlbModel(`car-${kind}.glb`, { targetLength: targetLen }).then((glb) => {
      if (!glb) return;
      this.bodyGroup.children.filter((c) => c !== this.turboFlame).forEach((c) => this.bodyGroup.remove(c));
      this.bodyGroup.add(glb);
    });
  }

  private addHeadlights(y: number, z: number, spreadX: number, headLightMat: THREE.MeshStandardMaterial) {
    const sides = spreadX === 0 ? [0] : [-spreadX, spreadX];
    for (const side of sides) {
      const hl = new THREE.Mesh(
        new THREE.BoxGeometry(spreadX === 0 ? 0.34 : 0.45, 0.2, 0.12),
        headLightMat
      );
      hl.position.set(side, y, z);
      this.bodyGroup.add(hl);

      const spot = new THREE.SpotLight('#fef9c3', 0, 58, Math.PI / 5, 0.55, 1.2);
      spot.position.set(side, y + 0.08, z + 0.1);
      const target = new THREE.Object3D();
      target.position.set(side * 1.4, 0, z - 22);
      this.group.add(spot, target);
      spot.target = target;
      this.headLights.push(spot);
    }
  }

  private addWheels(coords: [number, number, boolean][], radius = 0.4, width = 0.32) {
    const wheelGeo = new THREE.CylinderGeometry(radius, radius, width, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.85 });
    const hubGeo = new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width + 0.02, 10);
    hubGeo.rotateZ(Math.PI / 2);
    const hubMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.3 });

    for (const [wx, wz, isFront] of coords) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, radius, wz);
      const tire = new THREE.Mesh(wheelGeo, wheelMat);
      const hub = new THREE.Mesh(hubGeo, hubMat);
      tire.add(hub);
      tire.castShadow = true;
      pivot.add(tire);
      this.group.add(pivot);
      this.allWheelMeshes.push(tire);
      if (isFront) this.frontWheels.push(pivot);
    }
  }

  private buildSports(
    paintMat: THREE.MeshStandardMaterial,
    darkMat: THREE.MeshStandardMaterial,
    glassMat: THREE.MeshStandardMaterial,
    headLightMat: THREE.MeshStandardMaterial
  ) {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.72, 4.55), paintMat);
    chassis.position.set(0, 0.78, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.bodyGroup.add(chassis);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.68, 2.25), paintMat);
    cabin.position.set(0, 1.42, 0.22);
    cabin.castShadow = true;
    this.bodyGroup.add(cabin);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.52, 2.32), glassMat);
    glass.position.set(0, 1.4, 0.22);
    this.bodyGroup.add(glass);

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.32, 0.25), darkMat);
    frontBumper.position.set(0, 0.52, -2.26);
    this.bodyGroup.add(frontBumper);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.32, 0.25), darkMat);
    rearBumper.position.set(0, 0.52, 2.26);
    this.bodyGroup.add(rearBumper);

    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.12, 0.35), darkMat);
    spoiler.position.set(0, 1.32, 2.08);
    this.bodyGroup.add(spoiler);

    this.addHeadlights(0.82, -2.28, 0.72, headLightMat);
    for (const side of [-0.72, 0.72]) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.22, 0.1), this.brakeLightMat);
      bl.position.set(side, 0.85, 2.28);
      this.bodyGroup.add(bl);
    }

    this.addWheels([
      [-1.08, -1.42, true],
      [1.08, -1.42, true],
      [-1.08, 1.42, false],
      [1.08, 1.42, false],
    ]);
  }

  private buildPickup(
    paintMat: THREE.MeshStandardMaterial,
    darkMat: THREE.MeshStandardMaterial,
    glassMat: THREE.MeshStandardMaterial,
    headLightMat: THREE.MeshStandardMaterial
  ) {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.88, 5.25), paintMat);
    lower.position.set(0, 1.02, 0);
    lower.castShadow = true;
    lower.receiveShadow = true;
    this.bodyGroup.add(lower);

    // Front cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.88, 2.05), paintMat);
    cabin.position.set(0, 1.88, -0.45);
    cabin.castShadow = true;
    this.bodyGroup.add(cabin);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(2.09, 0.65, 2.1), glassMat);
    glass.position.set(0, 1.88, -0.45);
    this.bodyGroup.add(glass);

    // Bed liner (open pickup bed in rear)
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 2.0), darkMat);
    bed.position.set(0, 1.42, 1.5);
    this.bodyGroup.add(bed);

    // Rollbar
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.7, 0.16), darkMat);
    bar.position.set(0, 1.78, 0.65);
    this.bodyGroup.add(bar);

    // Grille
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.15), darkMat);
    grille.position.set(0, 1.05, -2.62);
    this.bodyGroup.add(grille);

    this.addHeadlights(1.12, -2.64, 0.82, headLightMat);
    for (const side of [-0.82, 0.82]) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.12), this.brakeLightMat);
      bl.position.set(side, 1.12, 2.64);
      this.bodyGroup.add(bl);
    }

    this.addWheels(
      [
        [-1.16, -1.65, true],
        [1.16, -1.65, true],
        [-1.16, 1.65, false],
        [1.16, 1.65, false],
      ],
      0.5,
      0.38
    );
  }

  private buildMoto(
    paintMat: THREE.MeshStandardMaterial,
    darkMat: THREE.MeshStandardMaterial,
    headLightMat: THREE.MeshStandardMaterial
  ) {
    // Frame / tank
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.56, 1.85), paintMat);
    body.position.set(0, 0.82, 0.05);
    body.castShadow = true;
    this.bodyGroup.add(body);

    // Seat
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.88), darkMat);
    seat.position.set(0, 1.08, 0.32);
    this.bodyGroup.add(seat);

    // Front fairing & handlebars
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.55, 0.45), paintMat);
    fairing.position.set(0, 1.15, -0.78);
    fairing.rotation.x = 0.25;
    this.bodyGroup.add(fairing);

    const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.08), darkMat);
    handlebar.position.set(0, 1.32, -0.62);
    this.bodyGroup.add(handlebar);

    this.addHeadlights(1.12, -1.04, 0, headLightMat);
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.1), this.brakeLightMat);
    bl.position.set(0, 0.98, 1.02);
    this.bodyGroup.add(bl);

    this.addWheels(
      [
        [0, -0.82, true],
        [0, 0.82, false],
      ],
      0.36,
      0.22
    );
  }

  private buildBus(
    darkMat: THREE.MeshStandardMaterial,
    glassMat: THREE.MeshStandardMaterial,
    headLightMat: THREE.MeshStandardMaterial
  ) {
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
    const blueStripeMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.45 });
    const greenStripeMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.45 });

    // Main bus body
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.65, 2.75, 9.4), whiteMat);
    body.position.set(0, 1.92, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    this.bodyGroup.add(body);

    // Chapecó transit stripes
    const stripe1 = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.45, 9.44), blueStripeMat);
    stripe1.position.set(0, 1.08, 0);
    this.bodyGroup.add(stripe1);

    const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.24, 9.44), greenStripeMat);
    stripe2.position.set(0, 1.44, 0);
    this.bodyGroup.add(stripe2);

    // Side & front panoramic windows
    const windows = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.15, 8.8), glassMat);
    windows.position.set(0, 2.38, -0.1);
    this.bodyGroup.add(windows);

    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.45, 1.45, 0.14), glassMat);
    frontGlass.position.set(0, 2.25, -4.7);
    this.bodyGroup.add(frontGlass);

    // Destination LED sign
    const ledSign = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.28, 0.15),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 1.2 })
    );
    ledSign.position.set(0, 3.08, -4.7);
    this.bodyGroup.add(ledSign);

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.4, 0.25), darkMat);
    bumper.position.set(0, 0.65, -4.72);
    this.bodyGroup.add(bumper);

    this.addHeadlights(0.92, -4.74, 0.92, headLightMat);
    for (const side of [-0.95, 0.95]) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.48, 0.12), this.brakeLightMat);
      bl.position.set(side, 1.1, 4.72);
      this.bodyGroup.add(bl);
    }

    this.addWheels(
      [
        [-1.32, -3.1, true],
        [1.32, -3.1, true],
        [-1.32, 2.9, false],
        [1.32, 2.9, false],
      ],
      0.52,
      0.38
    );
  }

  private buildPolice(
    darkMat: THREE.MeshStandardMaterial,
    glassMat: THREE.MeshStandardMaterial,
    headLightMat: THREE.MeshStandardMaterial
  ) {
    // PM-SC style: white body, dark hood/doors accent & red/gold stripe
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.32, metalness: 0.35 });
    const redAccent = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.4 });
    const goldAccent = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.78, 4.7), whiteMat);
    chassis.position.set(0, 0.82, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.bodyGroup.add(chassis);

    const stripeRed = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.22, 4.74), redAccent);
    stripeRed.position.set(0, 0.88, 0);
    this.bodyGroup.add(stripeRed);

    const stripeGold = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.08, 4.74), goldAccent);
    stripeGold.position.set(0, 0.72, 0);
    this.bodyGroup.add(stripeGold);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 2.35), darkMat);
    cabin.position.set(0, 1.5, 0.15);
    cabin.castShadow = true;
    this.bodyGroup.add(cabin);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.54, 2.4), glassMat);
    glass.position.set(0, 1.48, 0.15);
    this.bodyGroup.add(glass);

    // Lightbar (Giroflex)
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 0.32), darkMat);
    barBase.position.set(0, 1.9, 0.05);
    this.bodyGroup.add(barBase);

    this.sirenRedMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 2.0,
    });
    this.sirenBlueMat = new THREE.MeshStandardMaterial({
      color: '#3b82f6',
      emissive: '#3b82f6',
      emissiveIntensity: 0.4,
    });

    const leftLed = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.3), this.sirenRedMat);
    leftLed.position.set(-0.34, 2.0, 0.05);
    this.bodyGroup.add(leftLed);

    const rightLed = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.3), this.sirenBlueMat);
    rightLed.position.set(0.34, 2.0, 0.05);
    this.bodyGroup.add(rightLed);

    this.sirenLight = new THREE.PointLight('#ef4444', 10, 26);
    this.sirenLight.position.set(0, 2.5, 0.05);
    this.bodyGroup.add(this.sirenLight);

    this.addHeadlights(0.86, -2.36, 0.74, headLightMat);
    for (const side of [-0.74, 0.74]) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 0.1), this.brakeLightMat);
      bl.position.set(side, 0.88, 2.36);
      this.bodyGroup.add(bl);
    }

    this.addWheels([
      [-1.1, -1.48, true],
      [1.1, -1.48, true],
      [-1.1, 1.48, false],
      [1.1, 1.48, false],
    ]);
  }

  public setPaintColor(colorHex: string): void {
    this.paintMat.color.set(colorHex);
  }

  public upgradeTurbo(): boolean {
    if (this.turboLevel >= 3) return false;
    this.turboLevel++;
    return true;
  }

  public setHeadlights(intensity: number): void {
    for (const light of this.headLights) {
      light.intensity = intensity;
    }
  }

  public updateSiren(dt: number): void {
    if (!this.sirenRedMat || !this.sirenBlueMat || !this.sirenLight) return;
    if (!this.sirenActive) {
      this.sirenRedMat.emissiveIntensity = 0.2;
      this.sirenBlueMat.emissiveIntensity = 0.2;
      this.sirenLight.intensity = 0;
      return;
    }
    this.sirenTimer += dt * 7;
    const redPhase = Math.sin(this.sirenTimer) > 0;
    this.sirenRedMat.emissiveIntensity = redPhase ? 3.5 : 0.25;
    this.sirenBlueMat.emissiveIntensity = redPhase ? 0.25 : 3.5;
    this.sirenLight.color.set(redPhase ? '#ef4444' : '#3b82f6');
    this.sirenLight.intensity = 14;
  }

  public update(
    dt: number,
    input: VehicleInput | null,
    colliders: ColliderBox[],
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    this.updateSiren(dt);

    const turboMult = 1 + (this.turboLevel - 1) * 0.16;
    const accel = (input?.turbo ? this.spec.turboAccel : this.spec.accel) * turboMult;
    const maxSpeed = (input?.turbo ? this.spec.turboMaxSpeed : this.spec.maxSpeed) * turboMult;
    const reverseMax = this.spec.reverseMax;
    const brakePower = 38;

    let braking = false;

    if (input) {
      if (input.forward) {
        if (this.speed < 0) {
          this.speed += brakePower * dt;
          braking = true;
        } else {
          this.speed += accel * dt;
        }
      } else if (input.backward) {
        if (this.speed > 0.5) {
          this.speed -= brakePower * dt;
          braking = true;
        } else {
          this.speed -= 16 * dt;
        }
      } else {
        this.speed *= Math.max(0, 1 - 1.6 * dt);
        if (Math.abs(this.speed) < 0.08) this.speed = 0;
      }

      if (input.handbrake) {
        this.speed *= Math.max(0, 1 - 2.8 * dt);
        braking = true;
      }

      this.speed = THREE.MathUtils.clamp(this.speed, reverseMax, maxSpeed);

      const targetSteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer * 0.55, Math.min(1, dt * 10));

      const turnGrip = input.handbrake ? this.spec.turnGrip * 1.35 : this.spec.turnGrip;
      const speedFactor = Math.min(1, Math.abs(this.speed) / 6);
      const direction = this.speed >= -0.01 ? 1 : -1;
      this.heading += this.steerAngle * turnGrip * speedFactor * direction * dt;

      if (input.handbrake && Math.abs(this.speed) > 6) {
        this.lateralSpeed = THREE.MathUtils.lerp(
          this.lateralSpeed,
          -this.steerAngle * this.speed * 0.38,
          Math.min(1, dt * 5)
        );
      } else {
        this.lateralSpeed = THREE.MathUtils.lerp(this.lateralSpeed, 0, Math.min(1, dt * 8));
      }
    } else {
      this.speed *= Math.max(0, 1 - 4.5 * dt);
      this.lateralSpeed *= Math.max(0, 1 - 6 * dt);
      if (Math.abs(this.speed) < 0.05) this.speed = 0;
      this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, 0, Math.min(1, dt * 6));
    }

    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    const forwardX = -sin;
    const forwardZ = -cos;
    const rightX = cos;
    const rightZ = -sin;

    const nextX = this.position.x + (forwardX * this.speed + rightX * this.lateralSpeed) * dt;
    const nextZ = this.position.z + (forwardZ * this.speed + rightZ * this.lateralSpeed) * dt;

    let resolvedX = THREE.MathUtils.clamp(nextX, bounds.minX + 10, bounds.maxX - 10);
    let resolvedZ = THREE.MathUtils.clamp(nextZ, bounds.minZ + 10, bounds.maxZ - 10);

    const r = this.spec.radius;
    for (const box of colliders) {
      if (
        resolvedX + r > box.minX &&
        resolvedX - r < box.maxX &&
        resolvedZ + r > box.minZ &&
        resolvedZ - r < box.maxZ
      ) {
        const overlapLeft = resolvedX + r - box.minX;
        const overlapRight = box.maxX - (resolvedX - r);
        const overlapTop = resolvedZ + r - box.minZ;
        const overlapBottom = box.maxZ - (resolvedZ - r);
        const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);

        if (minOverlap === overlapLeft) resolvedX = box.minX - r;
        else if (minOverlap === overlapRight) resolvedX = box.maxX + r;
        else if (minOverlap === overlapTop) resolvedZ = box.minZ - r;
        else resolvedZ = box.maxZ + r;

        this.speed *= 0.45;
        this.lateralSpeed *= 0.3;
      }
    }

    this.position.x = resolvedX;
    this.position.z = resolvedZ;
    this.group.rotation.y = this.heading;

    // Moto leans into turns; cars roll outward slightly
    const leanFactor = this.kind === 'moto' ? 0.55 : -0.08;
    const targetRoll = this.steerAngle * Math.min(1, Math.abs(this.speed) / 20) * leanFactor;
    const targetPitch = braking && this.speed > 3 ? 0.04 : input?.forward ? -0.025 : 0;
    this.bodyGroup.rotation.z = THREE.MathUtils.lerp(this.bodyGroup.rotation.z, targetRoll, Math.min(1, dt * 8));
    this.bodyGroup.rotation.x = THREE.MathUtils.lerp(this.bodyGroup.rotation.x, targetPitch, Math.min(1, dt * 8));

    for (const fw of this.frontWheels) {
      fw.rotation.y = this.steerAngle;
    }
    const wheelSpin = (-this.speed / 0.42) * dt;
    for (const wm of this.allWheelMeshes) {
      wm.rotation.x += wheelSpin;
    }

    this.brakeLightMat.emissiveIntensity = braking ? 2.4 : 0.35;

    // Turbo flame visual
    const showTurbo = Boolean(input?.turbo && input.forward && this.speed > 8);
    this.turboFlame.visible = showTurbo;
    if (showTurbo) {
      this.turboFlame.scale.set(1, 1, 0.85 + Math.random() * 0.55);
    }
  }

  public getKmh(): number {
    return Math.round(Math.abs(this.speed) * 3.6);
  }
}
