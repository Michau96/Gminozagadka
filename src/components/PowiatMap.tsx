import { powiatLabel, POWIAT_BY_ID } from "../data/powiaty";
import { POWIAT_MAPS } from "../data/powiatPaths";
import { heatColor, POWIAT_SPAN_KM } from "../lib/geo";
import type { PowiatGuess } from "../lib/game";

interface PowiatMapProps {
  voivodeshipId: string;
  targetId: string;
  guesses: PowiatGuess[];
  revealTarget: boolean;
  disabled: boolean;
  onSelect: (id: string) => void;
}

export function PowiatMap({ voivodeshipId, targetId, guesses, revealTarget, disabled, onSelect }: PowiatMapProps) {
  const map = POWIAT_MAPS[voivodeshipId];
  if (!map) return null;
  const guessed = new Map(guesses.map((guess) => [guess.id, guess]));
  const neighbors = new Set(map.neighbors[targetId] ?? []);

  return (
    <div className="space-y-3">
      <svg viewBox={map.viewBox} className="h-auto w-full touch-manipulation" role="img" aria-label="Mapa powiatów">
        {Object.entries(map.paths).map(([id, d]) => {
          const guess = guessed.get(id);
          const isTarget = revealTarget && id === targetId;
          const neighbor = neighbors.has(id);
          const fill = isTarget ? "#15803d" : guess ? heatColor(guess.distance, neighbor, POWIAT_SPAN_KM) : undefined;
          const powiat = POWIAT_BY_ID[id];
          return (
            <path
              key={id}
              d={d}
              fill={fill}
              className={
                fill
                  ? "stroke-white dark:stroke-slate-950"
                  : "fill-stone-200 stroke-white dark:fill-slate-700 dark:stroke-slate-950"
              }
              strokeWidth={1.4}
              style={{ cursor: disabled || guess ? "default" : "pointer" }}
              onClick={() => {
                if (!disabled && !guess) onSelect(id);
              }}
            >
              <title>{powiat ? powiatLabel(powiat) : id}</title>
            </path>
          );
        })}
      </svg>
      <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-stone-500 dark:text-slate-400">
        <span>Zimno</span>
        <span
          className="h-2 flex-1 rounded-full"
          style={{ background: "linear-gradient(90deg,#f3e6c4,#e6b325,#f08a24,#b42318)" }}
        />
        <span>Sąsiad</span>
      </div>
    </div>
  );
}
