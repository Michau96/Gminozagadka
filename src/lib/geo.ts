export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.asin(Math.min(1, Math.sqrt(a)));
  return Math.round(R * c);
}

export function bearingDegrees(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return (Math.atan2(y, x) * 180) / Math.PI;
}

const COMPASS: Array<[number, string, string]> = [
  [22.5, "N", "↑"],
  [67.5, "NE", "↗"],
  [112.5, "E", "→"],
  [157.5, "SE", "↘"],
  [202.5, "S", "↓"],
  [247.5, "SW", "↙"],
  [292.5, "W", "←"],
  [337.5, "NW", "↖"],
  [360, "N", "↑"],
];

export function compassLabel(fromLat: number, fromLng: number, toLat: number, toLng: number): string {
  const normalized = (bearingDegrees(fromLat, fromLng, toLat, toLng) + 360) % 360;
  const point = COMPASS.find(([max]) => normalized < max) ?? COMPASS[0];
  return `${point[2]} ${point[1]}`;
}

export function formatDistance(km: number, direction: string): string {
  if (km <= 1) return "0 km";
  return `${km} km ${direction}`;
}

export function heatColor(distanceKm: number, neighbor: boolean): string {
  if (neighbor) return "#b42318";
  if (distanceKm < 140) return "#e85d04";
  if (distanceKm < 250) return "#f08a24";
  if (distanceKm < 400) return "#e6b325";
  return "#f3e6c4";
}

const POLISH_ASCII: Record<string, string> = {
  ą: "a",
  ć: "c",
  ę: "e",
  ł: "l",
  ń: "n",
  ó: "o",
  ś: "s",
  ź: "z",
  ż: "z",
};

export function fold(value: string): string {
  return value
    .toLocaleLowerCase("pl")
    .replace(/[ąćęłńóśźż]/g, (char) => POLISH_ASCII[char] ?? char)
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

export function compareStat(
  guess: number,
  target: number,
  margin: number,
): "higher" | "lower" | "similar" {
  if (guess > target + margin) return "higher";
  if (guess < target - margin) return "lower";
  return "similar";
}
