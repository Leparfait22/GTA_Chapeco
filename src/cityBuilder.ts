import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CityMapData, ColliderBox, RoadData, Vec2 } from './types';
import { createAsphaltTextures, createBuildingPalette, createPitchTexture, createSidewalkTexture } from './textures';
import { tryLoadGlbModel } from './modelLoader';

export interface BuiltCity {
  group: THREE.Group;
  groundMesh: THREE.Mesh;
  colliders: ColliderBox[];
  buildingMaterials: THREE.MeshStandardMaterial[];
  roadMaterial: THREE.MeshStandardMaterial;
  nightLights: THREE.Light[];
  lampBulbs: THREE.MeshStandardMaterial;
  findNearestStreet: (x: number, z: number) => string;
}

function getRoadWidth(road: RoadData): number {
  const lower = road.name.toLowerCase();
  if (lower.includes('getúlio vargas') || lower.includes('fernando machado') || lower.includes('nereu ramos')) {
    return 15;
  }
  switch (road.type) {
    case 'trunk':
    case 'primary':
      return 13;
    case 'secondary':
      return 11;
    case 'tertiary':
      return 9.5;
    case 'pedestrian':
    case 'living_street':
      return 6;
    default:
      return 8;
  }
}

function createRoadStrip(points: Vec2[], width: number, y: number): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const [x1, z1] = points[i];
    const [x2, z2] = points[i + 1];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;

    // Extend slightly at joints to cover corners smoothly
    const pad = width * 0.32;
    const ux = dx / len;
    const uz = dz / len;
    const sx1 = x1 - ux * pad;
    const sz1 = z1 - uz * pad;
    const sx2 = x2 + ux * pad;
    const sz2 = z2 + uz * pad;

    const nx = (-uz * width) / 2;
    const nz = (ux * width) / 2;

    positions.push(
      sx1 + nx, y, sz1 + nz,
      sx1 - nx, y, sz1 - nz,
      sx2 + nx, y, sz2 + nz,
      sx2 - nx, y, sz2 - nz
    );
    for (let k = 0; k < 4; k++) normals.push(0, 1, 0);
    uvs.push(0, 0, 1, 0, 0, len / 10, 1, len / 10);

    indices.push(
      vertOffset, vertOffset + 2, vertOffset + 1,
      vertOffset + 1, vertOffset + 2, vertOffset + 3
    );
    vertOffset += 4;
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildDesbravador(pos: Vec2): { group: THREE.Group; light: THREE.PointLight } {
  const group = new THREE.Group();
  group.position.set(pos[0], 0, pos[1]);

  // Circular plaza plinth
  const baseMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.85 });
  const plinth1 = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.5, 1.0, 24), baseMat);
  plinth1.position.y = 0.5;
  plinth1.receiveShadow = true;
  group.add(plinth1);

  const plinth2 = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 2.8, 4.5),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.7 })
  );
  plinth2.position.y = 2.4;
  plinth2.castShadow = true;
  plinth2.receiveShadow = true;
  group.add(plinth2);

  // Bronze / weathered green-grey statue of O Desbravador (~14m tall)
  const statueMat = new THREE.MeshStandardMaterial({
    color: '#5b6f63',
    roughness: 0.55,
    metalness: 0.45,
  });

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.65, 0.75, 4.2, 10);
  const leftLeg = new THREE.Mesh(legGeo, statueMat);
  leftLeg.position.set(-0.9, 5.9, 0.2);
  leftLeg.rotation.z = 0.08;
  leftLeg.castShadow = true;
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, statueMat);
  rightLeg.position.set(0.9, 5.9, -0.2);
  rightLeg.rotation.z = -0.08;
  rightLeg.castShadow = true;
  group.add(rightLeg);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(2.8, 4.2, 1.7), statueMat);
  torso.position.set(0, 9.9, 0);
  torso.castShadow = true;
  group.add(torso);

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(1.05, 14, 14), statueMat);
  head.position.set(0, 12.9, 0);
  head.castShadow = true;
  group.add(head);

  // Left arm holding axe downward
  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 3.6, 8), statueMat);
  leftArm.position.set(-1.95, 10.0, 0.3);
  leftArm.rotation.z = 0.32;
  leftArm.castShadow = true;
  group.add(leftArm);

  const axeHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 3.8, 8),
    new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.8 })
  );
  axeHandle.position.set(-2.5, 8.6, 0.5);
  axeHandle.rotation.z = 0.18;
  group.add(axeHandle);

  const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.2), statueMat);
  axeBlade.position.set(-2.8, 7.0, 0.5);
  group.add(axeBlade);

  // Right arm raised pointing toward the future (classic Desbravador pose!)
  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 4.2, 8), statueMat);
  rightArm.position.set(2.3, 12.6, 0.5);
  rightArm.rotation.z = -0.85;
  rightArm.rotation.x = -0.25;
  rightArm.castShadow = true;
  group.add(rightArm);

  const light = new THREE.PointLight('#fde68a', 0, 45);
  light.position.set(0, 9, 5);
  group.add(light);

  return { group, light };
}

