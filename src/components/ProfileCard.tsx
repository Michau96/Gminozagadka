import type { Puzzle, WealthLevel } from "../data/zagadki";

const WEALTH: Array<{ id: WealthLevel; label: string }> = [
  { id: "skromny", label: "Skromny" },
  { id: "sredni", label: "Średni" },
  { id: "bogaty", label: "Bogaty" },
  { id: "elita", label: "Elita" },
];

interface ProfileCardProps {
  puzzle: Puzzle;
  revealed: number;
  justUnlocked: boolean;
}

export function ProfileCard({ puzzle, revealed, justUnlocked }: ProfileCardProps) {
  const people = puzzle.population.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const wealthIndex = WEALTH.findIndex((item) => item.id === puzzle.wealth);
  const wealth = WEALTH[wealthIndex];

  return (
    <section className="rounded-3xl border border-stone-200/80 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500 dark:text-slate-400">
        Profil szukanej lokalizacji
      </p>
      <div className="mt-3 flex flex-col gap-2">
        <span className="rounded-full bg-stone-100 px-3 py-2 text-sm font-semibold dark:bg-slate-800">
          {puzzle.sizeLabel}{" "}
          <span className="num font-medium text-stone-600 dark:text-slate-300">({people} mieszk.)</span>
        </span>
        <span className="rounded-full bg-stone-100 px-3 py-2 text-sm font-semibold dark:bg-slate-800">
          <span aria-hidden="true">{puzzle.characterIcon}</span> {puzzle.character}
        </span>
      </div>
      <div className="mt-3 rounded-2xl bg-stone-50 px-3 py-3 dark:bg-slate-800/80">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-slate-400">Budżet</p>
          <p className="text-sm font-semibold">
            {wealth.label}
            {puzzle.wealth === "elita" && <span className="font-medium text-stone-500 dark:text-slate-400"> · Top 5% w Polsce</span>}
          </p>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1" aria-hidden="true">
          {WEALTH.map((item, index) => (
            <span
              key={item.id}
              className={`h-2.5 rounded-full ${index <= wealthIndex ? "bg-stone-900 dark:bg-slate-100" : "bg-stone-200 dark:bg-slate-700"}`}
            />
          ))}
        </div>
      </div>
      <div className="mt-3 space-y-2">
        {puzzle.hints.slice(0, revealed).map((hint, index) => {
          const fresh = justUnlocked && index === revealed - 1;
          return (
            <p
              key={hint}
              className={`rounded-2xl px-3 py-3 text-sm leading-relaxed ${
                fresh
                  ? "trop-in bg-amber-50 font-medium text-amber-950 ring-1 ring-amber-300 dark:bg-amber-950/40 dark:text-amber-50 dark:ring-amber-700"
                  : "bg-stone-50 dark:bg-slate-800/80"
              }`}
            >
              {fresh && <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">Nowy trop</span>}
              {hint}
            </p>
          );
        })}
        {revealed < puzzle.hints.length && (
          <p className="rounded-2xl border border-dashed border-stone-300 px-3 py-3 text-sm text-stone-500 dark:border-slate-700 dark:text-slate-400">
            Kolejny trop odsłoni się po pudle albo przy zmianie etapu.
          </p>
        )}
      </div>
    </section>
  );
}
