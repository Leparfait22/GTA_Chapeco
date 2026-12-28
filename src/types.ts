export type Vec2 = [number, number];

export interface RoadData {
  name: string;
  type: string;
  points: Vec2[];
}

export interface BuildingData {
  name: string;
  type: string;
  height: number;
  center: Vec2;
  points: Vec2[];
}

export interface ParkData {
  name: string;
  type: string;
  points: Vec2[];
}

export interface LandmarkData {
  id: string;
  name: string;
  pos: Vec2;
  description: string;
}

export interface CityMapData {
  city: string;
  origin: { lat: number; lon: number };
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  landmarks: LandmarkData[];
  roads: RoadData[];
  buildings: BuildingData[];
  parks: ParkData[];
}

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type TimeOfDay = 'day' | 'sunset' | 'night';

export type WeatherType = 'clear' | 'rain';

export type VehicleKind = 'sports' | 'pickup' | 'moto' | 'bus' | 'police';


