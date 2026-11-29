import { VOIVODESHIP_PATHS } from "../data/mapPaths";
import type { Stage } from "../lib/game";

const WEST = 14.12;
const EAST = 24.15;
const NORTH = 54.84;
const SOUTH = 49.0;

export function PolandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`gmina-mark ${className ?? ""}`} aria-hidden="true">
      <GminaMarkArtwork />
    </svg>
  );
}

function GminaMarkArtwork() {
  return (
    <>
      <defs>
        <linearGradient id="gmina-mark-fill" x1="4" y1="2" x2="60" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#047857" />
          <stop offset="1" stopColor="#006837" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="7" fill="url(#gmina-mark-fill)" />
      <g fill="none" stroke="#ffffff" strokeOpacity="0.15" strokeWidth="1.25" strokeLinecap="round">
        <path d="M5 20c10-4 22 6 32 1s16-2 22 2" />
        <path d="M4 33c12-5 24 7 36 1s14-1 20 3" />
        <path d="M6 47c11-4 20 5 32 0s15 1 20-2" />
      </g>
      <rect x="3.25" y="3.25" width="57.5" height="57.5" rx="5" fill="none" stroke="#ffffff" strokeWidth="1.6" />
      <g transform="translate(9.6 7.5) scale(0.07)">
        {Object.values(VOIVODESHIP_PATHS).map((d, index) => (
          <path key={index} d={d} fill="#ffffff" stroke="#ffffff" strokeWidth={8} strokeLinejoin="round" />
        ))}
      </g>
      <path
        d="M38.3 47.4C35.8 40.9 41.7 34 41.9 26.8 42 23.4 38.6 21.2 36.2 20.2"
        fill="none"
        stroke="#065f46"
        strokeOpacity="0.5"
        strokeWidth="1.05"
        strokeLinecap="round"
      />
      <circle cx="38.5" cy="46.8" r="5.2" fill="#f59e0b" opacity="0.38" />
      <path d="M38.5 43.6 41.7 46.8 38.5 50 35.3 46.8Z" fill="#fbbf24" />
    </>
  );
}

export function LocalitySign({ name, detail, mini = false }: { name: string; detail?: string; mini?: boolean }) {
  return (
    <div className={mini ? "locality-sign locality-sign-mini w-full min-w-0" : "locality-sign w-full"}>
      <p className={mini ? "truncate" : "text-balance text-[clamp(1.35rem,5.4vw,2rem)] font-extrabold leading-tight tracking-tight"}>{name}</p>
      {detail && !mini && <p className="mt-1 text-xs font-semibold tracking-wide text-white/90">{detail}</p>}
    </div>
  );
}

export function GminaStamp({ name, date }: { name: string; date: string }) {
  const label = name.length > 18 ? `${name.slice(0, 17)}…` : name;
  return (
    <svg viewBox="0 0 180 180" className="stamp-in pointer-events-none absolute -right-1 -top-5 h-32 w-32 sm:h-36 sm:w-36" role="img" aria-label={`Zaliczono, ${name}, ${date}`}>
      <circle cx="90" cy="90" r="78" fill="none" stroke="currentColor" strokeWidth="5" />
      <circle cx="90" cy="90" r="68" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 4" />
      <text x="90" y="78" textAnchor="middle" fill="currentColor" fontSize="15" fontWeight="700" letterSpacing="1.5">
        ZALICZONO
      </text>
      <text x="90" y="100" textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="700">
        {label}
      </text>
      <text x="90" y="120" textAnchor="middle" fill="currentColor" fontSize="11" fontWeight="600">
        {date}
      </text>
    </svg>
  );
}

export function PlaceOnMap({ voivodeshipId, lat, lng, label }: { voivodeshipId: string; lat: number; lng: number; label: string }) {
  const d = VOIVODESHIP_PATHS[voivodeshipId];
  if (!d) return null;
  const bounds = pathBounds(d);
  const pin = projectPoland(lat, lng);
  const pad = 28;
  const view = `${bounds.minX - pad} ${bounds.minY - pad} ${bounds.width + pad * 2} ${bounds.height + pad * 2}`;
  return (
    <figure className="overflow-hidden rounded-lg bg-[#e7f2ea] dark:bg-emerald-950/40">
      <svg viewBox={view} className="mx-auto h-44 w-full" role="img" aria-label={`Położenie: ${label}`}>
        <path d={d} fill="#006837" />
        <g transform={`translate(${pin.x} ${pin.y})`}>
          <path d="M0-16c-4.4 0-8 3.5-8 8 0 6 8 14 8 14s8-8 8-14c0-4.5-3.6-8-8-8z" fill="#fff" />
          <circle r="3.2" cy="-8" fill="#dc2626" />
        </g>
      </svg>
    </figure>
  );
}

