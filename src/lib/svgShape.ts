export interface ShapeAnchor {
  x: number;
  y: number;
  area: number;
  boxWidth: number;
  boxHeight: number;
  roomWidth: number;
  roomHeight: number;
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
  const measured = rings.map((ring) => ({ ring, area: Math.abs(ringArea(ring)) })).sort((left, right) => right.area - left.area);
  const outer = measured[0];
  const holes = measured.slice(1).filter((ring) => ring.area > 8).map((ring) => ring.ring);
  const anchor = outer ? placeInside(outer.ring, holes, outer.area) : emptyAnchor();
  cache.set(key, anchor);
  return anchor;
}

export function mapLabel(name: string, anchor: ShapeAnchor, fontSize: number, forceFull: boolean): string {
  if (forceFull) return name;
  if (anchor.roomHeight < fontSize * 1.05) return "";
  const chars = [...name];
  const maxChars = Math.floor((anchor.roomWidth * 0.92) / (fontSize * 0.56));
  if (maxChars >= chars.length) return name;
  if (name.includes("-")) {
    const [left, right] = name.split("-");
    for (const [leftCount, rightCount] of [
      [6, 5],
      [5, 4],
      [4, 4],
      [4, 3],
      [3, 3],
    ] as const) {
      const candidate = `${clip(left, leftCount)}-${clip(right, rightCount)}`;
      if ([...candidate].length <= maxChars) return candidate;
    }
  }
  if (maxChars >= 6) return clip(name, maxChars - 1);
  if (maxChars >= 4) {
    const stem = chars.slice(0, 3).join("");
    return chars.length > 3 ? `${stem}.` : stem;
  }
  return "";
}

export interface PlacedLabel {
  id: string;
  text: string;
  x: number;
  y: number;
}

