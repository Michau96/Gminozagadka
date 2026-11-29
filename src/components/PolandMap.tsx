import { useRef, useState } from "react";
import { MAP_VIEWBOX, VOIVODESHIP_PATHS } from "../data/mapPaths";
import { VOIVODESHIPS, VOIVODESHIP_BY_ID } from "../data/wojewodztwa";
import { closenessPercent, DISTANCE_SCALE, heatColor, heatInk, TARGET_FILL, VOIVODESHIP_SPAN_KM } from "../lib/geo";
import { mapLabel, shapeAnchor } from "../lib/svgShape";
import type { VoivodeshipGuess } from "../lib/game";
import { NameToggle, RegionChips, ShotButton, useLabelSize } from "./mapUi";

interface PolandMapProps {
  guesses: VoivodeshipGuess[];
  targetId: string;
  revealTarget: boolean;
  disabled: boolean;
  pendingId: string | null;
  onPending: (id: string | null) => void;
  onSelect: (id: string) => void;
}

export function PolandMap({ guesses, targetId, revealTarget, disabled, pendingId, onPending, onSelect }: PolandMapProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [names, setNames] = useState(true);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const labelSize = useLabelSize(svgRef, names);
  const guessed = new Map(guesses.map((guess) => [guess.id, guess]));
  const target = VOIVODESHIP_BY_ID[targetId];
  const pending = pendingId ? VOIVODESHIP_BY_ID[pendingId] : undefined;
  const chips = [...VOIVODESHIPS]
    .sort((left, right) => left.name.localeCompare(right.name, "pl"))
    .map((voivodeship) => {
      const guess = guessed.get(voivodeship.id);
      const neighbor = target.neighbors.includes(voivodeship.id);
      return {
        id: voivodeship.id,
        label: voivodeship.name,
        distance: guess?.distance,
        correct: guess?.correct,
        color: guess ? heatColor(guess.distance, neighbor) : undefined,
      };
    });

  return (
    <div className="space-y-3">
      <div className="relative">
        <div className="mb-1 flex justify-end">
          <NameToggle shown={names} onToggle={() => setNames((current) => !current)} />
        </div>
        <svg ref={svgRef} viewBox={MAP_VIEWBOX} className="h-auto w-full touch-manipulation" role="group" aria-label="Mapa województw Polski">
          {VOIVODESHIPS.map((voivodeship) => {
            const guess = guessed.get(voivodeship.id);
            const armed = pendingId === voivodeship.id;
            const hovered = hoverId === voivodeship.id;
            const isTarget = revealTarget && voivodeship.id === targetId;
            const neighbor = target.neighbors.includes(voivodeship.id);
            const fill = isTarget ? TARGET_FILL : guess ? heatColor(guess.distance, neighbor) : armed ? "#2563eb" : hovered ? "#93c5fd" : undefined;
            return (
              <path
                key={voivodeship.id}
                data-region={voivodeship.id}
                d={VOIVODESHIP_PATHS[voivodeship.id]}
                fill={fill}
                className={isTarget ? "stroke-[#052e16]" : fill ? "stroke-white dark:stroke-slate-950" : "fill-stone-200 stroke-white dark:fill-slate-700 dark:stroke-slate-950"}
                strokeWidth={isTarget ? 3.4 : armed || hovered ? 2.8 : 1.6}
                style={{ cursor: disabled || guess ? "default" : "pointer" }}
                onMouseEnter={() => setHoverId(voivodeship.id)}
                onMouseLeave={() => setHoverId((current) => (current === voivodeship.id ? null : current))}
                onClick={() => {
                  if (!disabled && !guess) onPending(voivodeship.id);
                }}
              >
                <title>{voivodeship.name}</title>
              </path>
            );
          })}
          {VOIVODESHIPS.map((voivodeship) => {
            const guess = guessed.get(voivodeship.id);
            const armed = pendingId === voivodeship.id;
            const hovered = hoverId === voivodeship.id;
            const emphasize = Boolean(guess || armed || hovered);
            const marked = revealTarget && voivodeship.id === targetId;
            const ink = marked ? "light" : guess ? heatInk(closenessPercent(guess.distance, target.neighbors.includes(voivodeship.id), VOIVODESHIP_SPAN_KM)) : null;
            if (!names && !emphasize) return null;
            const anchor = shapeAnchor(voivodeship.id, VOIVODESHIP_PATHS[voivodeship.id]);
            return (
              <text
                key={`${voivodeship.id}-label`}
                x={anchor.x}
                y={anchor.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={labelSize}
                fontWeight={guess ? 700 : 600}
                fontFamily="Google Sans Flex, ui-sans-serif, system-ui, sans-serif"
                paintOrder="stroke"
                strokeWidth={Math.max(2.2, labelSize * 0.22)}
                strokeLinejoin="round"
                className={`pointer-events-none ${ink === "light" ? "fill-white stroke-slate-950" : ink === "dark" ? "fill-slate-950 stroke-white" : "fill-stone-950 stroke-white dark:fill-white dark:stroke-slate-950"}`}
              >
                {mapLabel(voivodeship.name, anchor, labelSize, emphasize)}
              </text>
            );
          })}
        </svg>
      </div>
      <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-stone-600 dark:text-slate-300">
        <span>Daleko</span>
        <span className="h-2 flex-1 rounded-full" style={{ background: DISTANCE_SCALE }} />
        <span>Blisko / sąsiad</span>
      </div>
      {pending && !guessed.has(pending.id) && !disabled && <ShotButton label={pending.name} onClick={() => onSelect(pending.id)} />}
      <RegionChips
        items={chips}
        armedId={pendingId}
        hoverId={hoverId}
        disabled={disabled}
        onArm={onPending}
        onHover={setHoverId}
      />
    </div>
  );
}
