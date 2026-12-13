import { useRef, useState } from "react";
import { POWIAT_BY_ID, powiatLabel, powiatyIn } from "../data/powiaty";
import { POWIAT_MAPS } from "../data/powiatPaths";
import { closenessPercent, DISTANCE_SCALE, heatColor, heatInk, heatMark, POWIAT_SPAN_KM, TARGET_FILL } from "../lib/geo";
import { layoutMapLabels } from "../lib/svgShape";
import type { PowiatGuess } from "../lib/game";
import { MapFrame, RegionChips, ShotButton, useLabelSize } from "./mapUi";
import { ShotTriangulation, anchorPoint, marksFromGuesses, shotTitle } from "./shotLayer";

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
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const labelSize = useLabelSize(svgRef, names);
  const map = POWIAT_MAPS[voivodeshipId];
  if (!map) return null;
  const guessed = new Map(guesses.map((guess) => [guess.id, guess]));
  const neighbors = new Set(map.neighbors[targetId] ?? []);
  const pending = pendingId ? POWIAT_BY_ID[pendingId] : undefined;
  const chips = [...powiatyIn(voivodeshipId)]
    .sort((left, right) => left.name.localeCompare(right.name, "pl", { sensitivity: "base" }))
    .map((powiat) => {
      const guess = guessed.get(powiat.id);
      const closeness = guess ? closenessPercent(guess.distance, neighbors.has(powiat.id), POWIAT_SPAN_KM) : 0;
      return {
        id: powiat.id,
        label: powiat.name,
        distance: guess?.distance,
        correct: guess?.correct,
        color: guess ? heatColor(guess.distance, neighbors.has(powiat.id), POWIAT_SPAN_KM) : undefined,
        mark: guess && !guess.correct ? heatMark(closeness) : undefined,
      };
    });
  const labels = layoutMapLabels(
    Object.entries(map.paths)
      .filter(([id]) => POWIAT_BY_ID[id] && (names || guessed.has(id) || pendingId === id || hoverId === id))
      .map(([id, path]) => ({
        id,
        name: POWIAT_BY_ID[id].name,
        path,
        emphasize: Boolean(guessed.has(id) || pendingId === id || hoverId === id),
      })),
    labelSize.fontSize,
  );
  const marks = marksFromGuesses(guesses, (id) => map.paths[id], (id) => POWIAT_BY_ID[id]?.name ?? id, "pow");
  const targetPoint = anchorPoint(`pow:${targetId}`, map.paths[targetId]);
  const tipId = marks.some((mark) => mark.id === hoverId) ? hoverId : pinnedId;
  const frame = frameOf(map.viewBox);

  return (
    <div className="space-y-3">
      <MapFrame names={names} onToggle={() => setNames((current) => !current)}>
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
                fillRule="evenodd"
                strokeWidth={isTarget ? 2.2 : armed || hovered ? 1.7 : 0.9}
                style={{ cursor: disabled && !guess ? "default" : "pointer" }}
                onMouseEnter={() => setHoverId(id)}
                onMouseLeave={() => setHoverId((current) => (current === id ? null : current))}
                onClick={() => {
                  if (guess && !guess.correct) {
                    setPinnedId((current) => (current === id ? null : id));
                    return;
                  }
                  if (!disabled && !guess) onPending(id);
                }}
              >
                <title>{shotTitle(marks, id, POWIAT_BY_ID[id] ? powiatLabel(POWIAT_BY_ID[id]) : id)}</title>
              </path>
            );
          })}
          {labels.map((label) => {
            const guess = guessed.get(label.id);
            const armed = pendingId === label.id;
            const marked = revealTarget && label.id === targetId;
            const ink = marked || armed ? "light" : guess ? heatInk(closenessPercent(guess.distance, neighbors.has(label.id), POWIAT_SPAN_KM)) : null;
            return (
              <text
                key={`${label.id}-label`}
                x={label.x}
                y={label.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={labelSize.fontSize}
                fontWeight={guess || armed ? 700 : 600}
                fontFamily="Space Grotesk, Google Sans Flex, ui-sans-serif, sans-serif"
                paintOrder="stroke"
                strokeWidth={labelSize.strokeWidth}
                strokeLinejoin="round"
                className={`pointer-events-none ${ink === "light" ? "fill-white stroke-slate-950" : ink === "dark" ? "fill-slate-950 stroke-white" : "fill-stone-950 stroke-white dark:fill-white dark:stroke-slate-950"}`}
              >
                {label.text}
              </text>
            );
            })}
            <ShotTriangulation marks={marks} target={targetPoint} activeId={tipId} unit={labelSize.unit} frame={frame} />
          </svg>
      </MapFrame>
      <div className="flex items-center gap-2 text-[11px] font-medium text-stone-600 dark:text-slate-300">
        <span>Daleko</span>
        <span className="h-2 flex-1 rounded-full" style={{ background: DISTANCE_SCALE }} />
        <span>Blisko / sąsiad</span>
      </div>
      {pending && !guessed.has(pending.id) && !disabled && <ShotButton label={powiatLabel(pending)} onClick={() => onSelect(pending.id)} />}
      <RegionChips items={chips} armedId={pendingId} hoverId={hoverId} disabled={disabled} onArm={onPending} onHover={setHoverId} />
    </div>
  );
}

function frameOf(viewBox: string): { width: number; height: number } {
  const parts = viewBox.split(/[\s,]+/).map(Number);
  return { width: parts[2] || 640, height: parts[3] || 640 };
}