function buildCatedral(pos: Vec2): { group: THREE.Group; light: THREE.PointLight; collider: ColliderBox } {
  const group = new THREE.Group();
  group.position.set(pos[0], 0, pos[1]);

  const wallMat = new THREE.MeshStandardMaterial({ color: '#e5e0d5', roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.7 });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#facc15', emissiveIntensity: 0.4 });

  // Main nave
  const nave = new THREE.Mesh(new THREE.BoxGeometry(22, 16, 36), wallMat);
  nave.position.y = 8;
  nave.castShadow = true;
  nave.receiveShadow = true;
  group.add(nave);

  // Pitched roof
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(13.5, 13.5, 36.5, 3), roofMat);
  roof.rotation.x = Math.PI / 2;
  roof.rotation.z = Math.PI;
  roof.scale.set(1.0, 1.0, 0.5);
  roof.position.y = 18.5;
  group.add(roof);

  // Iconic twin towers of Catedral Santo Antônio
  for (const side of [-1, 1]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(6.2, 34, 6.2), wallMat);
    tower.position.set(side * 8.2, 17, -15);
    tower.castShadow = true;
    group.add(tower);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(4.4, 10, 4), roofMat);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(side * 8.2, 39, -15);
    spire.castShadow = true;
    group.add(spire);

    // Cross on top
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.6, 0.45), accentMat);
    crossV.position.set(side * 8.2, 45.2, -15);
    group.add(crossV);

    const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 0.45), accentMat);
    crossH.position.set(side * 8.2, 45.8, -15);
    group.add(crossH);
  }

  // Rose window
  const rose = new THREE.Mesh(
    new THREE.CircleGeometry(3.2, 18),
    new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.5 })
  );
  rose.position.set(0, 11.5, -18.1);
  rose.rotation.y = Math.PI;
  group.add(rose);

  const light = new THREE.PointLight('#fef3c7', 0, 65);
  light.position.set(0, 22, -24);
  group.add(light);

  // Arena Condá electronic scoreboard
  const sbCanvas = document.createElement('canvas');
  sbCanvas.width = 512;
  sbCanvas.height = 160;
  const sbCtx = sbCanvas.getContext('2d')!;
  sbCtx.fillStyle = '#022c22';
  sbCtx.fillRect(0, 0, 512, 160);
  sbCtx.strokeStyle = '#4ade80';
  sbCtx.lineWidth = 8;
  sbCtx.strokeRect(6, 6, 500, 148);
  sbCtx.fillStyle = '#4ade80';
  sbCtx.font = 'bold 40px sans-serif';
  sbCtx.textAlign = 'center';
  sbCtx.fillText('ARENA CONDÁ', 256, 66);
  sbCtx.fillStyle = '#ffffff';
  sbCtx.font = 'bold 34px monospace';
  sbCtx.fillText('CHAPE  3 x 0  RIVAL', 256, 124);
  const sbTex = new THREE.CanvasTexture(sbCanvas);
  sbTex.colorSpace = THREE.SRGBColorSpace;
  const scoreboard = new THREE.Mesh(
    new THREE.BoxGeometry(26, 8, 1.2),
    new THREE.MeshStandardMaterial({ map: sbTex, emissiveMap: sbTex, emissive: '#ffffff', emissiveIntensity: 0.7 })
  );
  scoreboard.position.set(0, 19.5, -42);
  group.add(scoreboard);

  const collider: ColliderBox = {
    minX: pos[0] - 12,
    maxX: pos[0] + 12,
    minZ: pos[1] - 19,
    maxZ: pos[1] + 19,
  };

  return { group, light, collider };
}

