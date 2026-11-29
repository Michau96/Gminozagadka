import { useRef, useState } from "react";
import { POWIAT_BY_ID, powiatLabel, powiatyIn } from "../data/powiaty";
import { POWIAT_MAPS } from "../data/powiatPaths";
import { closenessPercent, DISTANCE_SCALE, heatColor, heatInk, POWIAT_SPAN_KM, TARGET_FILL } from "../lib/geo";
import { mapLabel, shapeAnchor } from "../lib/svgShape";
import type { PowiatGuess } from "../lib/game";
import { NameToggle, RegionChips, ShotButton, useLabelSize } from "./mapUi";

interface PowiatMapProps {
  voivodeshipId: string;
  targetId: string;
  guesses: PowiatGuess[];
  revealTarget: boolean;
  disabled: boolean;
  pendingId: string | null;
  onPending: (id: string | null) => void;
  onSelect: (id: string) => void;
}

export function PowiatMap({ voivodeshipId, targetId, guesses, revealTarget, disabled, pendingId, onPending, onSelect }: PowiatMapProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [names, setNames] = useState(true);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const labelSize = useLabelSize(svgRef, names);
  const map = POWIAT_MAPS[voivodeshipId];
  if (!map) return null;
  const guessed = new Map(guesses.map((guess) => [guess.id, guess]));
  const neighbors = new Set(map.neighbors[targetId] ?? []);
  const pending = pendingId ? POWIAT_BY_ID[pendingId] : undefined;
  const chips = powiatyIn(voivodeshipId).map((powiat) => {
    const guess = guessed.get(powiat.id);
    return {
      id: powiat.id,
      label: powiat.name,
      distance: guess?.distance,
      correct: guess?.correct,
      color: guess ? heatColor(guess.distance, neighbors.has(powiat.id), POWIAT_SPAN_KM) : undefined,
    };
  });

  return (
    <div className="space-y-3">
      <div className="relative">
        <div className="mb-1 flex justify-end">
          <NameToggle shown={names} onToggle={() => setNames((current) => !current)} />
        </div>
        <svg ref={svgRef} viewBox={map.viewBox} className="h-auto w-full touch-manipulation" role="group" aria-label="Mapa powiatów">
          {Object.entries(map.paths).map(([id, d]) => {
            const guess = guessed.get(id);
            const armed = pendingId === id;
            const hovered = hoverId === id;
            const isTarget = revealTarget && id === targetId;
            const fill = isTarget ? TARGET_FILL : guess ? heatColor(guess.distance, neighbors.has(id), POWIAT_SPAN_KM) : armed ? "#2563eb" : hovered ? "#93c5fd" : undefined;
            return (
              <path
                key={id}
                data-region={id}
                d={d}
                fill={fill}
                className={isTarget ? "stroke-[#052e16]" : fill ? "stroke-white dark:stroke-slate-950" : "fill-stone-200 stroke-white dark:fill-slate-700 dark:stroke-slate-950"}
                strokeWidth={isTarget ? 3.2 : armed || hovered ? 2.6 : 1.4}
                style={{ cursor: disabled || guess ? "default" : "pointer" }}
                onMouseEnter={() => setHoverId(id)}
                onMouseLeave={() => setHoverId((current) => (current === id ? null : current))}
                onClick={() => {
                  if (!disabled && !guess) onPending(id);
                }}
              >
                <title>{POWIAT_BY_ID[id] ? powiatLabel(POWIAT_BY_ID[id]) : id}</title>
              </path>
            );
          })}
          {Object.entries(map.paths).map(([id, d]) => {
            const powiat = POWIAT_BY_ID[id];
            if (!powiat) return null;
            const guess = guessed.get(id);
            const armed = pendingId === id;
            const hovered = hoverId === id;
            const emphasize = Boolean(guess || armed || hovered);
            const marked = revealTarget && id === targetId;
            const ink = marked ? "light" : guess ? heatInk(closenessPercent(guess.distance, neighbors.has(id), POWIAT_SPAN_KM)) : null;
            if (!names && !emphasize) return null;
            const anchor = shapeAnchor(id, d);
            return (
              <text
                key={`${id}-label`}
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
                {mapLabel(powiat.name, anchor, labelSize, emphasize)}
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
      {pending && !guessed.has(pending.id) && !disabled && <ShotButton label={powiatLabel(pending)} onClick={() => onSelect(pending.id)} />}
      <RegionChips items={chips} armedId={pendingId} hoverId={hoverId} disabled={disabled} onArm={onPending} onHover={setHoverId} />
    </div>
  );
}
