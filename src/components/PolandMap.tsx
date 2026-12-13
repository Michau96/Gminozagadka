import { useRef, useState } from "react";
import { MAP_VIEWBOX, VOIVODESHIP_PATHS } from "../data/mapPaths";
import { VOIVODESHIPS, VOIVODESHIP_BY_ID } from "../data/wojewodztwa";
import { closenessPercent, DISTANCE_SCALE, heatColor, heatInk, heatMark, TARGET_FILL, VOIVODESHIP_SPAN_KM } from "../lib/geo";
import { layoutMapLabels } from "../lib/svgShape";
import type { VoivodeshipGuess } from "../lib/game";
import { MapFrame, RegionChips, ShotButton, mapSvgClassName, useLabelSize } from "./mapUi";
import { ShotTriangulation, anchorPoint, marksFromGuesses, shotTitle } from "./shotLayer";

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
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const labelSize = useLabelSize(svgRef, names);
  const guessed = new Map(guesses.map((guess) => [guess.id, guess]));
  const target = VOIVODESHIP_BY_ID[targetId];
  const pending = pendingId ? VOIVODESHIP_BY_ID[pendingId] : undefined;
  const chips = [...VOIVODESHIPS]
    .sort((left, right) => left.name.localeCompare(right.name, "pl", { sensitivity: "base" }))
    .map((voivodeship) => {
      const guess = guessed.get(voivodeship.id);
      const neighbor = target.neighbors.includes(voivodeship.id);
      const closeness = guess ? closenessPercent(guess.distance, neighbor, VOIVODESHIP_SPAN_KM) : 0;
      return {
        id: voivodeship.id,
        label: voivodeship.name,
        distance: guess?.distance,
        correct: guess?.correct,
        color: guess ? heatColor(guess.distance, neighbor) : undefined,
        mark: guess && !guess.correct ? heatMark(closeness) : undefined,
      };
    });
  const labels = layoutMapLabels(
    VOIVODESHIPS.filter((voivodeship) => names || guessed.has(voivodeship.id) || pendingId === voivodeship.id || hoverId === voivodeship.id).map((voivodeship) => ({
      id: voivodeship.id,
      name: voivodeship.name,
      path: VOIVODESHIP_PATHS[voivodeship.id],
      emphasize: Boolean(guessed.has(voivodeship.id) || pendingId === voivodeship.id || hoverId === voivodeship.id),
    })),
    labelSize.fontSize,
  );
  const marks = marksFromGuesses(guesses, (id) => VOIVODESHIP_PATHS[id], (id) => VOIVODESHIP_BY_ID[id]?.name ?? id, "voi");
  const targetPoint = anchorPoint(`voi:${targetId}`, VOIVODESHIP_PATHS[targetId]);
  const tipId = marks.some((mark) => mark.id === hoverId) ? hoverId : pinnedId;

  return (
    <div className="space-y-3">
      <MapFrame names={names} onToggle={() => setNames((current) => !current)}>
        <svg ref={svgRef} viewBox={MAP_VIEWBOX} className={mapSvgClassName} role="group" aria-label="Mapa województw Polski">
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
                fillRule="evenodd"
                strokeWidth={isTarget ? 2.4 : armed || hovered ? 1.8 : 1}
                style={{ cursor: disabled && !guess ? "default" : "pointer" }}
                onMouseEnter={() => setHoverId(voivodeship.id)}
                onMouseLeave={() => setHoverId((current) => (current === voivodeship.id ? null : current))}
                onClick={() => {
                  if (guess && !guess.correct) {
                    setPinnedId((current) => (current === voivodeship.id ? null : voivodeship.id));
                    return;
                  }
                  if (!disabled && !guess) onPending(voivodeship.id);
                }}
              >
                <title>{shotTitle(marks, voivodeship.id, voivodeship.name)}</title>
              </path>
            );
          })}
          {labels.map((label) => {
            const guess = guessed.get(label.id);
            const armed = pendingId === label.id;
            const marked = revealTarget && label.id === targetId;
            const ink = marked || armed ? "light" : guess ? heatInk(closenessPercent(guess.distance, target.neighbors.includes(label.id), VOIVODESHIP_SPAN_KM)) : null;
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
            <ShotTriangulation marks={marks} target={targetPoint} activeId={tipId} unit={labelSize.unit} frame={{ width: 640, height: 720 }} />
          </svg>
      </MapFrame>
      <div className="flex items-center gap-2 text-[11px] font-medium text-stone-600 dark:text-slate-300">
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
