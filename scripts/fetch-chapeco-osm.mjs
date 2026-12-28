import fs from 'node:fs';
import path from 'node:path';

// Centro de Chapecó-SC (Praça Coronel Bertaso / Av. Getúlio Vargas / Arena Condá)
const ORIGIN_LAT = -27.1047;
const ORIGIN_LON = -52.6143;

const BBOX = {
  south: -27.1102,
  west: -52.6222,
  north: -27.0988,
  east: -52.6048,
};

const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LON = 111320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

function project(lat, lon) {
  const x = Math.round((lon - ORIGIN_LON) * METERS_PER_DEG_LON * 10) / 10;
  const z = Math.round(-(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT * 10) / 10;
  return [x, z];
}

const query = `[out:json][timeout:45];
(
  way["highway"~"^(trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian)$"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  way["building"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  way["leisure"~"^(park|pitch|stadium|garden)$"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  way["landuse"~"^(grass|recreation_ground|meadow)$"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
);
out body;
>;
out skel qt;`;

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

async function fetchOSM() {
  for (const url of ENDPOINTS) {
    try {
      console.log(`Fetching Chapecó OSM data from ${url}...`);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(45000),
      });
      if (!res.ok) {
        console.warn(`HTTP ${res.status} from ${url}`);
        continue;
      }
      const data = await res.json();
      if (data && Array.isArray(data.elements) && data.elements.length > 100) {
        console.log(`Fetched ${data.elements.length} OSM elements!`);
        return data;
      }
    } catch (err) {
      console.warn(`Failed ${url}:`, err.message);
    }
  }
  throw new Error('All Overpass endpoints failed');
}

function polygonArea(pts) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2;
}

function hashInt(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function estimateHeight(tags, area, id) {
  if (tags.height) {
    const parsed = parseFloat(tags.height);
    if (!Number.isNaN(parsed) && parsed > 2 && parsed < 200) return Math.round(parsed);
  }
  if (tags['building:levels']) {
    const lvls = parseFloat(tags['building:levels']);
    if (!Number.isNaN(lvls) && lvls > 0 && lvls < 60) return Math.round(lvls * 3.3 + 1.5);
  }
  const h = hashInt(String(id));
  if (tags.building === 'church' || tags.building === 'cathedral') return 26;
  if (tags.building === 'stadium') return 18;
  if (tags.building === 'apartments' || tags.building === 'commercial') {
    return 14 + (h % 28);
  }
  if (tags.building === 'house' || tags.building === 'detached') {
    return 4 + (h % 4);
  }
  // Centro de Chapecó has many mid-to-high rises along Getúlio Vargas
  if (area > 600) return 14 + (h % 30);
  if (area > 250) return 9 + (h % 18);
  return 5 + (h % 8);
}

async function main() {
  const osm = await fetchOSM();
  const nodes = new Map();
  for (const el of osm.elements) {
    if (el.type === 'node') {
      nodes.set(el.id, project(el.lat, el.lon));
    }
  }

  const roads = [];
  const buildings = [];
  const parks = [];

  for (const el of osm.elements) {
    if (el.type !== 'way' || !el.nodes || el.nodes.length < 2) continue;
    const tags = el.tags || {};
    const pts = el.nodes.map((id) => nodes.get(id)).filter(Boolean);
    if (pts.length < 2) continue;

    if (tags.highway) {
      roads.push({
        name: tags.name || '',
        type: tags.highway,
        points: pts,
      });
    } else if (tags.building) {
      if (pts.length < 4) continue;
      const area = polygonArea(pts);
      if (area < 18) continue;
      // Compute center for quick spatial checks
      let cx = 0;
      let cz = 0;
      for (const [x, z] of pts) {
        cx += x;
        cz += z;
      }
      cx = Math.round((cx / pts.length) * 10) / 10;
      cz = Math.round((cz / pts.length) * 10) / 10;

      // Skip raw OSM stadium/cathedral footprints where we place custom hero landmarks
      const lowerName = (tags.name || '').toLowerCase();
      if (lowerName.includes('arena condá') || lowerName.includes('catedral')) {
        continue;
      }

      buildings.push({
        name: tags.name || '',
        type: tags.building,
        height: estimateHeight(tags, area, el.id),
        center: [cx, cz],
        points: pts,
      });
    } else if (tags.leisure || tags.landuse) {
      if (pts.length < 4) continue;
      const area = polygonArea(pts);
      if (area < 120) continue;
      parks.push({
        name: tags.name || '',
        type: tags.leisure || tags.landuse,
        points: pts,
      });
    }
  }

  // Exact known landmarks in Centro de Chapecó
  const landmarks = [
    {
      id: 'desbravador',
      name: 'Monumento O Desbravador',
      pos: project(-27.10455, -52.61435),
      description: 'Símbolo de Chapecó na Av. Getúlio Vargas',
    },
    {
      id: 'catedral',
      name: 'Catedral Santo Antônio',
      pos: project(-27.10495, -52.61345),
      description: 'Praça Coronel Bertaso — Centro',
    },
    {
      id: 'arena-conda',
      name: 'Arena Condá',
      pos: project(-27.10415, -52.60715),
      description: 'Estádio da Chapecoense — Rua Clevelândia',
    },
    {
      id: 'getulio-norte',
      name: 'Av. Getúlio Vargas (Norte)',
      pos: project(-27.1010, -52.61435),
      description: 'Principal avenida de Chapecó',
    },
  ];

  const bounds = {
    minX: Math.round((BBOX.west - ORIGIN_LON) * METERS_PER_DEG_LON),
    maxX: Math.round((BBOX.east - ORIGIN_LON) * METERS_PER_DEG_LON),
    minZ: Math.round(-(BBOX.north - ORIGIN_LAT) * METERS_PER_DEG_LAT),
    maxZ: Math.round(-(BBOX.south - ORIGIN_LAT) * METERS_PER_DEG_LAT),
  };

  const output = {
    city: 'Chapecó - SC',
    origin: { lat: ORIGIN_LAT, lon: ORIGIN_LON },
    bounds,
    landmarks,
    roads,
    buildings,
    parks,
  };

  const outPath = path.resolve(
    '/home/komi/.gemini/antigravity/scratch/gta-chapeco/public/data/chapeco-center.json'
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(output));
  const kb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(
    `Saved ${outPath} (${kb} KB): ${roads.length} roads, ${buildings.length} buildings, ${parks.length} parks`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

