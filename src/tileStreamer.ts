import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PbfReader } from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';
import type { ColliderBox, RoadData, Vec2 } from './types';

interface LoadedTile {
  key: string;
  tx: number;
  ty: number;
  group: THREE.Group;
  colliders: ColliderBox[];
  roads: RoadData[];
  namedStreets: { name: string; x: number; z: number }[];
}

const ZOOM = 14;
const METERS_PER_DEG_LAT = 111320;

function lonLatToTile(lon: number, lat: number, z: number): [number, number] {
  const n = Math.pow(2, z);
  const tx = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const ty = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return [tx, ty];
}

function tilePixelToLonLat(
  tx: number,
  ty: number,
  px: number,
  py: number,
  extent: number,
  z: number
): [number, number] {
  const n = Math.pow(2, z);
  const lon = ((tx + px / extent) / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + py / extent)) / n)));
  const lat = (latRad * 180) / Math.PI;
  return [lon, lat];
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
    if (len < 0.3) continue;

    const pad = width * 0.28;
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

export class OpenFreeMapStreamer {
  public readonly group = new THREE.Group();
  public loadedCount = 0;
  public loadingCount = 0;

  private tileTemplate: string | null = null;
  private readonly loaded = new Map<string, LoadedTile>();
  private readonly pending = new Set<string>();
  private lastCenterTileKey = '';

