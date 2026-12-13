import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Eye, EyeOff, Target } from "lucide-react";
import { TARGET_FILL } from "../lib/geo";

export const mapSvgClassName = "h-auto w-full touch-manipulation lg:mx-auto lg:h-[500px] lg:w-auto lg:max-w-full";

export function useLabelSize(svgRef: RefObject<SVGSVGElement | null>, active: boolean): { fontSize: number; strokeWidth: number; unit: number } {
  const [size, setSize] = useState({ fontSize: 16, strokeWidth: 4, unit: 1.6 });

  useEffect(() => {
    const node = svgRef.current;
    if (!node) return;
    const update = () => {
      const width = node.clientWidth || 360;
      const viewWidth = node.viewBox.baseVal.width || 640;
      const visual = width < 400 ? 9.5 : 10.5;
      const scale = viewWidth / width;
      setSize({ fontSize: visual * scale, strokeWidth: 2.5 * scale, unit: scale });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [svgRef, active]);

  return size;
}

export function MapFrame({
  names,
  onToggle,
  extra,
  children,
}: {
  names: boolean;
  onToggle: () => void;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="sheet-ticks relative">
      {children}
      <div className="pointer-events-none absolute right-1 top-1 z-10 flex flex-col items-end gap-1">
        <div className="pointer-events-auto">
          <NameToggle shown={names} onToggle={onToggle} />
        </div>
        {extra ? <div className="pointer-events-auto">{extra}</div> : null}
      </div>
    </div>
  );
}

export function NameToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={shown}
      onClick={onToggle}
      className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-[#fcfbf7] px-2 py-1 text-[11px] font-semibold text-stone-700 transition duration-150 ease-out dark:border-slate-600 dark:bg-[#1b1f24] dark:text-slate-100"
    >
      {shown ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
      Nazwy: {shown ? "WŁ" : "WYŁ"}
    </button>
  );
}

export interface RegionChip {
  id: string;
  label: string;
  distance?: number;
  color?: string;
  correct?: boolean;
  mark?: string;
  note?: string;
}

export function RegionChips({
  items,
  armedId,
  hoverId,
  disabled,
  onArm,
  onHover,
}: {
  items: RegionChip[];
  armedId: string | null;
  hoverId: string | null;
  disabled: boolean;
  onArm: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  return (
    <div className="grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 lg:max-h-[32rem] lg:grid-cols-3">
      {items.map((item) => {
        const used = item.distance != null;
        const armed = item.id === armedId;
        const hovered = item.id === hoverId;
        return (
          <button
            key={item.id}
            type="button"
            disabled={disabled || used}
            aria-pressed={armed}
            onMouseEnter={() => onHover(item.id)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(item.id)}
            onBlur={() => onHover(null)}
            onClick={() => onArm(item.id)}
            className={`min-h-9 rounded-md border px-2 py-1 text-left text-[11px] font-semibold leading-tight ${
              used
                ? "cursor-default text-stone-400 dark:text-slate-500"
                : armed
                  ? "border-blue-700 bg-blue-600 text-white"
                  : hovered
                    ? "border-blue-400 bg-blue-100 text-blue-950 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-100"
                    : "border-stone-300 bg-white text-stone-800 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            }`}
            style={used ? { boxShadow: `inset 3px 0 0 ${item.correct ? TARGET_FILL : item.color ?? "#b91c1c"}` } : undefined}
          >
            {used ? (
              <>
                <span className={item.correct ? "text-emerald-800 dark:text-emerald-200" : undefined}>{item.label}</span>
                <span className="font-medium text-stone-500 dark:text-slate-400">
                  {" "}
                  · {item.distance} km{item.mark ? ` ${item.mark}` : ""}
                </span>
              </>
            ) : (
              <span className="block">{item.label}</span>
            )}
            {item.note ? <span className="mt-0.5 block text-[10px] font-medium text-stone-500 dark:text-slate-400">{item.note}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function ShotButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#006837] px-3 text-center text-sm font-semibold leading-snug text-white"
    >
      <Target className="h-4 w-4" aria-hidden="true" />
      Strzelam w: {label}
    </button>
  );
}

