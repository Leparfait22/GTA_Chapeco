declare module 'pbf' {
  export class PbfReader {
    constructor(buf: ArrayBuffer | Uint8Array);
  }
}

declare module '@mapbox/vector-tile' {
  import type { PbfReader } from 'pbf';
  export interface MvtPoint {
    x: number;
    y: number;
  }
  export interface MvtFeature {
    type: number; // 1 = Point, 2 = LineString, 3 = Polygon
    id?: number;
    extent: number;
    properties: Record<string, string | number | boolean | undefined>;
    loadGeometry(): MvtPoint[][];
  }
  export interface MvtLayer {
    length: number;
    extent: number;
    feature(index: number): MvtFeature;
  }
  export class VectorTile {
    layers: Record<string, MvtLayer>;
    constructor(pbf: PbfReader);
  }
}
