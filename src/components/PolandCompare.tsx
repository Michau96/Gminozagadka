import { useEffect, useState } from "react";
import { polandRows } from "../data/polandCompare";

export function PolandCompare({ population, teryt }: { population: number; teryt?: string }) {
  const rows = polandRows(population, teryt);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setOpen(true);
      return;
    }
    const frame = window.requestAnimationFrame(() => setOpen(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  if (!rows.length) return null;

  return (
    <section className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/80">
      <h3 className="text-sm font-semibold">Porównanie z Polską (Dane GUS)</h3>
      <ul className="mt-3 space-y-4">
        {rows.map((item) => (
          <li key={item.id}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm leading-snug">
                {item.label}: <span className="num font-semibold">{item.valueLabel}</span>
              </p>
              <p className={`num shrink-0 text-xs font-semibold ${item.above ? "text-emerald-800 dark:text-emerald-300" : "text-amber-800 dark:text-amber-300"}`}>
                {item.deltaLabel}
              </p>
            </div>
            <div className="relative mt-2 h-10">
              <span className="absolute left-1/2 top-0 -translate-x-1/2 text-[10px] font-semibold uppercase tracking-wide text-stone-500 dark:text-slate-400">
                Śr. PL
              </span>
              <div className="absolute inset-x-0 bottom-0 h-2.5 overflow-hidden rounded-md bg-stone-200 dark:bg-slate-700" aria-hidden="true">
                <div
                  className={`h-full rounded-md ${item.above ? "bg-emerald-700 dark:bg-emerald-500" : "bg-amber-500 dark:bg-amber-400"} ${open ? "" : "w-0"} motion-safe:transition-[width] motion-safe:duration-700 motion-safe:ease-out`}
                  style={open ? { width: `${item.width}%` } : undefined}
                />
              </div>
              <span className="absolute bottom-0 left-1/2 h-4 w-px -translate-x-1/2 bg-stone-900 dark:bg-slate-100" aria-hidden="true" />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] leading-relaxed text-stone-500 dark:text-slate-400">Źródło: Bank Danych Lokalnych GUS (Rejestr TERYT).</p>
    </section>
  );
}