function buildArenaConda(pos: Vec2): { group: THREE.Group; lights: THREE.PointLight[]; collider: ColliderBox } {
  const group = new THREE.Group();
  group.position.set(pos[0], 0, pos[1]);

  // Football pitch
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(102, 66),
    new THREE.MeshStandardMaterial({ map: createPitchTexture(), roughness: 0.9 })
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.y = 0.25;
  pitch.receiveShadow = true;
  group.add(pitch);

  // Chapecoense green & white stands
  const greenMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.65 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.7 });

  // North & South stands
  for (const dir of [-1, 1]) {
    const stand = new THREE.Mesh(new THREE.BoxGeometry(116, 13, 14), greenMat);
    stand.position.set(0, 6.5, dir * 42);
    stand.castShadow = true;
    stand.receiveShadow = true;
    group.add(stand);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(117, 2.2, 15), whiteMat);
    trim.position.set(0, 13.8, dir * 42);
    group.add(trim);
  }

  // East & West stands
  for (const dir of [-1, 1]) {
    const stand = new THREE.Mesh(new THREE.BoxGeometry(14, 11, 74), greenMat);
    stand.position.set(dir * 58, 5.5, 0);
    stand.castShadow = true;
    stand.receiveShadow = true;
    group.add(stand);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(15, 2, 75), whiteMat);
    trim.position.set(dir * 58, 11.8, 0);
    group.add(trim);
  }

  // 4 Floodlight towers
  const poleMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.5, roughness: 0.4 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#e0f2fe',
    emissiveIntensity: 1.4,
  });

  const lights: THREE.PointLight[] = [];
  const corners: Vec2[] = [
    [-60, -44],
    [60, -44],
    [-60, 44],
    [60, 44],
  ];
  for (const [cx, cz] of corners) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 34, 8), poleMat);
    pole.position.set(cx, 17, cz);
    group.add(pole);

    const head = new THREE.Mesh(new THREE.BoxGeometry(6, 3.5, 2), lampMat);
    head.position.set(cx, 34, cz);
    head.lookAt(pos[0], 0, pos[1]);
    group.add(head);

    const pt = new THREE.PointLight('#e0f2fe', 0, 120);
    pt.position.set(cx * 0.85, 32, cz * 0.85);
    group.add(pt);
    lights.push(pt);
  }

  // Arena Condá electronic scoreboard
  const sbCanvas = document.createElement('canvas');
  sbCanvas.width = 512;
  sbCanvas.height = 160;
  const sbCtx = sbCanvas.getContext('2d')!;
  sbCtx.fillStyle = '#022c22';
  sbCtx.fillRect(0, 0, 512, 160);
  sbCtx.strokeStyle = '#4ade80';
  sbCtx.lineWidth = 8;
  sbCtx.strokeRect(6, 6, 500, 148);
  sbCtx.fillStyle = '#4ade80';
  sbCtx.font = 'bold 40px sans-serif';
  sbCtx.textAlign = 'center';
  sbCtx.fillText('ARENA CONDÁ', 256, 66);
  sbCtx.fillStyle = '#ffffff';
  sbCtx.font = 'bold 34px monospace';
  sbCtx.fillText('CHAPE  3 x 0  RIVAL', 256, 124);
  const sbTex = new THREE.CanvasTexture(sbCanvas);
  sbTex.colorSpace = THREE.SRGBColorSpace;
  const scoreboard = new THREE.Mesh(
    new THREE.BoxGeometry(26, 8, 1.2),
    new THREE.MeshStandardMaterial({ map: sbTex, emissiveMap: sbTex, emissive: '#ffffff', emissiveIntensity: 0.7 })
  );
  scoreboard.position.set(0, 19.5, -42);
  group.add(scoreboard);

  const collider: ColliderBox = {
    minX: pos[0] - 64,
    maxX: pos[0] + 64,
    minZ: pos[1] - 48,
    maxZ: pos[1] + 48,
  };

  return { group, lights, collider };
}

