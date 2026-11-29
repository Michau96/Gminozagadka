import { useEffect, useState, type RefObject } from "react";
import { Eye, EyeOff } from "lucide-react";
import { TARGET_FILL } from "../lib/geo";

export function useLabelSize(svgRef: RefObject<SVGSVGElement | null>, active: boolean): number {
  const [size, setSize] = useState(16);

  useEffect(() => {
    const node = svgRef.current;
    if (!node) return;
    const update = () => {
      const width = node.clientWidth || 320;
      const viewWidth = node.viewBox.baseVal.width || 640;
      setSize(Math.min(28, Math.max(12, (10.5 * viewWidth) / width)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [svgRef, active]);

  return size;
}

export function NameToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={shown}
      onClick={onToggle}
      className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white/95 px-2 py-1 text-[11px] font-semibold text-stone-700 shadow-[2px_2px_0_0_rgba(68,64,60,0.06)] dark:border-slate-600 dark:bg-[rgba(15,23,42,0.92)] dark:text-slate-100"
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
    <div className="grid max-h-60 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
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
                ? "cursor-default text-stone-500 opacity-80 dark:text-slate-300"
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
                <span className="font-medium">
                  {" "}
                  · {item.distance} km
                </span>
              </>
            ) : (
              item.label
            )}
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
      className="flex min-h-11 w-full items-center justify-center rounded-lg bg-[#006837] px-3 text-center text-sm font-semibold leading-snug text-white"
    >
      Strzelam w: {label} 🎯
    </button>
  );
}

