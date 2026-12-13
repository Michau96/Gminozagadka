import { useEffect, useMemo, useRef, useState } from "react";
import { POWIAT_BY_ID, foldPlace, gminasFor, officialPowiatId, type GminaType, type GusGmina } from "../data/gus";
import { drawPowiatGminas, loadGminaPack, type DrawnGmina } from "../data/gminaMap";
import { closenessPercent, DISTANCE_SCALE, GMINA_SPAN_KM, heatColor, heatInk, TARGET_FILL } from "../lib/geo";
import type { GminaGuess } from "../lib/game";
import { layoutMapLabels } from "../lib/svgShape";
import { ComboBox } from "./ComboBox";
import { MapFrame, RegionChips, ShotButton, mapSvgClassName, useLabelSize } from "./mapUi";
import { ShotTriangulation, anchorPoint, marksFromGuesses, shotTitle } from "./shotLayer";

const TYPE_LABEL: Record<GminaType, string> = {
  miejska: "miejska",
  wiejska: "wiejska",
  "miejsko-wiejska": "miejsko-wiejska",
};

interface GminaMapProps {
  powiatId: string;
  voivodeshipId: string;
  targetId: string;
  guesses: GminaGuess[];
  revealTarget: boolean;
  disabled: boolean;
  pendingId: string | null;
  onPending: (id: string | null) => void;
  onSelect: (id: string) => void;
}

