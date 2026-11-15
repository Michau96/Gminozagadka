import { Lock } from "lucide-react";
import type { Puzzle } from "../data/zagadki";
import type { Stage } from "../lib/game";

const TYPE_LABEL = {
  miejska: "Gmina miejska",
  "miejsko-wiejska": "Gmina miejsko-wiejska",
  wiejska: "Gmina wiejska",
} as const;

interface ProfileCardProps {
  puzzle: Puzzle;
  stage: Stage;
}

export function ProfileCard({ puzzle, stage }: ProfileCardProps) {
  const showPowiat = stage === 2 || stage === 3 || stage === "done";
  const showFinal = stage === 3 || stage === "done";
  const people = puzzle.population.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");

  return (
    <section className="rounded-3xl border border-stone-200/80 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500 dark:text-slate-400">
        Profil szukanej lokalizacji
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Fact label="Typ" value={TYPE_LABEL[puzzle.type]} />
        <Fact label="Mieszkańcy" value={people} numeric />
        <Fact label="Gęstość" value={`${puzzle.density} os./km²`} numeric />
        <Fact label="Gospodarka" value={puzzle.economy} />
      </div>
      <div className="mt-2 space-y-2">
        <Fact label="Wynagrodzenie w powiecie" value={puzzle.salaryLabel} wide />
        <Fact label="Przyroda" value={puzzle.nature} wide />
        <Fact label="Wskazówka" value={puzzle.hint} wide />
        {showPowiat ? (
          <Fact label="Trop powiatu" value={puzzle.powiatHint} wide />
        ) : (
          <Locked label="Trop powiatu odsłoni się w etapie 2" />
        )}
        {showFinal ? (
          <Fact label="Finałowa ciekawostka" value={puzzle.finalHint} wide />
        ) : (
          <Locked label="Ciekawostka o gminie odsłoni się w etapie 3" />
        )}
      </div>
    </section>
  );
}

function Fact({ label, value, wide, numeric }: { label: string; value: string; wide?: boolean; numeric?: boolean }) {
  return (
    <div className={`rounded-2xl bg-stone-50 px-3 py-2.5 dark:bg-slate-800/80 ${wide ? "col-span-2" : ""}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-slate-400">{label}</p>
      <p className={`mt-0.5 text-sm font-medium leading-snug ${numeric ? "num" : ""}`}>{value}</p>
    </div>
  );
}

function Locked({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-dashed border-stone-300 px-3 py-3 text-sm text-stone-500 dark:border-slate-700 dark:text-slate-400">
      <Lock className="h-4 w-4 shrink-0" />
      {label}
    </div>
  );
}
