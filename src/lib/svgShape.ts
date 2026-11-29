export interface ShapeAnchor {
  x: number;
  y: number;
  area: number;
  boxWidth: number;
  boxHeight: number;
}

interface Point {
  x: number;
  y: number;
}

const cache = new Map<string, ShapeAnchor>();

export function shapeAnchor(key: string, path: string): ShapeAnchor {
  const cached = cache.get(key);
  if (cached) return cached;
  const rings = path
    .trim()
    .split(/(?=[Mm])/)
    .map(readRing)
    .filter((ring) => ring.length >= 3);
  const best = rings
    .map((ring) => ({ ring, ...measure(ring) }))
    .sort((left, right) => right.area - left.area)[0];
  const anchor = best
    ? { x: best.cx, y: best.cy, area: best.area, boxWidth: best.boxWidth, boxHeight: best.boxHeight }
    : { x: 0, y: 0, area: 0, boxWidth: 0, boxHeight: 0 };
  cache.set(key, anchor);
  return anchor;
}

export function mapLabel(name: string, anchor: ShapeAnchor, fontSize: number, forceFull: boolean): string {
  if (forceFull) return name;
  const width = [...name].length * fontSize * 0.56;
  const cramped = width > anchor.boxWidth * 0.85 || anchor.boxHeight < fontSize * 1.7 || anchor.area < fontSize * fontSize * 8;
  if (!cramped) return name;
  const word = name.split(/\s+/)[0] ?? name;
  const chars = [...word];
  const count = chars.length <= 4 ? chars.length : 3;
  const stem = chars.slice(0, count).join("");
  return stem.length < chars.length ? `${stem}.` : stem;
}

function readRing(source: string): Point[] {
  const numbers = source.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  const points: Point[] = [];
  for (let index = 0; index + 1 < numbers.length; index += 2) {
    points.push({ x: numbers[index], y: numbers[index + 1] });
  }
  return points;
}

function measure(points: Point[]): { cx: number; cy: number; area: number; boxWidth: number; boxHeight: number } {
  let twice = 0;
  let cx = 0;
  let cy = 0;
  let minX = points[0].x;
  let maxX = points[0].x;
  let minY = points[0].y;
  let maxY = points[0].y;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const cross = current.x * next.y - next.x * current.y;
    twice += cross;
    cx += (current.x + next.x) * cross;
    cy += (current.y + next.y) * cross;
    minX = Math.min(minX, current.x);
    maxX = Math.max(maxX, current.x);
    minY = Math.min(minY, current.y);
    maxY = Math.max(maxY, current.y);
  }
  const area = Math.abs(twice) / 2;
  if (area < 1) {
    const average = points.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), { x: 0, y: 0 });
    return {
      cx: average.x / points.length,
      cy: average.y / points.length,
      area,
      boxWidth: maxX - minX,
      boxHeight: maxY - minY,
    };
  }
  return { cx: cx / (3 * twice), cy: cy / (3 * twice), area, boxWidth: maxX - minX, boxHeight: maxY - minY };
}
