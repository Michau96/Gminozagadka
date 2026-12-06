import { useState } from "react";
import { exportProgressCode, hasLocalProgress, importProgressCode, progressCodeError } from "../lib/storage";

export function ProgressBackup() {
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<string | null>(null);

  async function copy() {
    const next = exportProgressCode();
    try {
      await navigator.clipboard.writeText(next);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      setCode(next);
      setError("Nie udało się skopiować automatycznie. Zaznacz kod poniżej i skopiuj go ręcznie.");
    }
  }

  function load(mode: "merge" | "replace", source = code) {
    const failure = importProgressCode(source, mode);
    if (failure) {
      setError(failure);
      setNotice("");
      setPending(null);
      return;
    }
    setError("");
    setPending(null);
    setNotice("Wczytano postępy. Seria i archiwum są aktualne.");
  }

  function requestLoad() {
    const failure = progressCodeError(code);
    if (failure) {
      setError(failure);
      setNotice("");
      setPending(null);
      return;
    }
    if (hasLocalProgress()) {
      setError("");
      setNotice("");
      setPending(code.trim());
      return;
    }
    load("replace");
  }

  return (
    <details className="mt-4 rounded-lg border border-stone-300 bg-white/70 dark:border-slate-600 dark:bg-slate-950/40">
      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">Przenieś postępy na inne urządzenie (Kopia zapasowa)</summary>
      <div className="space-y-3 px-3 pb-3">
        <p className="text-xs leading-relaxed text-stone-500 dark:text-slate-400">
          Kod zawiera historię dni, punkty oraz aktualną i najdłuższą serię z tego urządzenia.
        </p>
        <button
          type="button"
          onClick={() => void copy()}
          className="flex min-h-10 w-full items-center justify-center rounded-lg border border-stone-300 bg-white px-3 text-sm font-semibold dark:border-slate-600 dark:bg-slate-900"
        >
          {copied ? "Skopiowano kod ✓" : "Skopiuj kod postępu"}
        </button>
        <label className="block text-sm font-semibold">
          Wklej kod postępu
          <textarea
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
              setPending(null);
              setError("");
            }}
            rows={3}
            spellCheck={false}
            aria-label="Wklej kod postępu"
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-xs font-normal leading-relaxed text-stone-900 outline-none focus:border-[#006837] dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100"
          />
        </label>
        <button type="button" onClick={requestLoad} className="flex min-h-10 w-full items-center justify-center rounded-lg bg-[#006837] px-3 text-sm font-semibold text-white">
          Wczytaj postępy
        </button>
        {pending && (
          <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-800 dark:bg-amber-950/40">
            <p className="text-sm leading-relaxed text-amber-950 dark:text-amber-100">Na tym urządzeniu jest już historia gier. Połączyć ją z kodem czy zastąpić lokalne postępy?</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => load("merge", pending)} className="min-h-10 rounded-md border border-stone-300 bg-white text-sm font-semibold dark:border-slate-600 dark:bg-slate-900">
                Połącz
              </button>
              <button type="button" onClick={() => load("replace", pending)} className="min-h-10 rounded-md bg-stone-900 text-sm font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
                Zastąp lokalne
              </button>
            </div>
          </div>
        )}
        {error && <p className="text-sm leading-relaxed text-red-800 dark:text-red-200">{error}</p>}
        {notice && <p className="text-sm font-semibold text-[#006837] dark:text-emerald-300">{notice}</p>}
      </div>
    </details>
  );
}

export function ScoreSpread({ scores }: { scores: number[] }) {
  const bands = [
    { label: "0-199", min: 0, max: 199 },
    { label: "200-399", min: 200, max: 399 },
    { label: "400-599", min: 400, max: 599 },
    { label: "600-799", min: 600, max: 799 },
    { label: "800-1000", min: 800, max: 1000 },
  ];
  const counts = bands.map((band) => scores.filter((score) => score >= band.min && score <= band.max).length);
  const tallest = Math.max(...counts, 1);
  if (scores.length === 0) return null;
  return (
    <div className="mt-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-500 dark:text-slate-400">Rozkład wyników</p>
      <div className="mt-2 grid grid-cols-5 gap-1.5" aria-hidden="true">
        {bands.map((band, index) => (
          <div key={band.label} className="flex flex-col items-center gap-1">
            <div className="flex h-16 w-full items-end rounded-md border border-stone-300 bg-stone-50 dark:border-slate-600 dark:bg-slate-900">
              <div className="w-full rounded-b-[5px] bg-[#006837]" style={{ height: `${Math.max(8, (counts[index] / tallest) * 100)}%` }} />
            </div>
            <span className="num text-[10px] text-stone-500 dark:text-slate-400">{band.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