export function layoutMapLabels(
  items: Array<{ id: string; name: string; path: string; emphasize: boolean }>,
  fontSize: number,
): PlacedLabel[] {
  const prepared = items
    .map((item) => {
      const anchor = shapeAnchor(item.id, item.path);
      const text = mapLabel(item.name, anchor, fontSize, item.emphasize);
      return { ...item, anchor, text };
    })
    .filter((item) => item.text.length > 0)
    .sort((left, right) => right.anchor.area - left.anchor.area);

  const accepted: Array<PlacedLabel & { width: number; height: number }> = [];
  for (const item of prepared) {
    const options = item.emphasize ? [item.name] : shorterForms(item.name, item.text);
    let placed: { text: string; x: number; y: number; width: number; height: number } | null = null;
    for (const text of options) {
      const width = textWidth(text, fontSize);
      const height = fontSize * 1.15;
      const slackX = Math.max(0, item.anchor.roomWidth * 0.9 - width) / 2;
      const slackY = Math.max(0, item.anchor.roomHeight * 0.9 - height) / 2;
      for (const [shiftX, shiftY] of [
        [0, 0],
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        const x = item.anchor.x + shiftX * slackX;
        const y = item.anchor.y + shiftY * slackY;
        const rect = { x: x - width / 2, y: y - height / 2, width, height };
        if (accepted.some((other) => overlaps(rect, other, fontSize * 0.12))) continue;
        placed = { text, x, y, width, height };
        break;
      }
      if (placed) break;
    }
    if (!placed && item.emphasize) {
      const width = textWidth(item.name, fontSize);
      const height = fontSize * 1.15;
      placed = { text: item.name, x: item.anchor.x, y: item.anchor.y, width, height };
    }
    if (!placed) continue;
    accepted.push({ id: item.id, ...placed });
  }
  return accepted.map(({ id, text, x, y }) => ({ id, text, x, y }));
}

function shorterForms(name: string, fitted: string): string[] {
  const chars = [...name];
  const forms = [fitted];
  if (name.includes("-")) {
    const [left, right] = name.split("-");
    forms.push(`${clip(left, 4)}-${clip(right, 4)}`, `${clip(left, 3)}-${clip(right, 3)}`);
  }
  for (const count of [12, 10, 8, 6, 4, 3]) {
    if (chars.length > count) forms.push(`${chars.slice(0, count).join("")}.`);
  }
  return [...new Set(forms)];
}

function clip(word: string, count: number): string {
  const chars = [...word];
  if (chars.length <= count) return word;
  return `${chars.slice(0, count).join("")}.`;
}

function textWidth(text: string, fontSize: number): number {
  return [...text].length * fontSize * 0.56;
}

function placeInside(outer: Point[], holes: Point[][], area: number): ShapeAnchor {
  let minX = outer[0].x;
  let maxX = outer[0].x;
  let minY = outer[0].y;
  let maxY = outer[0].y;
  for (const point of outer) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const boxWidth = maxX - minX;
  const boxHeight = maxY - minY;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const steps = 11;
  let best: { x: number; y: number; roomWidth: number; roomHeight: number; score: number } | null = null;
  for (let row = 0; row < steps; row += 1) {
    for (let column = 0; column < steps; column += 1) {
      const x = minX + ((column + 0.5) / steps) * boxWidth;
      const y = minY + ((row + 0.5) / steps) * boxHeight;
      if (!contains(outer, x, y) || holes.some((hole) => contains(hole, x, y))) continue;
      const horizontal = chordSpan(outer, x, y, "h");
      if (!horizontal) continue;
      const snappedX = (horizontal.start + horizontal.end) / 2;
      const vertical = chordSpan(outer, snappedX, y, "v");
      if (!vertical || !contains(outer, snappedX, y)) continue;
      const roomWidth = horizontal.end - horizontal.start;
      const roomHeight = vertical.end - vertical.start;
      const score = roomWidth + roomHeight * 0.45 - Math.hypot(snappedX - centerX, y - centerY) * 0.06;
      if (!best || score > best.score) best = { x: snappedX, y, roomWidth, roomHeight, score };
    }
  }
  if (!best) return { ...centroid(outer), area, boxWidth, boxHeight, roomWidth: boxWidth, roomHeight: boxHeight };
  return { x: best.x, y: best.y, area, boxWidth, boxHeight, roomWidth: best.roomWidth, roomHeight: best.roomHeight };
}

function emptyAnchor(): ShapeAnchor {
  return { x: 0, y: 0, area: 0, boxWidth: 0, boxHeight: 0, roomWidth: 0, roomHeight: 0 };
}

function overlaps(
  left: { x: number; y: number; width: number; height: number },
  right: { x: number; y: number; width: number; height: number },
  pad: number,
): boolean {
  return left.x < right.x + right.width + pad && left.x + left.width + pad > right.x && left.y < right.y + right.height + pad && left.y + left.height + pad > right.y;
}

function readRing(source: string): Point[] {
  const numbers = source.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  const points: Point[] = [];
  for (let index = 0; index + 1 < numbers.length; index += 2) points.push({ x: numbers[index], y: numbers[index + 1] });
  return points;
}

function ringArea(points: Point[]): number {
  let twice = 0;
  for (let index = 0; index < points.length; index += 1) {
    const next = points[(index + 1) % points.length];
    twice += points[index].x * next.y - next.x * points[index].y;
  }
  return twice / 2;
}

function centroid(points: Point[]): { x: number; y: number } {
  let twice = 0;
  let cx = 0;
  let cy = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const cross = current.x * next.y - next.x * current.y;
    twice += cross;
    cx += (current.x + next.x) * cross;
    cy += (current.y + next.y) * cross;
  }
  if (Math.abs(twice) < 1) {
    const average = points.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), { x: 0, y: 0 });
    return { x: average.x / points.length, y: average.y / points.length };
  }
  return { x: cx / (3 * twice), y: cy / (3 * twice) };
}

function contains(ring: Point[], x: number, y: number): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const current = ring[index];
    const prior = ring[previous];
    const crosses = current.y > y !== prior.y > y && x < ((prior.x - current.x) * (y - current.y)) / (prior.y - current.y) + current.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function chordSpan(ring: Point[], x: number, y: number, axis: "h" | "v"): { start: number; end: number } | null {
  const hits: number[] = [];
  for (let index = 0; index < ring.length; index += 1) {
    const current = ring[index];
    const next = ring[(index + 1) % ring.length];
    if (axis === "h") {
      if ((current.y <= y && next.y > y) || (next.y <= y && current.y > y)) {
        const span = next.y - current.y;
        hits.push(current.x + ((y - current.y) / span) * (next.x - current.x));
      }
    } else if ((current.x <= x && next.x > x) || (next.x <= x && current.x > x)) {
      const span = next.x - current.x;
      hits.push(current.y + ((x - current.x) / span) * (next.y - current.y));
    }
  }
  hits.sort((left, right) => left - right);
  const value = axis === "h" ? x : y;
  for (let index = 0; index + 1 < hits.length; index += 2) {
    if (value >= hits[index] - 0.5 && value <= hits[index + 1] + 0.5) return { start: hits[index], end: hits[index + 1] };
  }
  return null;
}