function buildEuAmoChapecoSign(pos: Vec2): { group: THREE.Group; light: THREE.PointLight } {
  const group = new THREE.Group();
  group.position.set(pos[0], 0, pos[1]);

  // Calçadão stone base
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(14, 0.35, 5),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.85 })
  );
  base.position.y = 0.18;
  base.receiveShadow = true;
  group.add(base);

  // Illuminated "EU ♥ CHAPECÓ" tourist monument sign
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 768, 192);
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 752, 176);

  ctx.font = 'bold 78px Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('EU', 110, 98);
  ctx.fillStyle = '#ef4444';
  ctx.fillText('♥', 210, 100);
  ctx.fillStyle = '#22c55e';
  ctx.fillText('CHAPECÓ', 500, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const signMesh = new THREE.Mesh(
    new THREE.BoxGeometry(11.5, 2.8, 0.65),
    new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: '#ffffff',
      emissiveIntensity: 0.55,
      roughness: 0.4,
    })
  );
  signMesh.position.y = 1.75;
  signMesh.castShadow = true;
  group.add(signMesh);

  const light = new THREE.PointLight('#4ade80', 0, 32);
  light.position.set(0, 3.5, 3);
  group.add(light);

  return { group, light };
}

function buildTerminalUrbano(pos: Vec2): { group: THREE.Group; light: THREE.PointLight; collider: ColliderBox } {
  const group = new THREE.Group();
  group.position.set(pos[0], 0, pos[1]);

  const concrete = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.85 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.55 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.4 });

  // Raised passenger platform
  const platform = new THREE.Mesh(new THREE.BoxGeometry(16, 0.6, 44), concrete);
  platform.position.y = 0.3;
  platform.receiveShadow = true;
  group.add(platform);

  // Canopy roof
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(19, 0.8, 46), roofMat);
  canopy.position.y = 5.8;
  canopy.castShadow = true;
  group.add(canopy);

  // Pillars
  for (const pz of [-18, -6, 6, 18]) {
    for (const px of [-6.5, 6.5]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 5.4, 8), pillarMat);
      p.position.set(px, 3.0, pz);
      group.add(p);
    }
  }

  // Terminal sign
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0369a1';
  ctx.fillRect(0, 0, 512, 112);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TERMINAL URBANO', 256, 56);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(12, 2.2, 0.35),
    new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#e0f2fe', emissiveIntensity: 0.5 })
  );
  sign.position.set(0, 6.9, 23.1);
  group.add(sign);

  const light = new THREE.PointLight('#bae6fd', 0, 55);
  light.position.set(0, 5.0, 0);
  group.add(light);

  const collider: ColliderBox = {
    minX: pos[0] - 8,
    maxX: pos[0] + 8,
    minZ: pos[1] - 22,
    maxZ: pos[1] + 22,
  };

  return { group, light, collider };
}

