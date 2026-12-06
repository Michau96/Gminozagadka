import { useEffect, useMemo, useState } from "react";
import { formatPuzzleNumber, playableDates, polishDate, polishWeekday, puzzleNumberFor, warsawDate } from "../lib/daily";
import { puzzleForNumber, scoreGame, type GameState } from "../lib/game";
import { loadDay, loadHistory, subscribeProgress } from "../lib/storage";

type Filter = "all" | "done" | "open";

interface DayRow {
  date: string;
  number: string;
  done: boolean;
  score: number | null;
}

export function Archive({ onBack, onOpen }: { onBack: () => void; onOpen: (date: string) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [progressVersion, setProgressVersion] = useState(0);
  const today = warsawDate();
  useEffect(() => subscribeProgress(() => setProgressVersion((version) => version + 1)), []);
  const rows = useMemo(() => archiveRows(today), [today, progressVersion]);
  const finished = rows.filter((row) => row.done && row.score != null);
  const average = finished.length ? Math.round(finished.reduce((sum, row) => sum + (row.score ?? 0), 0) / finished.length) : null;
  const best = finished.length ? Math.max(...finished.map((row) => row.score ?? 0)) : null;
  const visible = rows.filter((row) => (filter === "done" ? row.done : filter === "open" ? !row.done : true));

  return (
    <section className="space-y-4">
      <button type="button" onClick={onBack} className="text-sm font-semibold text-stone-600 underline-offset-2 hover:underline dark:text-slate-300">
        ← Dzisiejsza zagadka
      </button>
      <div>
        <h2 className="font-display text-3xl font-extrabold tracking-tight">Archiwum</h2>
        <p className="mt-1 text-sm leading-relaxed text-stone-600 dark:text-slate-300">
          Wybierz dowolny dzień z przeszłości i rozwiąż jego oryginalną zagadkę.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <SummaryCard label="Rozegrane" value={String(finished.length)} />
        <SummaryCard label="Średni wynik" value={average == null ? "-" : `${average} pkt`} />
        <SummaryCard label="Najlepszy dzień" value={best == null ? "-" : `${best} pkt`} />
      </div>
      <div className="flex flex-wrap gap-2">
        <FilterPill active={filter === "all"} onClick={() => setFilter("all")}>
          Wszystkie
        </FilterPill>
        <FilterPill active={filter === "done"} onClick={() => setFilter("done")}>
          Ukończone
        </FilterPill>
        <FilterPill active={filter === "open"} onClick={() => setFilter("open")}>
          Do zagrania
        </FilterPill>
      </div>
      <div className="grid grid-cols-[2.6rem_minmax(0,1fr)_auto] gap-x-3 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-400 dark:text-slate-500">
        <span>Nr</span>
        <span>Data</span>
        <span className="text-right">Wynik</span>
      </div>
      <ul className="space-y-2">
        {visible.map((row) => (
          <li key={row.date}>
            <button
              type="button"
              onClick={() => onOpen(row.date)}
              className="grid w-full grid-cols-[2.6rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-lg border border-stone-200 bg-white px-3 py-3 text-left dark:border-slate-800 dark:bg-slate-900"
            >
              <span className="num text-sm font-bold tracking-wide text-stone-500 dark:text-slate-400">{row.number}</span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">
                  {polishDate(row.date)}
                  {row.date === today ? " · dziś" : ""}
                </span>
                <span className="block text-xs capitalize text-stone-500 dark:text-slate-400">{polishWeekday(row.date)}</span>
              </span>
              <span className="num text-right text-sm font-semibold">{row.score == null ? "-" : `${row.score} pkt`}</span>
              <span className="col-span-3 flex justify-end">
                {row.done ? (
                  <span className="rounded-md bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100">
                    ✓ Ukończone
                  </span>
                ) : (
                  <span className="rounded-md bg-stone-900 px-3 py-1 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
                    Zagraj →
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function archiveRows(today: string): DayRow[] {
  const history = new Map(loadHistory().map((entry) => [entry.date, entry]));
  return playableDates(today).map((date) => {
    const saved = loadDay<GameState>(date);
    const expectedId = puzzleForNumber(puzzleNumberFor(date)).id;
    const played = history.get(date);
    const boardDone = Boolean(
      saved &&
        saved.date === date &&
        saved.puzzleId === expectedId &&
        saved.stage === "done" &&
        Array.isArray(saved.voivodeshipGuesses) &&
        Array.isArray(saved.powiatGuesses) &&
        Array.isArray(saved.gminaGuesses),
    );
    const done = boardDone || Boolean(played);
    return {
      date,
      number: formatPuzzleNumber(puzzleNumberFor(date)),
      done,
      score: boardDone && saved ? scoreGame(saved).total : played?.score ?? null,
    };
  });
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-2 py-3 text-center dark:border-slate-800 dark:bg-slate-900">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500 dark:text-slate-400">{label}</p>
      <p className="num mt-1 font-display text-lg font-extrabold leading-tight tracking-tight">{value}</p>
    </div>
  );
}

function FilterPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md px-3 py-2 text-xs font-semibold uppercase tracking-wide ${
        active
          ? "bg-stone-900 text-white dark:bg-slate-100 dark:text-slate-900"
          : "border border-stone-200 bg-white text-stone-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
      }`}
    >
      {children}
    </button>
  );
}
