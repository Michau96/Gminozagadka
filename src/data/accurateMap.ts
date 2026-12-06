import { feature, merge } from "topojson-client";
import { geoConicEqualArea, geoPath, type GeoPermissibleObjects } from "d3-geo";
import raw from "./poland-topo.json";

interface GeometryObject {
  type: string;
  arcs?: number[] | number[][] | number[][][];
}

interface PolandTopo {
  powiatIds: string[];
  voivodeships: Record<string, number[]>;
  neighbors: number[][];
  topology: {
    objects: { powiaty: { geometries: GeometryObject[] } };
  };
}

export interface PowiatMap {
  viewBox: string;
  paths: Record<string, string>;
  neighbors: Record<string, string[]>;
}

const file = raw as PolandTopo;
const topology = file.topology as never;
const WIDTH = 640;
const COUNTRY_HEIGHT = 720;

function projected(shape: GeoPermissibleObjects, width: number, height: number, pad: number) {
  const projection = geoConicEqualArea().rotate([-21, 0]).parallels([50, 54]);
  projection.fitExtent(
    [
      [pad, pad],
      [width - pad, height - pad],
    ],
    shape,
  );
  return geoPath(projection);
}

function voiShape(indexes: number[]): GeoPermissibleObjects {
  const geometries = indexes.map((index) => file.topology.objects.powiaty.geometries[index]);
  return merge(topology, geometries as never[]) as GeoPermissibleObjects;
}

const countryShape = voiShape(file.powiatIds.map((_, index) => index));
const countryProjection = geoConicEqualArea().rotate([-21, 0]).parallels([50, 54]);
countryProjection.fitExtent(
  [
    [14, 14],
    [WIDTH - 14, COUNTRY_HEIGHT - 14],
  ],
  countryShape,
);
const countryPath = geoPath(countryProjection);

export const MAP_VIEWBOX = `0 0 ${WIDTH} ${COUNTRY_HEIGHT}`;

export const VOIVODESHIP_PATHS: Record<string, string> = Object.fromEntries(
  Object.entries(file.voivodeships).map(([id, indexes]) => [id, countryPath(voiShape(indexes)) ?? ""]),
);

export function projectCountryPoint(lat: number, lng: number): { x: number; y: number } {
  const point = countryProjection([lng, lat]);
  return point ? { x: point[0], y: point[1] } : { x: 0, y: 0 };
}

export const POWIAT_MAPS: Record<string, PowiatMap> = Object.fromEntries(
  Object.entries(file.voivodeships).map(([voivodeshipId, indexes]) => {
    const shape = voiShape(indexes);
    const draw = projected(shape, WIDTH, WIDTH, 18);
    const local = new Set(indexes.map((index) => file.powiatIds[index]));
    const paths: Record<string, string> = {};
    const neighborMap: Record<string, string[]> = {};
    for (const index of indexes) {
      const id = file.powiatIds[index];
      const geometry = feature(topology, file.topology.objects.powiaty.geometries[index] as never);
      paths[id] = draw(geometry) ?? "";
      neighborMap[id] = (file.neighbors[index] ?? []).map((neighbor) => file.powiatIds[neighbor]).filter((neighborId) => local.has(neighborId));
    }
    return [voivodeshipId, { viewBox: "0 0 640 640", paths, neighbors: neighborMap }];
  }),
);