function buildEcoparque(pos: Vec2): { group: THREE.Group; light: THREE.PointLight } {
  const group = new THREE.Group();
  group.position.set(pos[0], 0, pos[1]);

  // Green park lawn
  const lawn = new THREE.Mesh(
    new THREE.CylinderGeometry(52, 52, 0.22, 28),
    new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.95 })
  );
  lawn.position.y = 0.11;
  lawn.receiveShadow = true;
  group.add(lawn);

  // Decorative lake
  const lake = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 24, 0.28, 24),
    new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.15, metalness: 0.4 })
  );
  lake.position.y = 0.16;
  group.add(lake);

  // Wooden footbridge across the lake
  const woodMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.85 });
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(50, 0.4, 4.2), woodMat);
  bridge.position.y = 1.0;
  bridge.castShadow = true;
  group.add(bridge);

  // Ring of trees around Ecoparque
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.9 });
  const crownMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.85 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const tx = Math.cos(a) * 39;
    const tz = Math.sin(a) * 39;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 4, 6), trunkMat);
    trunk.position.set(tx, 2, tz);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(3.2, 7, 7), crownMat);
    crown.position.set(tx, 6.8, tz);
    group.add(trunk, crown);
  }

  const light = new THREE.PointLight('#a7f3d0', 0, 60);
  light.position.set(0, 12, 0);
  group.add(light);

  return { group, light };
}

