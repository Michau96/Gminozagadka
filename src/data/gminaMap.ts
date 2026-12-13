import { feature } from "topojson-client";
import { geoArea, geoConicEqualArea, geoPath, type GeoPermissibleObjects } from "d3-geo";
import type { GminaType } from "./gus";

export interface GminaUnit {
  teryt: string;
  powiatTeryt: string;
  name: string;
  type: GminaType;
}

export interface GminaPack {
  source: string;
  voivodeshipTeryt: string;
  gminy: GminaUnit[];
  neighbors: number[][];
  topology: {
    objects: { gminy: { geometries: object[] } };
  };
}

export interface DrawnGmina {
  teryt: string;
  powiatTeryt: string;
  name: string;
  type: GminaType;
  path: string;
  neighbors: string[];
}

const cache = new Map<string, Promise<GminaPack>>();

export function loadGminaPack(voivodeshipTeryt: string): Promise<GminaPack> {
  const existing = cache.get(voivodeshipTeryt);
  if (existing) return existing;
  const pending = fetch(`/geo/gminy-${voivodeshipTeryt}.json`).then((response) => {
    if (!response.ok) throw new Error(`Granice gmin ${voivodeshipTeryt}: ${response.status}`);
    return response.json() as Promise<GminaPack>;
  });
  cache.set(voivodeshipTeryt, pending);
  return pending;
}

function projected(shape: GeoPermissibleObjects) {
  const projection = geoConicEqualArea().rotate([-21, 0]).parallels([50, 54]);
  projection.fitExtent(
    [
      [18, 18],
      [622, 622],
    ],
    shape,
  );
  return geoPath(projection);
}

function rewind(geometry: { type: string; coordinates: number[][][][] }) {
  const polygons = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates) as unknown as number[][][][];
  for (const polygon of polygons) {
    const area = geoArea({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: polygon } } as never);
    if (area > 2) polygon[0] = [...polygon[0]].reverse();
  }
}

export function drawPowiatGminas(pack: GminaPack, powiatTeryt: string): DrawnGmina[] {
  const indexes = pack.gminy.map((item, index) => (item.powiatTeryt === powiatTeryt ? index : -1)).filter((index) => index >= 0);
  if (!indexes.length) return [];
  const topology = pack.topology as never;
  const shapes = indexes.map((index) => feature(topology, pack.topology.objects.gminy.geometries[index] as never) as unknown as { geometry: { type: string; coordinates: number[][][][] } });
  for (const shape of shapes) rewind(shape.geometry);
  const coordinates: number[][][][] = [];
  for (const shape of shapes) {
    if (shape.geometry.type === "Polygon") coordinates.push(shape.geometry.coordinates as unknown as number[][][]);
    else coordinates.push(...shape.geometry.coordinates);
  }
  const draw = projected({ type: "MultiPolygon", coordinates } as GeoPermissibleObjects);
  const local = new Set(indexes);
  return indexes.map((index, position) => {
    const unit = pack.gminy[index];
    const neighbors = (pack.neighbors[index] ?? []).filter((neighbor) => local.has(neighbor)).map((neighbor) => pack.gminy[neighbor].teryt);
    return { ...unit, path: draw(shapes[position] as GeoPermissibleObjects) ?? "", neighbors };
  });
}
