import * as THREE from 'three';

export interface BuildingPalette {
  materials: THREE.MeshStandardMaterial[];
  emissiveMaterials: THREE.MeshStandardMaterial[];
}

function makeFacadeTexture(
  baseColor: string,
  windowLitColor: string,
  windowDarkColor: string,
  cols: number,
  rows: number,
  seed: number
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 256;
  const h = 256;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const emCtx = emCanvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  emCtx.fillStyle = '#000000';
  emCtx.fillRect(0, 0, w, h);

  // Subtle horizontal concrete bands
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  const rowH = h / rows;
  const colW = w / cols;
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, r * rowH, w, 3);
  }

  let rng = seed;
  const rand = () => {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    return rng / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const padX = colW * 0.18;
      const padY = rowH * 0.22;
      const wx = c * colW + padX;
      const wy = r * rowH + padY;
      const ww = colW - padX * 2;
      const wh = rowH - padY * 2;

      const isLit = rand() > 0.52;
      ctx.fillStyle = isLit ? windowLitColor : windowDarkColor;
      ctx.fillRect(wx, wy, ww, wh);

      // Subtle glass reflection
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(wx, wy, ww, wh * 0.35);

      if (isLit) {
        emCtx.fillStyle = rand() > 0.3 ? '#ffd88a' : '#bfe8ff';
        emCtx.fillRect(wx, wy, ww, wh);
      }
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(0.06, 0.06);

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.repeat.set(0.06, 0.06);

  return { map, emissiveMap };
}

export function createBuildingPalette(): BuildingPalette {
  const styles = [
    { base: '#d6d3cd', lit: '#93c5fd', dark: '#334155', cols: 6, rows: 8, seed: 101 },
    { base: '#b8c4cf', lit: '#bae6fd', dark: '#1e293b', cols: 8, rows: 10, seed: 202 },
    { base: '#cbb8a3', lit: '#fde68a', dark: '#3f3f46', cols: 5, rows: 7, seed: 303 },
    { base: '#9ca3af', lit: '#cbd5e1', dark: '#1f2937', cols: 7, rows: 9, seed: 404 },
  ];

  const materials: THREE.MeshStandardMaterial[] = [];

  for (const s of styles) {
    const { map, emissiveMap } = makeFacadeTexture(
      s.base,
      s.lit,
      s.dark,
      s.cols,
      s.rows,
      s.seed
    );
    const mat = new THREE.MeshStandardMaterial({
      map,
      emissive: new THREE.Color('#ffdfa0'),
      emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.78,
      metalness: 0.12,
    });
    materials.push(mat);
  }

  return { materials, emissiveMaterials: materials };
}

export function createPitchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  // Striped grass
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#15803d' : '#166534';
    ctx.fillRect((i * 512) / 12, 0, 512 / 12 + 1, 320);
  }

  // White pitch markings
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, 472, 280);
  ctx.beginPath();
  ctx.moveTo(256, 20);
  ctx.lineTo(256, 300);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(256, 160, 42, 0, Math.PI * 2);
  ctx.stroke();

  // Penalty boxes
  ctx.strokeRect(20, 80, 70, 160);
  ctx.strokeRect(422, 80, 70, 160);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface AsphaltTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function createAsphaltTextures(): AsphaltTextures {
  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const cCtx = colCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base dark asphalt
  cCtx.fillStyle = '#232832';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);

  // Subtle tire wear tracks along V
  cCtx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  cCtx.fillRect(size * 0.18, 0, size * 0.16, size);
  cCtx.fillRect(size * 0.66, 0, size * 0.16, size);

  // Aggregate mineral noise grain
  let seed = 4242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 4500; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const v = Math.floor(28 + rand() * 34);
    cCtx.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    cCtx.fillRect(x, y, 2, 2);

    const bv = Math.floor(90 + rand() * 80);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);

    const rv = Math.floor(165 + rand() * 80);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, 2, 2);
  }

  // Subtle curb edges on sides of road U
  cCtx.fillStyle = '#525b6b';
  cCtx.fillRect(0, 0, 8, size);
  cCtx.fillRect(size - 8, 0, 8, size);

  const setup = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };

  return {
    map: setup(colCanvas, true),
    bumpMap: setup(bumpCanvas, false),
    roughnessMap: setup(roughCanvas, false),
  };
}

export function createSidewalkTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#555d69';
  ctx.fillRect(0, 0, size, size);

  // Subtle concrete paving grid
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 2;
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  let seed = 9191;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 1800; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const v = Math.floor(72 + rand() * 32);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 90);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}