export function buildChapecoCity(data: CityMapData): BuiltCity {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const nightLights: THREE.Light[] = [];

  // 1. Ground plane (moves with player in main.ts to cover all of Chapecó seamlessly)
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 4000),
    new THREE.MeshStandardMaterial({
      map: createSidewalkTexture(),
      roughness: 0.92,
      metalness: 0.05,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, 0);
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Parks & Green areas
  const parkGeos: THREE.BufferGeometry[] = [];
  const treePositions: Vec2[] = [];

  for (const park of data.parks) {
    if (park.points.length < 3) continue;
    const shape = new THREE.Shape();
    shape.moveTo(park.points[0][0], -park.points[0][1]);
    for (let i = 1; i < park.points.length; i++) {
      shape.lineTo(park.points[i][0], -park.points[i][1]);
    }
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0.08, 0);
    parkGeos.push(geo);

    // Scatter a few trees around the park perimeter/center
    let cx = 0;
    let cz = 0;
    for (const [x, z] of park.points) {
      cx += x;
      cz += z;
    }
    cx /= park.points.length;
    cz /= park.points.length;
    treePositions.push([cx, cz]);
    for (let i = 0; i < park.points.length; i += Math.max(1, Math.floor(park.points.length / 4))) {
      const [px, pz] = park.points[i];
      treePositions.push([(px + cx) * 0.5, (pz + cz) * 0.5]);
    }
  }

  if (parkGeos.length > 0) {
    const mergedParks = mergeGeometries(parkGeos, false);
    if (mergedParks) {
      const parkMesh = new THREE.Mesh(
        mergedParks,
        new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.95 })
      );
      parkMesh.receiveShadow = true;
      group.add(parkMesh);
    }
  }

  // 3. Roads (merged asphalt + center lines)
  const roadGeos: THREE.BufferGeometry[] = [];
  const stripeGeos: THREE.BufferGeometry[] = [];
  const namedRoads: { name: string; cx: number; cz: number; points: Vec2[] }[] = [];

  for (const road of data.roads) {
    const width = getRoadWidth(road);
    const rGeo = createRoadStrip(road.points, width, 0.14);
    if (rGeo) roadGeos.push(rGeo);

    if (width >= 9.5) {
      const sGeo = createRoadStrip(road.points, 0.32, 0.17);
      if (sGeo) stripeGeos.push(sGeo);
    }

    if (road.name) {
      let cx = 0;
      let cz = 0;
      for (const [x, z] of road.points) {
        cx += x;
        cz += z;
      }
      namedRoads.push({
        name: road.name,
        cx: cx / road.points.length,
        cz: cz / road.points.length,
        points: road.points,
      });
    }
  }

  const asphalt = createAsphaltTextures();
  const roadMaterial = new THREE.MeshStandardMaterial({
    map: asphalt.map,
    bumpMap: asphalt.bumpMap,
    bumpScale: 0.08,
    roughnessMap: asphalt.roughnessMap,
    roughness: 0.88,
    metalness: 0.08,
    envMapIntensity: 1.0,
  });

  if (roadGeos.length > 0) {
    const mergedRoads = mergeGeometries(roadGeos, false);
    if (mergedRoads) {
      const roadMesh = new THREE.Mesh(mergedRoads, roadMaterial);
      roadMesh.receiveShadow = true;
      group.add(roadMesh);
    }
  }

  if (stripeGeos.length > 0) {
    const mergedStripes = mergeGeometries(stripeGeos, false);
    if (mergedStripes) {
      const stripeMesh = new THREE.Mesh(
        mergedStripes,
        new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.7 })
      );
      group.add(stripeMesh);
    }
  }

  // 4. Buildings (extruded & grouped into 4 draw calls!)
  const palette = createBuildingPalette();
  const buckets: THREE.BufferGeometry[][] = palette.materials.map(() => []);

  // Keep landmark areas clean of raw OSM overlaps
  const arenaPos = data.landmarks.find((l) => l.id === 'arena-conda')?.pos;
  const catedralPos = data.landmarks.find((l) => l.id === 'catedral')?.pos;
  const desbravadorPos = data.landmarks.find((l) => l.id === 'desbravador')?.pos;

  for (let i = 0; i < data.buildings.length; i++) {
    const b = data.buildings[i];
    if (b.points.length < 3) continue;

    // Skip footprints directly inside hero landmarks
    if (arenaPos && Math.hypot(b.center[0] - arenaPos[0], b.center[1] - arenaPos[1]) < 68) continue;
    if (catedralPos && Math.hypot(b.center[0] - catedralPos[0], b.center[1] - catedralPos[1]) < 24) continue;
    if (desbravadorPos && Math.hypot(b.center[0] - desbravadorPos[0], b.center[1] - desbravadorPos[1]) < 14) continue;

    try {
      const shape = new THREE.Shape();
      shape.moveTo(b.points[0][0], -b.points[0][1]);
      for (let j = 1; j < b.points.length; j++) {
        shape.lineTo(b.points[j][0], -b.points[j][1]);
      }
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: b.height,
        bevelEnabled: false,
        curveSegments: 1,
      });
      extrudeGeo.rotateX(-Math.PI / 2);

      // Normalize attributes before merging
      const nonIndexed = extrudeGeo.index ? extrudeGeo.toNonIndexed() : extrudeGeo;
      buckets[i % buckets.length].push(nonIndexed);

      // Compute AABB collider
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [px, pz] of b.points) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      // Slightly shrink AABB for forgiving arcade driving
      const shrink = 0.6;
      if (maxX - minX > shrink * 2 && maxZ - minZ > shrink * 2) {
        colliders.push({
          minX: minX + shrink,
          maxX: maxX - shrink,
          minZ: minZ + shrink,
          maxZ: maxZ - shrink,
        });
      }
    } catch {
      // Skip degenerate OSM polygons
    }
  }

  for (let i = 0; i < buckets.length; i++) {
    if (buckets[i].length === 0) continue;
    const merged = mergeGeometries(buckets[i], false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, palette.materials[i]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // 5. Instanced Trees
  if (treePositions.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 3.2, 6);
    const crownGeo = new THREE.ConeGeometry(2.6, 5.5, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.9 });
    const crownMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.85 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);
    const dummy = new THREE.Object3D();

    treePositions.forEach(([x, z], idx) => {
      const scale = 0.8 + ((idx * 37) % 10) * 0.06;
      dummy.position.set(x, 1.6 * scale, z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x, 5.2 * scale, z);
      dummy.updateMatrix();
      crowns.setMatrixAt(idx, dummy.matrix);
    });
    trunks.castShadow = true;
    crowns.castShadow = true;
    group.add(trunks, crowns);
  }

  // 6. Streetlamps along Av. Getúlio Vargas (x ~ 0, z from -550 to +550)
  const lampBulbs = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#fde047',
    emissiveIntensity: 0.2,
  });
  const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.6, roughness: 0.4 });
  const lampCount = 26;
  const lampPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 7.5, 6), poleMat, lampCount * 2);
  const lampHeads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 8, 8), lampBulbs, lampCount * 2);
  const lampDummy = new THREE.Object3D();
  let lIdx = 0;
  for (let i = 0; i < lampCount; i++) {
    const z = -500 + i * 40;
    for (const side of [-1, 1]) {
      const x = side * 9.5;
      lampDummy.position.set(x, 3.75, z);
      lampDummy.updateMatrix();
      lampPoles.setMatrixAt(lIdx, lampDummy.matrix);

      lampDummy.position.set(x - side * 0.6, 7.4, z);
      lampDummy.updateMatrix();
      lampHeads.setMatrixAt(lIdx, lampDummy.matrix);
      lIdx++;
    }
  }
  group.add(lampPoles, lampHeads);

  // 7. Hero Chapecó Landmarks (auto-upgraded if custom .glb files exist in /models/)
  if (desbravadorPos) {
    const { group: desbGroup, light } = buildDesbravador(desbravadorPos);
    group.add(desbGroup);
    nightLights.push(light);
    colliders.push({
      minX: desbravadorPos[0] - 4.5,
      maxX: desbravadorPos[0] + 4.5,
      minZ: desbravadorPos[1] - 4.5,
      maxZ: desbravadorPos[1] + 4.5,
    });
    tryLoadGlbModel('desbravador.glb', { targetHeight: 14.5 }).then((glb) => {
      if (!glb) return;
      desbGroup.children.filter((c) => !(c as THREE.Light).isLight).forEach((c) => desbGroup.remove(c));
      desbGroup.add(glb);
    });
  }

  if (catedralPos) {
    const { group: catGroup, light, collider } = buildCatedral(catedralPos);
    group.add(catGroup);
    nightLights.push(light);
    colliders.push(collider);
    tryLoadGlbModel('catedral.glb', { targetHeight: 42 }).then((glb) => {
      if (!glb) return;
      catGroup.children.filter((c) => !(c as THREE.Light).isLight).forEach((c) => catGroup.remove(c));
      catGroup.add(glb);
    });
  }

  if (arenaPos) {
    const { group: arenaGroup, lights, collider } = buildArenaConda(arenaPos);
    group.add(arenaGroup);
    nightLights.push(...lights);
    colliders.push(collider);
    tryLoadGlbModel('arena-conda.glb', { targetHeight: 22 }).then((glb) => {
      if (!glb) return;
      arenaGroup.children.filter((c) => !(c as THREE.Light).isLight).forEach((c) => arenaGroup.remove(c));
      arenaGroup.add(glb);
    });
  }

  // Phase 4 Chapecó iconic spots: EU ♥ CHAPECÓ sign, Terminal Urbano & Ecoparque
  if (desbravadorPos) {
    const euAmoPos: Vec2 = [desbravadorPos[0] + 22, desbravadorPos[1] + 8];
    const { group: signGroup, light: signLight } = buildEuAmoChapecoSign(euAmoPos);
    group.add(signGroup);
    nightLights.push(signLight);

    const terminalPos: Vec2 = [desbravadorPos[0] - 28, desbravadorPos[1] - 185];
    const { group: termGroup, light: termLight, collider: termCol } = buildTerminalUrbano(terminalPos);
    group.add(termGroup);
    nightLights.push(termLight);
    colliders.push(termCol);

    const ecoPos: Vec2 = [desbravadorPos[0] - 220, desbravadorPos[1] - 160];
    const { group: ecoGroup, light: ecoLight } = buildEcoparque(ecoPos);
    group.add(ecoGroup);
    nightLights.push(ecoLight);
  }

  // Helper: Find nearest named street in Chapecó
  function findNearestStreet(x: number, z: number): string {
    let bestName = 'Centro de Chapecó';
    let bestDistSq = Infinity;
    for (const road of namedRoads) {
      // Quick coarse check
      const cdx = road.cx - x;
      const cdz = road.cz - z;
      if (cdx * cdx + cdz * cdz > 220 * 220) continue;

      for (const [px, pz] of road.points) {
        const dx = px - x;
        const dz = pz - z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestName = road.name;
        }
      }
    }
    return bestName;
  }

  return {
    group,
    groundMesh: ground,
    colliders,
    buildingMaterials: palette.materials,
    roadMaterial,
    nightLights,
    lampBulbs,
    findNearestStreet,
  };
}

