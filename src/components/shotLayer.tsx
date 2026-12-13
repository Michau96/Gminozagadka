import { shapeAnchor } from "../lib/svgShape";

export interface ShotMark {
  id: string;
  attempt: number;
  name: string;
  x: number;
  y: number;
  distance: number;
  direction: string;
}

export function anchorPoint(cacheKey: string, path: string | undefined): { x: number; y: number } | null {
  if (!path) return null;
  const anchor = shapeAnchor(cacheKey, path);
  if (anchor.area <= 0) return null;
  return { x: anchor.x, y: anchor.y };
}

export function marksFromGuesses(
  guesses: Array<{ id: string; distance: number; direction: string; correct: boolean }>,
  pathFor: (id: string) => string | undefined,
  nameFor: (id: string) => string,
  namespace: string,
): ShotMark[] {
  return guesses.flatMap((guess, index) => {
    if (guess.correct) return [];
    const point = anchorPoint(`${namespace}:${guess.id}`, pathFor(guess.id));
    if (!point) return [];
    return [{ id: guess.id, attempt: index + 1, name: nameFor(guess.id), x: point.x, y: point.y, distance: guess.distance, direction: guess.direction }];
  });
}

export function shotTitle(marks: ShotMark[], id: string, fallback: string): string {
  const mark = marks.find((item) => item.id === id);
  if (!mark) return fallback;
  const caption = shotCaption(mark);
  return `${caption.title}. ${caption.detail}`;
}

export function shotCaption(mark: ShotMark): { title: string; detail: string } {
  const arrow = mark.direction.split(" ")[0] ?? "";
  return {
    title: `Próba #${mark.attempt} · ${mark.name}`,
    detail: arrow ? `${mark.distance} km ${arrow}` : `${mark.distance} km`,
  };
}

export function ShotTriangulation({
  marks,
  target,
  activeId,
  unit,
  frame,
}: {
  marks: ShotMark[];
  target: { x: number; y: number } | null;
  activeId: string | null;
  unit: number;
  frame: { width: number; height: number };
}) {
  if (!marks.length) return null;
  const last = marks[marks.length - 1];
  const aim = target ? aimFrom(last, target, unit) : null;
  const tip = marks.find((mark) => mark.id === activeId) ?? null;
  const radius = 8 * unit;
  const trail = marks.map((mark) => `${mark.x},${mark.y}`).join(" ");

  return (
    <g className="pointer-events-none" aria-hidden="true">
      {marks.length >= 2 && (
        <>
          <polyline points={trail} fill="none" stroke="#ffffff" strokeWidth={2.4} strokeDasharray="3 3" strokeLinecap="round" />
          <polyline points={trail} fill="none" stroke="#1c1917" strokeWidth={1} strokeDasharray="3 3" strokeLinecap="round" />
        </>
      )}
      {aim && (
        <>
          <line x1={aim.x1} y1={aim.y1} x2={aim.x2} y2={aim.y2} stroke="#ffffff" strokeWidth={3.6} strokeDasharray="5 4" strokeLinecap="butt" />
          <line x1={aim.x1} y1={aim.y1} x2={aim.x2} y2={aim.y2} stroke="#1c1917" strokeWidth={1.7} strokeDasharray="5 4" strokeLinecap="butt" />
          <polygon points={aim.head} fill="#1c1917" stroke="#ffffff" strokeWidth={1.1} strokeLinejoin="round" />
        </>
      )}
      {marks.map((mark) => (
        <g key={mark.id}>
          <circle cx={mark.x} cy={mark.y} r={radius} fill="#ffffff" stroke="#1c1917" strokeWidth={Math.max(1.4, unit * 0.9)} />
          <text
            x={mark.x}
            y={mark.y}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={9.2 * unit}
            fontWeight={700}
            fontFamily="IBM Plex Mono, ui-monospace, monospace"
            fill="#1c1917"
          >
            {mark.attempt}
          </text>
        </g>
      ))}
      {tip && <ShotTooltip mark={tip} unit={unit} frame={frame} clearance={radius + 4 * unit} />}
    </g>
  );
}

function ShotTooltip({
  mark,
  unit,
  frame,
  clearance,
}: {
  mark: ShotMark;
  unit: number;
  frame: { width: number; height: number };
  clearance: number;
}) {
  const caption = shotCaption(mark);
  const font = 11 * unit;
  const padX = 7 * unit;
  const padY = 4.5 * unit;
  const width = Math.min(frame.width - 8, Math.max(caption.title.length, caption.detail.length) * font * 0.56 + padX * 2);
  const height = font * 2.35 + padY * 2;
  const x = Math.min(Math.max(4, mark.x - width / 2), frame.width - width - 4);
  const above = mark.y - clearance - height;
  const y = above >= 4 ? above : Math.min(frame.height - height - 4, mark.y + clearance);

  return (
    <g>
      <rect x={x} y={y} width={width} height={height} rx={6} className="fill-[#fcfbf7] stroke-stone-500 dark:fill-[#1b1f24] dark:stroke-slate-400" strokeWidth={1} />
      <text x={x + padX} y={y + padY + font * 0.82} fontSize={font} fontWeight={700} fontFamily="Space Grotesk, Google Sans Flex, ui-sans-serif, sans-serif" className="fill-stone-900 dark:fill-slate-100">
        {caption.title}
      </text>
      <text x={x + padX} y={y + padY + font * 2.05} fontSize={font} fontWeight={600} fontFamily="IBM Plex Mono, ui-monospace, monospace" className="fill-stone-700 dark:fill-slate-200">
        {caption.detail}
      </text>
    </g>
  );
}

function aimFrom(from: { x: number; y: number }, target: { x: number; y: number }, unit: number) {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return null;
  const ux = dx / dist;
  const uy = dy / dist;
  const gap = 10 * unit;
  const wanted = 32 * unit;
  const room = dist - gap - 14 * unit;
  const length = Math.max(18 * unit, Math.min(wanted, room));
  const x1 = from.x + ux * gap;
  const y1 = from.y + uy * gap;
  const tip = length;
  const head = 7.5 * unit;
  const x2 = x1 + ux * (tip - head);
  const y2 = y1 + uy * (tip - head);
  const endX = x1 + ux * tip;
  const endY = y1 + uy * tip;
  const px = -uy;
  const py = ux;
  const baseX = endX - ux * head;
  const baseY = endY - uy * head;
  const wing = head * 0.48;
  return {
    x1,
    y1,
    x2,
    y2,
    head: `${endX},${endY} ${baseX + px * wing},${baseY + py * wing} ${baseX - px * wing},${baseY - py * wing}`,
  };
}
