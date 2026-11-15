import { useEffect, useState, type ReactNode } from "react";
import { Calendar, CircleHelp, Moon, Sun, Trophy, X } from "lucide-react";
import { Archive } from "./components/Archive";
import { Game } from "./components/Game";
import { ZAGADKI } from "./data/zagadki";
import { warsawDate } from "./lib/daily";
import { loadHistory, loadStreak, loadTheme, saveTheme } from "./lib/storage";

const devMode = new URLSearchParams(window.location.search).get("dev") === "1";

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">(loadTheme);
  const [testId, setTestId] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [screen, setScreen] = useState<"play" | "archive">("play");
  const [archiveDate, setArchiveDate] = useState<string | null>(null);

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

  const history = statsOpen ? loadHistory() : [];
  const streak = statsOpen ? loadStreak() : null;
  const played = history.length;
  const average = played ? Math.round(history.reduce((sum, entry) => sum + entry.score, 0) / played) : 0;

  return (
    <main className="mx-auto w-full max-w-[540px] px-4 pb-12 pt-5">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 dark:text-slate-400">Codzienna zagadka</p>
          <h1 className="font-display mt-1 text-[1.7rem] font-extrabold leading-tight tracking-tight">Gminozgadka</h1>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setTestId(null);
              setScreen("archive");
            }}
            className="flex h-11 items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 text-sm font-semibold dark:border-slate-700 dark:bg-slate-900"
          >
            <Calendar className="h-4 w-4" />
            Archiwum
          </button>
          <button
            type="button"
            aria-label="Jak grać?"
            onClick={() => setHelpOpen(true)}
            className="grid h-11 w-11 place-items-center rounded-full border border-stone-200 bg-white text-base font-bold dark:border-slate-700 dark:bg-slate-900"
          >
            <CircleHelp className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Twoje statystyki"
            onClick={() => setStatsOpen(true)}
            className="grid h-11 w-11 place-items-center rounded-full border border-stone-200 bg-white dark:border-slate-700 dark:bg-slate-900"
          >
            <Trophy className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label={theme === "dark" ? "Włącz tryb jasny" : "Włącz tryb ciemny"}
            onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
            className="grid h-11 w-11 place-items-center rounded-full border border-stone-200 bg-white dark:border-slate-700 dark:bg-slate-900"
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
      <p className="mt-6 text-center text-xs leading-relaxed text-stone-400 dark:text-slate-500">
        Wskaźniki są poglądowe i zbliżone do danych GUS. Odległości liczy wzór haversine, a nowa zagadka startuje o północy czasu Europe/Warsaw.
      </p>

      {helpOpen && (
        <Modal title="Jak grać?" onClose={() => setHelpOpen(false)}>
          <ol className="space-y-3 text-sm leading-relaxed text-stone-700 dark:text-slate-200">
            <li>1. Trzy etapy jednego dnia: województwo (3 próby), powiat (4 próby) i gmina wybrana z czterech prawdziwych opcji (2 próby).</li>
            <li>2. Pudło odblokowuje kolejny trop. Mapa i pasek ciepła pokazują, jak blisko jesteś celu.</li>
            <li>3. Maksymalnie 1000 pkt: do 850 za celność i do 150 bonusu za czas, jeśli odgadniesz gminę.</li>
            <li>4. Pudło blisko celu w województwie i powiecie dokłada premię do punktów za próbę. Sąsiednie województwo albo krótki dystans jest warte więcej niż strzał na drugi koniec mapy.</li>
          </ol>
        </Modal>
      )}
      {statsOpen && streak && (
        <Modal title="Twoje statystyki" onClose={() => setStatsOpen(false)}>
          <dl className="grid grid-cols-2 gap-3">
            <Stat label="Rozegrane gry" value={String(played)} />
            <Stat label="Średni wynik" value={played ? String(average) : "—"} />
            <Stat label="Aktualna seria" value={String(streak.count)} />
            <Stat label="Najlepsza seria" value={String(streak.best)} />
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-stone-500 dark:text-slate-400">
            Ukończone zagadki z tego urządzenia. Seria rośnie tylko za zagadkę zagrana w dniu publikacji.
          </p>
        </Modal>
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-stone-50 px-3 py-3 dark:bg-slate-800">
      <dt className="text-xs text-stone-500 dark:text-slate-400">{label}</dt>
      <dd className="num mt-1 font-display text-2xl font-extrabold tracking-tight">{value}</dd>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-stone-950/50 p-3 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[85vh] w-full max-w-[540px] overflow-y-auto rounded-3xl bg-white p-5 shadow-card dark:bg-slate-900"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="font-display text-xl font-extrabold tracking-tight">{title}</h2>
          <button type="button" aria-label="Zamknij" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-full bg-stone-100 dark:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
