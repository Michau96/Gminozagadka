import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useDialog } from "./hooks/useDialog";
import { Calendar, CircleHelp, Coffee, Moon, Sun, Trophy, X } from "lucide-react";
import { Archive } from "./components/Archive";
import { PolandMark } from "./components/cartography";
import { FeedbackProvider, ReportButton } from "./components/Feedback";
import { HowToPlay } from "./components/HowToPlay";
import { Game } from "./components/Game";
import { ZAGADKI } from "./data/zagadki";
import { warsawDate } from "./lib/daily";
import { loadHelpSeen, loadHistory, loadStreak, loadTheme, saveHelpSeen, saveTheme, subscribeProgress } from "./lib/storage";
import { ExplorerPassport } from "./components/ExplorerPassport";
import { ProgressBackup, ScoreSpread } from "./components/ProgressBackup";

const devParams = new URLSearchParams(window.location.search);
const devMode = devParams.get("dev") === "1";

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">(loadTheme);
  const [testId, setTestId] = useState<string | null>(devMode ? devParams.get("puzzle") : null);
  const [helpOpen, setHelpOpen] = useState(() => !loadHelpSeen());
  const [welcome, setWelcome] = useState(() => !loadHelpSeen());
  const [statsOpen, setStatsOpen] = useState(false);
  const [screen, setScreen] = useState<"play" | "archive">("play");
  const [archiveDate, setArchiveDate] = useState<string | null>(null);
  const [progressVersion, setProgressVersion] = useState(0);

  useEffect(() => subscribeProgress(() => setProgressVersion((version) => version + 1)), []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || document.querySelector("[role='dialog']")) return;
      if (screen === "archive") setScreen("play");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.querySelectorAll('meta[name="theme-color"]').forEach((tag) => {
      tag.setAttribute("content", theme === "dark" ? "#14171a" : "#efe6d6");
    });
    saveTheme(theme);
  }, [theme]);

  function rollTest() {
    setTestId((current) => {
      const pool = ZAGADKI.map((puzzle) => puzzle.id).filter((id) => id !== current);
      return pool[Math.floor(Math.random() * pool.length)];
    });
  }

  const history = useMemo(() => (statsOpen ? loadHistory() : []), [statsOpen, progressVersion]);
  const streak = useMemo(() => (statsOpen ? loadStreak() : null), [statsOpen, progressVersion]);
  const played = history.length;
  const average = played ? Math.round(history.reduce((sum, entry) => sum + entry.score, 0) / played) : 0;

  return (
    <FeedbackProvider>
    <main className="mx-auto w-full max-w-[540px] px-4 pb-12 pt-5 lg:max-w-5xl">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3 lg:items-center">
        <div className="flex items-center gap-3">
          <PolandMark className="h-10 w-10 shrink-0" />
          <div>
            <p className="text-xs font-medium text-stone-500 dark:text-slate-400">Codzienna łamigłówka geograficzna</p>
            <h1 className="font-display mt-1 text-[1.7rem] font-extrabold leading-tight tracking-tight">Gminozgadka</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setTestId(null);
              setScreen("archive");
            }}
            className="flex h-11 items-center gap-1.5 rounded-lg border border-stone-300 bg-white/90 px-3 text-sm font-semibold dark:border-slate-600 dark:bg-[rgba(15,23,42,0.88)] dark:text-slate-100"
          >
            <Calendar className="h-4 w-4" />
            Archiwum
          </button>
          <button
            type="button"
            aria-label="Jak grać?"
            onClick={() => setHelpOpen(true)}
            className="grid h-11 w-11 place-items-center rounded-lg border border-stone-300 bg-white/90 text-base font-bold dark:border-slate-600 dark:bg-[rgba(15,23,42,0.88)] dark:text-slate-100"
          >
            <CircleHelp className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Twoje statystyki"
            onClick={() => setStatsOpen(true)}
            className="grid h-11 w-11 place-items-center rounded-lg border border-stone-300 bg-white/90 dark:border-slate-600 dark:bg-[rgba(15,23,42,0.88)] dark:text-slate-100"
          >
            <Trophy className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label={theme === "dark" ? "Włącz tryb jasny" : "Włącz tryb ciemny"}
            onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
            className="grid h-11 w-11 place-items-center rounded-lg border border-stone-300 bg-white/90 dark:border-slate-600 dark:bg-[rgba(15,23,42,0.88)] dark:text-slate-100"
          >
            {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
        </div>
      </header>
      {devMode && (
        <div className="mb-4 flex justify-end gap-3">
          <button type="button" onClick={rollTest} className="text-[11px] font-medium text-stone-400 underline-offset-2 hover:underline dark:text-slate-500">
            {testId ? "Losuj inną zagadkę" : "Tryb testowy"}
          </button>
          {testId && (
            <button type="button" onClick={() => setTestId(null)} className="text-[11px] font-medium text-stone-400 dark:text-slate-500">
              Wróć do dnia
            </button>
          )}
        </div>
      )}
      {screen === "archive" ? (
        <Archive
          onBack={() => {
            setArchiveDate(null);
            setScreen("play");
          }}
          onOpen={(date) => {
            setArchiveDate(date === warsawDate() ? null : date);
            setScreen("play");
          }}
        />
      ) : devMode && testId ? (
        <Game key={testId} mode="test" puzzleId={testId} />
      ) : archiveDate ? (
        <Game key={archiveDate} mode="archive" date={archiveDate} onBackToToday={() => setArchiveDate(null)} />
      ) : (
        <Game key="daily" mode="daily" />
      )}
      <footer className="mt-8 border-t border-stone-200/80 pt-5 text-center dark:border-slate-800">
        <p className="text-center text-xs leading-relaxed text-stone-400 dark:text-slate-500">
          Wskaźniki są poglądowe i zbliżone do danych GUS. Odległości liczone są w linii prostej między środkami regionów, a nowa zagadka startuje o północy czasu polskiego.
        </p>
        <div className="mt-4 flex justify-center">
          <ReportButton />
        </div>
        <a
          href="https://buycoffee.to/michal-bogacz"
          target="_blank"
          rel="noopener noreferrer"
          className="mx-auto mt-4 inline-flex items-center gap-1.5 rounded-md border border-neutral-300/80 bg-black/[0.03] px-3.5 py-1.5 text-xs text-neutral-500 transition-colors hover:border-neutral-400 hover:text-neutral-800 dark:border-neutral-700 dark:bg-white/[0.04] dark:text-neutral-400 dark:hover:border-neutral-500 dark:hover:text-neutral-200"
        >
          <Coffee className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Podoba Ci się Gminozgadka? Kup mi kawę!
        </a>
      </footer>

      {helpOpen && (
        <HowToPlay
          welcome={welcome}
          onClose={() => {
            saveHelpSeen();
            setWelcome(false);
            setHelpOpen(false);
          }}
        />
      )}
      {statsOpen && streak && (
        <Modal title="Twoje statystyki" onClose={() => setStatsOpen(false)}>
          <dl className="grid grid-cols-2 gap-3">
            <Stat label="Rozegrane gry" value={String(played)} />
            <Stat label="Średni wynik" value={played ? String(average) : "-"} />
            <Stat label="Aktualna seria" value={String(streak.count)} />
            <Stat label="Najlepsza seria" value={String(streak.best)} />
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-stone-500 dark:text-slate-400">
            Ukończone zagadki z tego urządzenia. Seria rośnie tylko za zagadkę zagrana w dniu publikacji.
          </p>
          <ScoreSpread scores={history.map((entry) => entry.score)} />
          <ExplorerPassport key={progressVersion} />
          <ProgressBackup />
        </Modal>
      )}
    </main>
    </FeedbackProvider>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-stone-50 px-3 py-3 dark:bg-slate-800">
      <dt className="text-xs text-stone-500 dark:text-slate-400">{label}</dt>
      <dd className="num mt-1 font-display text-2xl font-extrabold tracking-tight">{value}</dd>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialogRef = useDialog(onClose);

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-stone-950/50 p-3 sm:items-center" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-labelledby="stats-title"
        tabIndex={-1}
        className="sheet max-h-[85vh] w-full max-w-[540px] overflow-y-auto p-5 outline-none"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="stats-title" className="font-display text-xl font-extrabold tracking-tight">{title}</h2>
          <button type="button" aria-label="Zamknij" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-md border border-stone-300 bg-stone-100 dark:border-slate-600 dark:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