  private readonly originLat: number;
  private readonly originLon: number;
  private readonly metersPerDegLon: number;
  private readonly coreBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  private readonly roadMaterial: THREE.MeshStandardMaterial;
  private readonly buildingMaterials: THREE.MeshStandardMaterial[];
  private readonly stripeMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.7 });
  private readonly parkMat = new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.95 });
  private readonly waterMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    roughness: 0.16,
    metalness: 0.45,
  });

  // Cached flat arrays rebuilt only when tiles load/unload
  private cachedColliders: ColliderBox[] = [];
  private cachedRoads: RoadData[] = [];

  constructor(params: {
    originLat: number;
    originLon: number;
    coreBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    roadMaterial: THREE.MeshStandardMaterial;
    buildingMaterials: THREE.MeshStandardMaterial[];
  }) {
    this.originLat = params.originLat;
    this.originLon = params.originLon;
    this.metersPerDegLon = METERS_PER_DEG_LAT * Math.cos((this.originLat * Math.PI) / 180);
    this.coreBounds = params.coreBounds;
    this.roadMaterial = params.roadMaterial;
    this.buildingMaterials = params.buildingMaterials;

    this.initTileTemplate();
  }

  private async initTileTemplate(): Promise<void> {
    try {
      const res = await fetch('https://tiles.openfreemap.org/planet');
      if (!res.ok) return;
      const json = await res.json();
      if (Array.isArray(json.tiles) && typeof json.tiles[0] === 'string') {
        this.tileTemplate = json.tiles[0];
        this.lastCenterTileKey = ''; // trigger immediate load on next update
      }
    } catch {
      // Offline fallback: Centro local JSON continues working seamlessly
    }
  }

  public worldToLonLat(x: number, z: number): [number, number] {
    const lon = this.originLon + x / this.metersPerDegLon;
    const lat = this.originLat - z / METERS_PER_DEG_LAT;
    return [lon, lat];
  }

  public lonLatToWorld(lon: number, lat: number): Vec2 {
    const x = (lon - this.originLon) * this.metersPerDegLon;
    const z = -(lat - this.originLat) * METERS_PER_DEG_LAT;
    return [x, z];
  }

  private isInsideCore(x: number, z: number, margin = 10): boolean {
    return (
      x > this.coreBounds.minX + margin &&
      x < this.coreBounds.maxX - margin &&
      z > this.coreBounds.minZ + margin &&
      z < this.coreBounds.maxZ - margin
    );
  }

  public update(playerX: number, playerZ: number): void {
    if (!this.tileTemplate) return;

    const [lon, lat] = this.worldToLonLat(playerX, playerZ);
    const [cx, cy] = lonLatToTile(lon, lat, ZOOM);
    const centerKey = `${cx}/${cy}`;
    if (centerKey === this.lastCenterTileKey) return;
    this.lastCenterTileKey = centerKey;

    // Stream 3x3 grid of z=14 tiles (~6km x 6km around the player!)
    const needed = new Set<string>();
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const tx = cx + dx;
        const ty = cy + dy;
        const key = `${ZOOM}/${tx}/${ty}`;
        needed.add(key);
        if (!this.loaded.has(key) && !this.pending.has(key)) {
          this.loadTile(tx, ty, key);
        }
      }
    }

    // Unload distant tiles (distance > 2 tiles) to keep RAM & GPU low
    let changed = false;
    for (const [key, tile] of this.loaded.entries()) {
      if (Math.abs(tile.tx - cx) > 2 || Math.abs(tile.ty - cy) > 2) {
        this.disposeTile(tile);
        this.loaded.delete(key);
        changed = true;
      }
    }
    if (changed) this.rebuildCaches();
  }

  private disposeTile(tile: LoadedTile): void {
    this.group.remove(tile.group);
    tile.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });
  }

  private rebuildCaches(): void {
    this.loadedCount = this.loaded.size;
    const cols: ColliderBox[] = [];
    const rds: RoadData[] = [];
    for (const tile of this.loaded.values()) {
      for (const c of tile.colliders) cols.push(c);
      for (const r of tile.roads) rds.push(r);
    }
    this.cachedColliders = cols;
    this.cachedRoads = rds;
  }

  public getStreamedColliders(): ColliderBox[] {
    return this.cachedColliders;
  }

  public getStreamedRoads(): RoadData[] {
    return this.cachedRoads;
  }

  public findNearestStreet(x: number, z: number): string | null {
    let best: string | null = null;
    let bestSq = 260 * 260;
    for (const tile of this.loaded.values()) {
      for (const st of tile.namedStreets) {
        const dx = st.x - x;
        const dz = st.z - z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestSq) {
          bestSq = dSq;
          best = st.name;
        }
      }
    }
    return best;
  }

  private async loadTile(tx: number, ty: number, key: string): Promise<void> {
    if (!this.tileTemplate) return;
    this.pending.add(key);
    this.loadingCount = this.pending.size;

    try {
      const url = this.tileTemplate
        .replace('{z}', String(ZOOM))
        .replace('{x}', String(tx))
        .replace('{y}', String(ty));

      const res = await fetch(url);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      const vt = new VectorTile(new PbfReader(new Uint8Array(buf)));

      const tileGroup = new THREE.Group();
      const colliders: ColliderBox[] = [];
      const roads: RoadData[] = [];
      const namedStreets: { name: string; x: number; z: number }[] = [];

      const roadGeos: THREE.BufferGeometry[] = [];
      const stripeGeos: THREE.BufferGeometry[] = [];
      const parkGeos: THREE.BufferGeometry[] = [];
      const waterGeos: THREE.BufferGeometry[] = [];
      const buildingBuckets: THREE.BufferGeometry[][] = this.buildingMaterials.map(() => []);

      // 1. Transportation (roads)
      const transLayer = vt.layers['transportation'];
      if (transLayer) {
        for (let i = 0; i < transLayer.length; i++) {
          const feat = transLayer.feature(i);
          if (feat.type !== 2) continue; // LineString only
          const cls = String(feat.properties['class'] || 'minor');
          if (cls === 'path' || cls === 'track' || cls === 'rail') continue;

          const width =
            cls === 'motorway' || cls === 'trunk'
              ? 15
              : cls === 'primary'
              ? 13
              : cls === 'secondary'
              ? 11
              : cls === 'tertiary'
              ? 9.5
              : 7.5;

          const lines = feat.loadGeometry();
          for (const line of lines) {
            if (line.length < 2) continue;
            const pts: Vec2[] = [];
            let outsideCount = 0;
            for (const p of line) {
              const [lon, lat] = tilePixelToLonLat(tx, ty, p.x, p.y, feat.extent, ZOOM);
              const wp = this.lonLatToWorld(lon, lat);
              pts.push(wp);
              if (!this.isInsideCore(wp[0], wp[1], -20)) outsideCount++;
            }
            // Skip roads completely inside the prebuilt detailed Centro
            if (outsideCount === 0) continue;

            const rGeo = createRoadStrip(pts, width, 0.13);
            if (rGeo) roadGeos.push(rGeo);
            if (width >= 9.5) {
              const sGeo = createRoadStrip(pts, 0.3, 0.16);
              if (sGeo) stripeGeos.push(sGeo);
            }
            roads.push({ name: '', type: cls, points: pts });
          }
        }
      }

      // 2. Transportation names (real street names across all of Chapecó!)
      const nameLayer = vt.layers['transportation_name'];
      if (nameLayer) {
        for (let i = 0; i < nameLayer.length; i++) {
          const feat = nameLayer.feature(i);
          const name = String(feat.properties['name'] || feat.properties['name:pt'] || '');
          if (!name) continue;
          const geom = feat.loadGeometry();
          if (!geom.length || !geom[0].length) continue;
          const mid = geom[0][Math.floor(geom[0].length / 2)];
          const [lon, lat] = tilePixelToLonLat(tx, ty, mid.x, mid.y, feat.extent, ZOOM);
          const [wx, wz] = this.lonLatToWorld(lon, lat);
          namedStreets.push({ name, x: wx, z: wz });
        }
      }

      // 3. Buildings (extruded outside Centro core)
      const bldLayer = vt.layers['building'];
      if (bldLayer) {
        for (let i = 0; i < bldLayer.length; i++) {
          const feat = bldLayer.feature(i);
          if (feat.type !== 3) continue; // Polygon
          const rings = feat.loadGeometry();
          if (!rings.length || rings[0].length < 4) continue;

          const outer = rings[0];
          const pts: Vec2[] = [];
          let cx = 0;
          let cz = 0;
          let minX = Infinity;
          let maxX = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;

          for (const p of outer) {
            const [lon, lat] = tilePixelToLonLat(tx, ty, p.x, p.y, feat.extent, ZOOM);
            const [wx, wz] = this.lonLatToWorld(lon, lat);
            pts.push([wx, wz]);
            cx += wx;
            cz += wz;
            if (wx < minX) minX = wx;
            if (wx > maxX) maxX = wx;
            if (wz < minZ) minZ = wz;
            if (wz > maxZ) maxZ = wz;
          }
          cx /= pts.length;
          cz /= pts.length;

          // Avoid duplicating buildings already built in Centro
          if (this.isInsideCore(cx, cz, -15)) continue;

          const rawH = Number(feat.properties['render_height'] || 0);
          const height = rawH > 3 && rawH < 140 ? rawH : 5 + ((i * 17) % 14);

          try {
            const shape = new THREE.Shape();
            shape.moveTo(pts[0][0], -pts[0][1]);
            for (let j = 1; j < pts.length; j++) {
              shape.lineTo(pts[j][0], -pts[j][1]);
            }
            shape.closePath();

            const extrude = new THREE.ExtrudeGeometry(shape, {
              depth: height,
              bevelEnabled: false,
              curveSegments: 1,
            });
            extrude.rotateX(-Math.PI / 2);
            const nonIndexed = extrude.index ? extrude.toNonIndexed() : extrude;
            buildingBuckets[i % buildingBuckets.length].push(nonIndexed);

            if (maxX - minX > 2 && maxZ - minZ > 2) {
              colliders.push({
                minX: minX + 0.5,
                maxX: maxX - 0.5,
                minZ: minZ + 0.5,
                maxZ: maxZ - 0.5,
              });
            }
          } catch {
            // Skip degenerate polygon
          }
        }
      }

      // 4. Parks & Water
      const buildFlatLayer = (layerName: string, targetArr: THREE.BufferGeometry[], y: number) => {
        const layer = vt.layers[layerName];
        if (!layer) return;
        for (let i = 0; i < layer.length; i++) {
          const feat = layer.feature(i);
          if (feat.type !== 3) continue;
          const rings = feat.loadGeometry();
          if (!rings.length || rings[0].length < 4) continue;
          const pts: Vec2[] = [];
          let cx = 0;
          let cz = 0;
          for (const p of rings[0]) {
            const [lon, lat] = tilePixelToLonLat(tx, ty, p.x, p.y, feat.extent, ZOOM);
            const wp = this.lonLatToWorld(lon, lat);
            pts.push(wp);
            cx += wp[0];
            cz += wp[1];
          }
          if (this.isInsideCore(cx / pts.length, cz / pts.length, 0)) continue;
          try {
            const shape = new THREE.Shape();
            shape.moveTo(pts[0][0], -pts[0][1]);
            for (let j = 1; j < pts.length; j++) shape.lineTo(pts[j][0], -pts[j][1]);
            shape.closePath();
            const g = new THREE.ShapeGeometry(shape);
            g.rotateX(-Math.PI / 2);
            g.translate(0, y, 0);
            targetArr.push(g);
          } catch {
            // Skip degenerate
          }
        }
      };

      buildFlatLayer('park', parkGeos, 0.07);
      buildFlatLayer('water', waterGeos, 0.09);

      // Merge per-tile draw calls for 60 FPS
      if (parkGeos.length) {
        const m = mergeGeometries(parkGeos, false);
        if (m) tileGroup.add(new THREE.Mesh(m, this.parkMat));
      }
      if (waterGeos.length) {
        const m = mergeGeometries(waterGeos, false);
        if (m) tileGroup.add(new THREE.Mesh(m, this.waterMat));
      }
      if (roadGeos.length) {
        const m = mergeGeometries(roadGeos, false);
        if (m) {
          const mesh = new THREE.Mesh(m, this.roadMaterial);
          mesh.receiveShadow = true;
          tileGroup.add(mesh);
        }
      }
      if (stripeGeos.length) {
        const m = mergeGeometries(stripeGeos, false);
        if (m) tileGroup.add(new THREE.Mesh(m, this.stripeMat));
      }
      for (let b = 0; b < buildingBuckets.length; b++) {
        if (!buildingBuckets[b].length) continue;
        const m = mergeGeometries(buildingBuckets[b], false);
        if (!m) continue;
        const mesh = new THREE.Mesh(m, this.buildingMaterials[b]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        tileGroup.add(mesh);
      }

      this.group.add(tileGroup);
      this.loaded.set(key, {
        key,
        tx,
        ty,
        group: tileGroup,
        colliders,
        roads,
        namedStreets,
      });
      this.rebuildCaches();
    } catch {
      // Ignore transient network errors for individual tiles
    } finally {
      this.pending.delete(key);
      this.loadingCount = this.pending.size;
    }
  }
}
