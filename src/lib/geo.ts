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

export const VOIVODESHIP_SPAN_KM = 520;
export const POWIAT_SPAN_KM = 150;
export const GMINA_SPAN_KM = 40;

export function closenessPercent(distanceKm: number, neighbor: boolean, spanKm: number): number {
  if (distanceKm <= 1) return 100;
  const linear = Math.round((1 - distanceKm / spanKm) * 100);
  const base = Math.max(8, Math.min(94, linear));
  return neighbor ? Math.max(base, 88) : base;
}

export function heatColor(distanceKm: number, neighbor: boolean, spanKm = VOIVODESHIP_SPAN_KM): string {
  return heatFill(closenessPercent(distanceKm, neighbor, spanKm));
}

export const DISTANCE_SCALE = "linear-gradient(90deg,#b91c1c,#dc2626,#f97316,#eab308,#65a30d,#22c55e)";
export const TARGET_FILL = "#006837";

export function heatFill(percent: number): string {
  if (percent >= 88) return "#22c55e";
  if (percent >= 68) return "#65a30d";
  if (percent >= 48) return "#eab308";
  if (percent >= 30) return "#f97316";
  return "#b91c1c";
}

export function heatInk(percent: number): "light" | "dark" {
  return percent >= 30 && percent < 68 ? "dark" : "light";
}

export function heatMark(_percent: number): string {
  return "";
}

export function heatWord(percent: number): string {
  if (percent >= 88) return "Blisko";
  if (percent >= 68) return "Niedaleko";
  if (percent >= 42) return "Średnio";
  return "Daleko";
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