export function GminaMap({ powiatId, voivodeshipId, targetId, guesses, revealTarget, disabled, pendingId, onPending, onSelect }: GminaMapProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [names, setNames] = useState(false);
  const [types, setTypes] = useState(true);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<DrawnGmina[] | null>(null);
  const [failed, setFailed] = useState(false);
  const labelSize = useLabelSize(svgRef, names);
  const powiat = POWIAT_BY_ID[officialPowiatId(powiatId, voivodeshipId)];
  const catalog = useMemo(() => gminasFor({ powiatId, voivodeshipId }), [powiatId, voivodeshipId]);

  useEffect(() => {
    const teryt = powiat?.voivodeshipTeryt;
    if (!teryt || !powiat?.teryt) return;
    let active = true;
    setFailed(false);
    setDrawn(null);
    loadGminaPack(teryt)
      .then((pack) => {
        if (active) setDrawn(drawPowiatGminas(pack, powiat.teryt));
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [powiat?.teryt, powiat?.voivodeshipTeryt]);

  const rows = useMemo(() => catalog.map((gmina) => ({ gmina, shape: matchShape(gmina, drawn ?? []) })), [catalog, drawn]);
  const guessed = new Map(guesses.map((guess) => [guess.id, guess]));
  const targetShape = rows.find((row) => row.gmina.bdlId === targetId)?.shape;
  const neighborIds = new Set(targetShape?.neighbors ?? []);
  const pending = rows.find((row) => row.gmina.bdlId === pendingId)?.gmina;
  const emphasized = new Set([...(pendingId ? [pendingId] : []), ...guessed.keys(), ...(revealTarget ? [targetId] : [])]);
  const labels = names
    ? layoutMapLabels(
        rows.flatMap((row) =>
          row.shape ? [{ id: row.gmina.bdlId, name: row.gmina.name, path: row.shape.path, emphasize: emphasized.has(row.gmina.bdlId) }] : [],
        ),
        labelSize.fontSize,
      )
    : [];
  const marks = marksFromGuesses(
    guesses,
    (id) => rows.find((row) => row.gmina.bdlId === id)?.shape?.path,
    (id) => rows.find((row) => row.gmina.bdlId === id)?.gmina.name ?? id,
    "gmi",
  );
  const targetPoint = anchorPoint(`gmi:${targetId}`, rows.find((row) => row.gmina.bdlId === targetId)?.shape?.path);
  const tipId = marks.some((mark) => mark.id === hoverId) ? hoverId : pinnedId;

  const chips = rows.map(({ gmina, shape }) => {
    const guess = guessed.get(gmina.bdlId);
    const neighbor = shape ? neighborIds.has(shape.teryt) : false;
    return {
      id: gmina.bdlId,
      label: gmina.name,
      note: TYPE_LABEL[gmina.type],
      distance: guess?.distance,
      correct: guess?.correct,
      color: guess ? heatColor(guess.distance, neighbor, GMINA_SPAN_KM) : undefined,
      mark: guess ? directionArrow(guess.direction) : undefined,
    };
  });

  return (
    <div className="space-y-3">
      {failed ? (
        <p className="text-sm text-stone-600 dark:text-slate-300">Granic gmin nie udało się wczytać. Wybierz gminę z listy.</p>
      ) : drawn ? (
        <MapFrame
          names={names}
          onToggle={() => setNames((current) => !current)}
          extra={
            <button
              type="button"
              aria-pressed={types}
              onClick={() => setTypes((current) => !current)}
              className="inline-flex items-center rounded-md border border-stone-300 bg-[#fcfbf7] px-2 py-1 text-[11px] font-semibold text-stone-700 dark:border-slate-600 dark:bg-[#1b1f24] dark:text-slate-100"
            >
              Typy: {types ? "WŁ" : "WYŁ"}
            </button>
          }
        >
          <svg ref={svgRef} viewBox="0 0 640 640" className={mapSvgClassName} role="group" aria-label="Mapa gmin">
            {rows.map(({ gmina, shape }) => {
              if (!shape) return null;
              const guess = guessed.get(gmina.bdlId);
              const armed = pendingId === gmina.bdlId;
              const hovered = hoverId === gmina.bdlId;
              const isTarget = revealTarget && gmina.bdlId === targetId;
              const neighbor = neighborIds.has(shape.teryt);
              const fill = isTarget ? TARGET_FILL : guess ? heatColor(guess.distance, neighbor, GMINA_SPAN_KM) : armed ? "#2563eb" : hovered ? "#93c5fd" : undefined;
              return (
                <path
                  key={gmina.bdlId}
                  data-region={gmina.bdlId}
                  data-shake={gmina.bdlId}
                  d={shape.path}
                  fill={fill}
                  strokeDasharray={types && !fill ? dashFor(gmina.type) : undefined}
                  className={isTarget ? "stroke-[#052e16]" : fill ? "stroke-white dark:stroke-slate-950" : "fill-stone-200 stroke-stone-500 dark:fill-slate-700 dark:stroke-slate-300"}
                  fillRule="evenodd"
                  strokeWidth={isTarget ? 2.2 : armed || hovered ? 1.7 : 0.9}
                  style={{ cursor: disabled && !guess ? "default" : "pointer" }}
                  onMouseEnter={() => setHoverId(gmina.bdlId)}
                  onMouseLeave={() => setHoverId((current) => (current === gmina.bdlId ? null : current))}
                  onClick={() => {
                    if (guess && !guess.correct) {
                      setPinnedId((current) => (current === gmina.bdlId ? null : gmina.bdlId));
                      return;
                    }
                    if (!disabled && !guess) onPending(gmina.bdlId);
                  }}
                >
                  <title>{shotTitle(marks, gmina.bdlId, gmina.name)}</title>
                </path>
              );
            })}
            {labels.map((label) => {
              const guess = guessed.get(label.id);
              const emphasized = Boolean(guess) || label.id === pendingId;
              return (
                <text
                  key={label.id}
                  x={label.x}
                  y={label.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={labelSize.fontSize}
                  fontWeight={emphasized ? 700 : 600}
                  fontFamily="Space Grotesk, Google Sans Flex, ui-sans-serif, sans-serif"
                  paintOrder="stroke"
                  strokeWidth={labelSize.strokeWidth}
                  strokeLinejoin="round"
                  className={guess || label.id === pendingId ? "pointer-events-none fill-white stroke-stone-900" : "pointer-events-none fill-stone-800 stroke-white dark:fill-slate-100 dark:stroke-slate-950"}
                  style={guess ? { fill: heatInk(closenessPercent(guess.distance, neighborIds.has(rows.find((row) => row.gmina.bdlId === label.id)?.shape?.teryt ?? ""), GMINA_SPAN_KM)) === "dark" ? "#1c1917" : "#fff" } : undefined}
                >
                  {label.text}
                </text>
              );
            })}
            <ShotTriangulation marks={marks} target={targetPoint} activeId={tipId} unit={labelSize.unit} frame={{ width: 640, height: 640 }} />
          </svg>
        </MapFrame>
      ) : (
        <p className="text-sm text-stone-500">Ładowanie granic gmin...</p>
      )}
      <div className="flex items-center gap-2 text-[11px] font-medium text-stone-600 dark:text-slate-300">
        <span>Daleko</span>
        <span className="h-2 flex-1 rounded-full" style={{ background: DISTANCE_SCALE }} />
        <span>Blisko</span>
      </div>
      {types && (
        <p className="text-[11px] text-stone-500 dark:text-slate-400">
          Obrys: ciągły to gmina miejska, kreskowany miejsko-wiejska, kropkowany wiejska.
        </p>
      )}
      {rows.length > 10 && (
        <ComboBox
          label="Albo wyszukaj"
          placeholder="Nazwa gminy"
          disabled={disabled}
          disabledIds={guesses.map((guess) => guess.id)}
          options={rows.map(({ gmina }) => ({ id: gmina.bdlId, label: `${gmina.name} (${TYPE_LABEL[gmina.type]})` }))}
          onSelect={onPending}
        />
      )}
      <RegionChips items={chips} armedId={pendingId} hoverId={hoverId} disabled={disabled} onArm={onPending} onHover={setHoverId} />
      {pending && !disabled && <ShotButton label={pending.name} onClick={() => onSelect(pending.bdlId)} />}
    </div>
  );
}

function matchShape(gmina: GusGmina, shapes: DrawnGmina[]): DrawnGmina | undefined {
  if (gmina.teryt) {
    const exact = shapes.find((shape) => shape.teryt === gmina.teryt);
    if (exact) return exact;
  }
  const name = foldPlace(gmina.name);
  return shapes.find((shape) => foldPlace(shape.name) === name && shape.type === gmina.type) ?? shapes.find((shape) => foldPlace(shape.name) === name);
}

function dashFor(type: GminaType): string | undefined {
  if (type === "miejsko-wiejska") return "7 4";
  if (type === "wiejska") return "1.5 3";
  return undefined;
}

function directionArrow(direction: string): string {
  return direction.split(" ")[0] ?? "";
}
