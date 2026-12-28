import * as THREE from 'three';
import type { ColliderBox } from './types';

export interface PlayerInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  jump: boolean;
}

export class Player {
  public readonly group: THREE.Group;
  public readonly position: THREE.Vector3;
  public heading = 0;
  public visible = false;

  private readonly leftArm: THREE.Mesh;
  private readonly rightArm: THREE.Mesh;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
  private walkCycle = 0;
  private velY = 0;
  private grounded = true;
  private readonly radius = 0.55;

  constructor(startX: number, startZ: number) {
    this.group = new THREE.Group();
    this.position = this.group.position;
    this.position.set(startX, 0, startZ);

    const skinMat = new THREE.MeshStandardMaterial({ color: '#f1c27d', roughness: 0.8 });
    // Chapecoense green jersey!
    const shirtMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.75 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });
    const hairMat = new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 0.9 });

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 0.36), shirtMat);
    torso.position.y = 1.18;
    torso.castShadow = true;
    this.group.add(torso);

    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), skinMat);
    head.position.y = 1.78;
    head.castShadow = true;
    this.group.add(head);

    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.42), hairMat);
    hair.position.y = 1.98;
    this.group.add(hair);

    // Arms
    const armGeo = new THREE.BoxGeometry(0.2, 0.68, 0.2);
    armGeo.translate(0, -0.28, 0);
    this.leftArm = new THREE.Mesh(armGeo, skinMat);
    this.leftArm.position.set(-0.42, 1.48, 0);
    this.leftArm.castShadow = true;
    this.group.add(this.leftArm);

    this.rightArm = new THREE.Mesh(armGeo, skinMat);
    this.rightArm.position.set(0.42, 1.48, 0);
    this.rightArm.castShadow = true;
    this.group.add(this.rightArm);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.24, 0.78, 0.24);
    legGeo.translate(0, -0.36, 0);
    this.leftLeg = new THREE.Mesh(legGeo, pantsMat);
    this.leftLeg.position.set(-0.17, 0.78, 0);
    this.leftLeg.castShadow = true;
    this.group.add(this.leftLeg);

    this.rightLeg = new THREE.Mesh(legGeo, pantsMat);
    this.rightLeg.position.set(0.17, 0.78, 0);
    this.rightLeg.castShadow = true;
    this.group.add(this.rightLeg);

    this.setVisible(false);
  }

  public setVisible(v: boolean): void {
    this.visible = v;
    this.group.visible = v;
  }

  public update(
    dt: number,
    input: PlayerInput,
    cameraYaw: number,
    colliders: ColliderBox[],
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    if (!this.visible) return;

    const moveZ = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    let moving = false;
    const speed = input.sprint ? 11.5 : 5.8;

    if (moveX !== 0 || moveZ !== 0) {
      moving = true;
      // Camera-relative movement direction
      const forwardX = -Math.sin(cameraYaw);
      const forwardZ = -Math.cos(cameraYaw);
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);

      let dx = forwardX * moveZ + rightX * moveX;
      let dz = forwardZ * moveZ + rightZ * moveX;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;

      // Smoothly rotate character toward movement direction
      const targetHeading = Math.atan2(-dx, -dz);
      let diff = targetHeading - this.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.heading += diff * Math.min(1, dt * 12);

      let nextX = THREE.MathUtils.clamp(this.position.x + dx * speed * dt, bounds.minX + 6, bounds.maxX - 6);
      let nextZ = THREE.MathUtils.clamp(this.position.z + dz * speed * dt, bounds.minZ + 6, bounds.maxZ - 6);

      for (const box of colliders) {
        if (
          nextX + this.radius > box.minX &&
          nextX - this.radius < box.maxX &&
          nextZ + this.radius > box.minZ &&
          nextZ - this.radius < box.maxZ
        ) {
          const overlapLeft = nextX + this.radius - box.minX;
          const overlapRight = box.maxX - (nextX - this.radius);
          const overlapTop = nextZ + this.radius - box.minZ;
          const overlapBottom = box.maxZ - (nextZ - this.radius);
          const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);
          if (minOverlap === overlapLeft) nextX = box.minX - this.radius;
          else if (minOverlap === overlapRight) nextX = box.maxX + this.radius;
          else if (minOverlap === overlapTop) nextZ = box.minZ - this.radius;
          else nextZ = box.maxZ + this.radius;
        }
      }

      this.position.x = nextX;
      this.position.z = nextZ;
    }

    // Jump & gravity
    if (input.jump && this.grounded) {
      this.velY = 6.8;
      this.grounded = false;
    }
    this.velY -= 19.6 * dt;
    this.position.y += this.velY * dt;
    if (this.position.y <= 0) {
      this.position.y = 0;
      this.velY = 0;
      this.grounded = true;
    }

    this.group.rotation.y = this.heading;

    // Limb animation
    if (moving) {
      this.walkCycle += dt * (input.sprint ? 14 : 9);
      const swing = Math.sin(this.walkCycle) * (input.sprint ? 0.85 : 0.55);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.8;
      this.rightArm.rotation.x = swing * 0.8;
    } else {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, Math.min(1, dt * 10));
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, Math.min(1, dt * 10));
      this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, 0, Math.min(1, dt * 10));
      this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, 0, Math.min(1, dt * 10));
    }
  }
}

