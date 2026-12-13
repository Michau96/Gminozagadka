import { useMemo, useState } from "react";
import { Award, Crosshair, Globe2, Map, Medal, Route } from "lucide-react";
import { MAP_VIEWBOX, VOIVODESHIP_PATHS } from "../data/mapPaths";
import { polishDate } from "../lib/daily";
import {
  loadComputedPassport,
  PASSPORT_BADGES,
  PASSPORT_GMINA_TOTAL,
  PASSPORT_VOIVODESHIP_TOTAL,
  regionCaption,
  type BadgeId,
  type RegionPassport,
} from "../lib/passport";
import { layoutMapLabels } from "../lib/svgShape";

const BADGE_ICON: Record<BadgeId, typeof Globe2> = {
  obiezyświat: Globe2,
  snajper: Crosshair,
  nisze: Map,
  kartograf: Medal,
  wyprawa: Route,
};

export function ExplorerPassport() {
  const passport = useMemo(() => loadComputedPassport(), []);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeId = hoverId ?? selectedId;
  const active = passport.regions.find((region) => region.id === activeId) ?? null;
  const labels = layoutMapLabels(
    passport.regions.map((region) => ({
      id: region.id,
      name: region.name,
      path: VOIVODESHIP_PATHS[region.id],
      emphasize: region.id === activeId,
    })),
    9,
  );

  return (
    <section className="mt-5 border-t border-stone-200 pt-4 dark:border-slate-700">
      <h3 className="font-display text-base font-bold tracking-tight">Paszport Odkrywcy (Odkryte regiony)</h3>
      <p className="mt-1 text-xs leading-relaxed text-stone-500 dark:text-slate-400">
        Kolor województwa rośnie wraz z liczbą odgadniętych tam gmin. Nazwy na mapie są skrócone; szczegóły są w dymku po wskazaniu regionu.
      </p>
      <div className="sheet-ticks mt-3 overflow-hidden rounded-lg border border-stone-300 bg-stone-50 dark:border-slate-600 dark:bg-slate-950/50">
        <svg viewBox={MAP_VIEWBOX} className="passport-map h-auto w-full" role="group" aria-label="Mapa odkrytych regionów Polski">
          {passport.regions.map((region) => {
            const on = region.id === activeId;
            return (
              <path
                key={region.id}
                d={VOIVODESHIP_PATHS[region.id]}
                data-tone={region.tone}
                data-active={on ? "1" : undefined}
                fillRule="evenodd"
                role="button"
                tabIndex={0}
                aria-pressed={selectedId === region.id}
                aria-label={regionCaption(region)}
                className="cursor-pointer stroke-white dark:stroke-slate-950"
                strokeWidth={on ? 2.4 : 1.1}
                onMouseEnter={() => setHoverId(region.id)}
                onMouseLeave={() => setHoverId((current) => (current === region.id ? null : current))}
                onFocus={() => setHoverId(region.id)}
                onBlur={() => setHoverId((current) => (current === region.id ? null : current))}
                onClick={() => setSelectedId((current) => (current === region.id ? null : region.id))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedId((current) => (current === region.id ? null : region.id));
                  }
                }}
              >
                <title>{tooltipText(region)}</title>
              </path>
            );
          })}
          {labels.map((label) => (
            <text
              key={label.id}
              x={label.x}
              y={label.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={9}
              fontWeight={label.id === activeId ? 700 : 600}
              fontFamily="Space Grotesk, Google Sans Flex, ui-sans-serif, sans-serif"
              paintOrder="stroke"
              strokeWidth={2.4}
              strokeLinejoin="round"
              className="pointer-events-none fill-stone-800 stroke-white dark:fill-slate-100 dark:stroke-slate-950"
            >
              {label.text}
            </text>
          ))}
        </svg>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-stone-500 dark:text-slate-400">
        <LegendSwatch tone={0} label="0" />
        <LegendSwatch tone={1} label="1-2" />
        <LegendSwatch tone={2} label="3-5" />
        <LegendSwatch tone={3} label="6+" />
      </ul>
      <p className="mt-2 rounded-md border border-stone-200 bg-white px-2.5 py-2 text-xs leading-relaxed dark:border-slate-600 dark:bg-slate-900">
        {active ? tooltipText(active) : "Wskaż województwo, żeby zobaczyć odgadnięte gminy."}
      </p>
      <div className="mt-3 space-y-2">
        <ProgressLine
          label={`Odkryto ${passport.uniqueGminas} z ${PASSPORT_GMINA_TOTAL} unikalnych gmin w bazie (${passport.percent}% Polski)`}
          value={passport.uniqueGminas}
          max={PASSPORT_GMINA_TOTAL}
        />
        <ProgressLine
          label={`Zaliczono ${passport.voivodeshipsCleared} z ${PASSPORT_VOIVODESHIP_TOTAL} województw`}
          value={passport.voivodeshipsCleared}
          max={PASSPORT_VOIVODESHIP_TOTAL}
        />
      </div>
      <h4 className="font-display mt-4 text-sm font-bold tracking-tight">Odznaki za aktywność</h4>
      <ul className="mt-2 grid grid-cols-2 gap-2">
        {PASSPORT_BADGES.map((badge) => {
          const unlocked = passport.badges[badge.id];
          const Icon = BADGE_ICON[badge.id];
          return (
            <li
              key={badge.id}
              className={
                unlocked
                  ? "rounded-lg border border-amber-400/80 bg-[linear-gradient(180deg,#ecfdf5_0%,#fffbeb_100%)] px-2.5 py-2 dark:border-amber-500/70 dark:bg-[linear-gradient(180deg,#14532d_0%,#1b1f24_100%)]"
                  : "rounded-lg border border-stone-300 bg-stone-100/80 px-2.5 py-2 opacity-70 dark:border-slate-600 dark:bg-slate-800/80"
              }
            >
              <div className="flex items-start gap-1.5">
                {unlocked ? <Award className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" /> : <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-slate-500" aria-hidden="true" />}
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold leading-tight">{badge.title}</p>
                  {unlocked ? (
                    <p className="mt-1 text-[10px] text-emerald-800 dark:text-emerald-200">Zdobyto {polishDate(unlocked)}</p>
                  ) : (
                    <p className="mt-1 text-[10px] leading-snug text-stone-500 dark:text-slate-400">{badge.locked}</p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function tooltipText(region: RegionPassport): string {
  const list = region.gminas.length ? region.gminas.join(", ") : "brak odkrytych gmin";
  return `${regionCaption(region)}. ${list}`;
}

function LegendSwatch({ tone, label }: { tone: 0 | 1 | 2 | 3; label: string }) {
  return (
    <li className="inline-flex items-center gap-1">
      <span data-tone={tone} className="passport-swatch h-2.5 w-2.5 rounded-[3px] border border-stone-300 dark:border-slate-600" />
      {label}
    </li>
  );
}

function ProgressLine({ label, value, max }: { label: string; value: number; max: number }) {
  const width = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div>
      <p className="text-xs leading-relaxed text-stone-600 dark:text-slate-300">{label}</p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-slate-700">
        <div className="h-full rounded-full bg-[#166534]" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}
