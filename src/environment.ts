import * as THREE from 'three';
import type { CityMapData, Vec2 } from './types';
import type { TrafficLightQuery } from './traffic';

interface Intersection {
  x: number;
  z: number;
  nsRed: THREE.MeshStandardMaterial;
  nsYellow: THREE.MeshStandardMaterial;
  nsGreen: THREE.MeshStandardMaterial;
  ewRed: THREE.MeshStandardMaterial;
  ewYellow: THREE.MeshStandardMaterial;
  ewGreen: THREE.MeshStandardMaterial;
}

function makeStreetSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;

  // Classic Brazilian green/blue street sign
  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 144);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 128);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 38px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 56);

  ctx.fillStyle = '#a7f3d0';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(subtitle, 256, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CityEnvironment implements TrafficLightQuery {
  public readonly group = new THREE.Group();
  private readonly intersections: Intersection[] = [];
  private cycleTime = 0;

  // Rain particles
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly rainCount = 1200;
  public raining = false;

  constructor(data: CityMapData) {
    const desb = data.landmarks.find((l) => l.id === 'desbravador')?.pos ?? [0, 0];
    const cat = data.landmarks.find((l) => l.id === 'catedral')?.pos ?? [80, 30];
    const arena = data.landmarks.find((l) => l.id === 'arena-conda')?.pos ?? [700, -60];

    // 1. Traffic lights at key intersections along Av. Getúlio Vargas & Centro
    const lightCoords: Vec2[] = [
      [desb[0], desb[1] - 110],
      [desb[0], desb[1] + 95],
      [desb[0], desb[1] - 240],
      [desb[0] + 140, desb[1] + 20],
      [arena[0] - 90, arena[1] + 55],
    ];

    for (const [ix, iz] of lightCoords) {
      this.addIntersectionLights(ix, iz);
    }

    // 2. Street Signs around Chapecó
    const signs: { pos: Vec2; title: string; subtitle: string; rotY: number }[] = [
      { pos: [desb[0] - 10, desb[1] + 18], title: 'AV. GETÚLIO VARGAS', subtitle: 'CENTRO • CHAPECÓ-SC', rotY: 0 },
      { pos: [desb[0] + 10, desb[1] - 100], title: 'AV. GETÚLIO VARGAS', subtitle: 'SENTIDO NORTE', rotY: Math.PI },
      { pos: [cat[0] - 24, cat[1] - 18], title: 'PRAÇA CEL. BERTASO', subtitle: 'CATEDRAL SANTO ANTÔNIO', rotY: -Math.PI / 2 },
      { pos: [arena[0] - 72, arena[1] - 16], title: 'RUA CLEVELÂNDIA', subtitle: 'ARENA CONDÁ • CHAPE', rotY: Math.PI / 2 },
      { pos: [desb[0] + 130, desb[1] + 12], title: 'AV. NEREU RAMOS', subtitle: 'CENTRO • CHAPECÓ-SC', rotY: 0 },
    ];

    for (const s of signs) {
      this.addStreetSign(s.pos[0], s.pos[1], s.title, s.subtitle, s.rotY);
    }

    // 3. Rain particle geometry (follows player camera)
    const positions = new Float32Array(this.rainCount * 2 * 3);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 110;
      const ry = Math.random() * 48;
      const rz = (Math.random() - 0.5) * 110;
      const idx = i * 6;
      positions[idx] = rx;
      positions[idx + 1] = ry;
      positions[idx + 2] = rz;
      positions[idx + 3] = rx - 0.25;
      positions[idx + 4] = ry - 1.7;
      positions[idx + 5] = rz;
    }
    this.rainPositions = positions;

    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: '#cbd5e1',
      transparent: true,
      opacity: 0.48,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.group.add(this.rainLines);
  }

  private addIntersectionLights(ix: number, iz: number): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.5 });
    const boxMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6 });

    const makeLightMat = (color: string) =>
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.1 });

    const nsRed = makeLightMat('#ef4444');
    const nsYellow = makeLightMat('#facc15');
    const nsGreen = makeLightMat('#22c55e');

    const ewRed = makeLightMat('#ef4444');
    const ewYellow = makeLightMat('#facc15');
    const ewGreen = makeLightMat('#22c55e');

    const buildPost = (
      px: number,
      pz: number,
      rotY: number,
      rMat: THREE.MeshStandardMaterial,
      yMat: THREE.MeshStandardMaterial,
      gMat: THREE.MeshStandardMaterial
    ) => {
      const post = new THREE.Group();
      post.position.set(px, 0, pz);
      post.rotation.y = rotY;

      const vertical = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8), poleMat);
      vertical.position.y = 3.1;
      post.add(vertical);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.6, 8), poleMat);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(1.8, 5.9, 0);
      post.add(arm);

      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.35, 0.42), boxMat);
      housing.position.set(3.2, 5.6, 0);
      post.add(housing);

      const bulbGeo = new THREE.SphereGeometry(0.14, 8, 8);
      const bR = new THREE.Mesh(bulbGeo, rMat);
      bR.position.set(3.2, 6.0, 0.2);
      const bY = new THREE.Mesh(bulbGeo, yMat);
      bY.position.set(3.2, 5.6, 0.2);
      const bG = new THREE.Mesh(bulbGeo, gMat);
      bG.position.set(3.2, 5.2, 0.2);
      post.add(bR, bY, bG);

      // Opposite side bulbs so visible from both ways
      const bR2 = new THREE.Mesh(bulbGeo, rMat);
      bR2.position.set(3.2, 6.0, -0.2);
      const bY2 = new THREE.Mesh(bulbGeo, yMat);
      bY2.position.set(3.2, 5.6, -0.2);
      const bG2 = new THREE.Mesh(bulbGeo, gMat);
      bG2.position.set(3.2, 5.2, -0.2);
      post.add(bR2, bY2, bG2);

      this.group.add(post);
    };

    // Place 2 posts on opposite corners of the intersection
    buildPost(ix - 9.5, iz - 9.5, 0, nsRed, nsYellow, nsGreen);
    buildPost(ix + 9.5, iz + 9.5, Math.PI / 2, ewRed, ewYellow, ewGreen);

    // Painted white zebra crosswalk stripes on all 4 approaches
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.7 });
    const stripeGeoNS = new THREE.PlaneGeometry(0.9, 3.4);
    stripeGeoNS.rotateX(-Math.PI / 2);
    for (const zOff of [-10.5, 10.5]) {
      for (let s = -4.5; s <= 4.5; s += 1.8) {
        const m = new THREE.Mesh(stripeGeoNS, stripeMat);
        m.position.set(ix + s, 0.19, iz + zOff);
        this.group.add(m);
      }
    }
    const stripeGeoEW = new THREE.PlaneGeometry(3.4, 0.9);
    stripeGeoEW.rotateX(-Math.PI / 2);
    for (const xOff of [-10.5, 10.5]) {
      for (let s = -4.5; s <= 4.5; s += 1.8) {
        const m = new THREE.Mesh(stripeGeoEW, stripeMat);
        m.position.set(ix + xOff, 0.19, iz + s);
        this.group.add(m);
      }
    }

    this.intersections.push({
      x: ix,
      z: iz,
      nsRed,
      nsYellow,
      nsGreen,
      ewRed,
      ewYellow,
      ewGreen,
    });
  }

  private addStreetSign(x: number, z: number, title: string, subtitle: string, rotY: number): void {
    const signGroup = new THREE.Group();
    signGroup.position.set(x, 0, z);
    signGroup.rotation.y = rotY;

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 3.6, 6),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.6, roughness: 0.4 })
    );
    pole.position.y = 1.8;
    signGroup.add(pole);

    const tex = makeStreetSignTexture(title, subtitle);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.72, 0.08),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 })
    );
    board.position.set(0, 3.5, 0);
    signGroup.add(board);

    this.group.add(signGroup);
  }

  public setRaining(enabled: boolean): void {
    this.raining = enabled;
    this.rainLines.visible = enabled;
  }

  public update(dt: number, centerX: number, centerZ: number): void {
    // 20-second traffic light cycle:
    // 0-8s: NS green, EW red
    // 8-10s: NS yellow, EW red
    // 10-18s: NS red, EW green
    // 18-20s: NS red, EW yellow
    this.cycleTime = (this.cycleTime + dt) % 20;
    const t = this.cycleTime;

    const nsState = t < 8 ? 'green' : t < 10 ? 'yellow' : 'red';
    const ewState = t < 10 ? 'red' : t < 18 ? 'green' : 'yellow';

    for (const inter of this.intersections) {
      inter.nsGreen.emissiveIntensity = nsState === 'green' ? 3.2 : 0.08;
      inter.nsYellow.emissiveIntensity = nsState === 'yellow' ? 3.2 : 0.08;
      inter.nsRed.emissiveIntensity = nsState === 'red' ? 3.2 : 0.08;

      inter.ewGreen.emissiveIntensity = ewState === 'green' ? 3.2 : 0.08;
      inter.ewYellow.emissiveIntensity = ewState === 'yellow' ? 3.2 : 0.08;
      inter.ewRed.emissiveIntensity = ewState === 'red' ? 3.2 : 0.08;
    }

    // Update rain drops around player
    if (this.raining) {
      this.rainLines.position.set(centerX, 0, centerZ);
      const posAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const fallSpeed = 38 * dt;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        arr[idx + 1] -= fallSpeed;
        arr[idx + 4] -= fallSpeed;
        if (arr[idx + 1] < 0) {
          const newY = 42 + Math.random() * 10;
          arr[idx + 1] = newY;
          arr[idx + 4] = newY - 1.7;
        }
      }
      posAttr.needsUpdate = true;
    }
  }

  public shouldStop(x: number, z: number, dirX: number, dirZ: number): boolean {
    const isMovingNS = Math.abs(dirZ) >= Math.abs(dirX);
    const nsRed = this.cycleTime >= 8;
    const ewRed = this.cycleTime < 10 || this.cycleTime >= 18;
    const myLightRed = isMovingNS ? nsRed : ewRed;
    if (!myLightRed) return false;

    for (const inter of this.intersections) {
      const dx = inter.x - x;
      const dz = inter.z - z;
      const dist = Math.hypot(dx, dz);
      // Stop right before the intersection (between 11m and 22m ahead)
      if (dist > 11 && dist < 22) {
        const dot = (dx * dirX + dz * dirZ) / dist;
        if (dot > 0.78) return true;
      }
    }
    return false;
  }
}

