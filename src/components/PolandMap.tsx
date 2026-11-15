import { VOIVODESHIP_PATHS, MAP_VIEWBOX } from "../data/mapPaths";
import { VOIVODESHIPS, VOIVODESHIP_BY_ID } from "../data/wojewodztwa";
import { heatColor } from "../lib/geo";
import type { VoivodeshipGuess } from "../lib/game";

interface PolandMapProps {
  guesses: VoivodeshipGuess[];
  targetId: string;
  revealTarget: boolean;
  disabled: boolean;
  onSelect: (id: string) => void;
}

export function PolandMap({ guesses, targetId, revealTarget, disabled, onSelect }: PolandMapProps) {
  const guessed = new Map(guesses.map((guess) => [guess.id, guess]));
  const target = VOIVODESHIP_BY_ID[targetId];

  return (
    <div className="space-y-3">
      <svg
        viewBox={MAP_VIEWBOX}
        className="h-auto w-full touch-manipulation"
        role="img"
        aria-label="Mapa województw Polski"
      >
        {VOIVODESHIPS.map((voivodeship) => {
          const guess = guessed.get(voivodeship.id);
          const isTarget = revealTarget && voivodeship.id === targetId;
          const neighbor = target.neighbors.includes(voivodeship.id);
          const fill = isTarget ? "#15803d" : guess ? heatColor(guess.distance, neighbor) : undefined;
          return (
            <path
              key={voivodeship.id}
              d={VOIVODESHIP_PATHS[voivodeship.id]}
              fill={fill}
              className={
                fill
                  ? "stroke-white dark:stroke-slate-950"
                  : "fill-stone-200 stroke-white dark:fill-slate-700 dark:stroke-slate-950"
              }
              strokeWidth={1.6}
              style={{ cursor: disabled || guess ? "default" : "pointer" }}
              onClick={() => {
                if (!disabled && !guess) onSelect(voivodeship.id);
              }}
            >
              <title>{voivodeship.name}</title>
            </path>
          );
        })}
      </svg>
      <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-stone-500 dark:text-slate-400">
        <span>Daleko</span>
        <span
          className="h-2 flex-1 rounded-full"
          style={{ background: "linear-gradient(90deg,#f3e6c4,#e6b325,#f08a24,#b42318)" }}
        />
        <span>Sąsiad</span>
      </div>
    </div>
  );
}