export function StageFunnel({
  stage,
  review,
  voivodeshipSolved,
  powiatSolved,
  gminaSolved,
  voivodeshipName,
  powiatName,
  gminaName,
}: {
  stage: Stage;
  review: boolean;
  voivodeshipSolved: boolean;
  powiatSolved: boolean;
  gminaSolved: boolean;
  voivodeshipName: string;
  powiatName: string;
  gminaName: string;
}) {
  const steps = [
    { step: 1 as const, title: "Województwo", name: voivodeshipName, solved: voivodeshipSolved },
    { step: 2 as const, title: "Powiat", name: powiatName, solved: powiatSolved },
    { step: 3 as const, title: "Gmina", name: gminaName, solved: gminaSolved },
  ];

  return (
    <ol className="grid grid-cols-3 gap-1.5">
      {steps.map((item) => {
        const status = stepStatus(item.step, stage, review, item.solved);
        return (
          <li key={item.step} className="min-w-0">
            {status === "active" && (
              <div className="step-live relative rounded-md border border-[#006837]/30 bg-white px-2 py-2 text-center dark:bg-slate-900">
                <span className="step-ring" />
                <span className="block text-[10px] font-bold uppercase tracking-wide text-[#006837]">{item.step}</span>
                <span className="block truncate text-xs font-semibold">{item.title}</span>
              </div>
            )}
            {status === "done" && <LocalitySign mini name={item.name} />}
            {status === "missed" && (
              <div className="rounded-md border border-dashed border-stone-300 px-2 py-2 text-center dark:border-slate-600">
                <span className="block truncate text-xs font-semibold text-stone-500 dark:text-slate-400">{item.name}</span>
              </div>
            )}
            {status === "wait" && (
              <div className="rounded-md bg-stone-100 px-2 py-2 text-center text-stone-400 dark:bg-slate-800 dark:text-slate-500">
                <span className="block text-[10px] font-bold uppercase tracking-wide">{item.step}</span>
                <span className="block truncate text-xs font-semibold">{item.title}</span>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function CharacterGlyph({ icon }: { icon: string }) {
  const tone = toneFor(icon);
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {tone === "sea" && <path d="M3 14c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2M3 18c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2" />}
      {tone === "forest" && icon === "🌿" && (
        <>
          <path d="M12 21V10" />
          <path d="M12 13c-3 0-4-2-4-2 2 0 3 1 4 2 1-1 2-2 4-2 0 0-1 2-4 2zM12 9c-2.5 0-3.5-2-3.5-2 1.6 0 2.4 1 3.5 2 1.1-1 1.9-2 3.5-2 0 0-1 2-3.5 2z" />
        </>
      )}
      {tone === "forest" && icon !== "🌿" && <path d="M12 21v-6M12 15 7 20M12 15l5 5M12 15 8 8h8zM12 8 9.5 3h5z" />}
      {tone === "amber" && <path d="M7 21V10h4v11M7 21h10M14 21V6h3v15M9 10V7M16 6V3" />}
      {tone === "peak" && <path d="M3 19 9 7l4 7 2-3 6 8H3z" />}
      {tone === "heritage" && <path d="M4 20h16M6 20V10h12v10M4 10l8-6 8 6M10 20v-4h4v4M12 7v2" />}
    </svg>
  );
}

export function toneFor(icon: string): "sea" | "forest" | "amber" | "peak" | "heritage" {
  if ("🏖️🌊⚓⛵🛶💧".includes(icon)) return "sea";
  if ("🌲🌿🦬🦌".includes(icon)) return "forest";
  if ("🏭🧱🪵🧂".includes(icon)) return "amber";
  if ("⛰️⛷️".includes(icon)) return "peak";
  return "heritage";
}

export const TONE_CLASS = {
  sea: "bg-gradient-to-br from-sky-100 to-cyan-50 text-sky-950 dark:from-sky-950 dark:to-slate-900 dark:text-sky-100",
  forest: "bg-gradient-to-br from-emerald-100 to-lime-50 text-emerald-950 dark:from-emerald-950 dark:to-slate-900 dark:text-emerald-100",
  amber: "bg-gradient-to-br from-amber-100 to-orange-50 text-amber-950 dark:from-amber-950 dark:to-slate-900 dark:text-amber-100",
  peak: "bg-gradient-to-br from-slate-200 to-sky-50 text-slate-900 dark:from-slate-800 dark:to-slate-900 dark:text-slate-100",
  heritage: "bg-gradient-to-br from-rose-100 to-stone-50 text-rose-950 dark:from-rose-950 dark:to-slate-900 dark:text-rose-100",
} as const;

function stepStatus(step: 1 | 2 | 3, stage: Stage, review: boolean, solved: boolean): "active" | "done" | "missed" | "wait" {
  const closed = stage === "done" || (typeof stage === "number" && (stage > step || (stage === step && review)));
  if (!closed) return stage === step ? "active" : "wait";
  return solved ? "done" : "missed";
}

function projectPoland(lat: number, lng: number): { x: number; y: number } {
  const x = ((lng - WEST) / (EAST - WEST)) * 640;
  const y = ((NORTH - lat) / (NORTH - SOUTH)) * 700;
  return { x, y };
}

function pathBounds(d: string): { minX: number; minY: number; width: number; height: number } {
  const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [0, 0];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let index = 0; index + 1 < nums.length; index += 2) {
    minX = Math.min(minX, nums[index]);
    maxX = Math.max(maxX, nums[index]);
    minY = Math.min(minY, nums[index + 1]);
    maxY = Math.max(maxY, nums[index + 1]);
  }
  return { minX, minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}
