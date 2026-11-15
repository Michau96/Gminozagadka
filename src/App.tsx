import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Game } from "./components/Game";
import { ZAGADKI } from "./data/zagadki";
import { loadTheme, saveTheme } from "./lib/storage";

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">(loadTheme);
  const [testId, setTestId] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#020617" : "#fafaf9");
    saveTheme(theme);
  }, [theme]);

  function rollTest() {
    setTestId((current) => {
      const pool = ZAGADKI.map((puzzle) => puzzle.id).filter((id) => id !== current);
      return pool[Math.floor(Math.random() * pool.length)];
    });
  }

  return (
    <main className="mx-auto w-full max-w-[540px] px-4 pb-12 pt-5">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 dark:text-slate-400">Codzienna zagadka</p>
          <h1 className="font-display mt-1 text-[1.7rem] font-extrabold leading-tight tracking-tight">Województwo, Powiat, Gmina</h1>
        </div>
        <div className="flex flex-col items-end gap-2">
          <button
            type="button"
            aria-label={theme === "dark" ? "Włącz tryb jasny" : "Włącz tryb ciemny"}
            onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
            className="grid h-11 w-11 place-items-center rounded-full border border-stone-200 bg-white dark:border-slate-700 dark:bg-slate-900"
          >
            {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          <button type="button" onClick={rollTest} className="text-right text-[11px] font-medium text-stone-400 underline-offset-2 hover:underline dark:text-slate-500">
            {testId ? "Losuj inną zagadkę" : "Tryb testowy"}
          </button>
          {testId && (
            <button type="button" onClick={() => setTestId(null)} className="text-[11px] font-medium text-stone-400 dark:text-slate-500">
              Wróć do dnia
            </button>
          )}
        </div>
      </header>
      {testId ? <Game key={testId} mode="test" puzzleId={testId} /> : <Game key="daily" mode="daily" />}
      <p className="mt-6 text-center text-xs leading-relaxed text-stone-400 dark:text-slate-500">
        Wskaźniki są poglądowe i zbliżone do danych GUS. Odległości liczy wzór haversine, a nowa zagadka startuje o północy czasu Europe/Warsaw.
      </p>
    </main>
  );
}
