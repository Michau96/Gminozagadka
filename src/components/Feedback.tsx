import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Flag, X } from "lucide-react";
import { useDialog } from "../hooks/useDialog";
import { trackEvent } from "../utils/analytics";

const EMAIL = "mic.bogacz@gmail.com";
const SUBJECT = "Gminozgadka feedback";

const CATEGORIES = [
  "Błąd w treści tropu lub ciekawostce",
  "Błędne dane GUS / TERYT lub mapa",
  "Błąd techniczny / problem z działaniem gry",
  "Inna uwaga / pomysł",
] as const;

export interface FeedbackReport {
  label: string;
  zagadka: string;
}

const EMPTY_REPORT: FeedbackReport = {
  label: "Dotyczy: aplikacja, bez otwartej zagadki",
  zagadka: "brak aktywnej zagadki",
};

const FeedbackContext = createContext<{
  open: () => void;
  setReport: (report: FeedbackReport) => void;
} | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const [report, setReport] = useState<FeedbackReport>(EMPTY_REPORT);

  return (
    <FeedbackContext.Provider
      value={{
        open: () => {
          trackEvent("feedback_opened");
          setVisible(true);
        },
        setReport,
      }}
    >
      {children}
      {visible && <FeedbackDialog report={report} onClose={() => setVisible(false)} />}
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const value = useContext(FeedbackContext);
  if (!value) throw new Error("Brak FeedbackProvider");
  return value;
}

export function ReportButton({ className = "" }: { className?: string }) {
  const { open } = useFeedback();
  return (
    <button
      type="button"
      onClick={open}
      className={`inline-flex items-center gap-1.5 rounded-md border border-neutral-300/80 bg-black/[0.03] px-3 py-1.5 text-xs text-neutral-500 transition-colors hover:border-neutral-400 hover:text-neutral-800 dark:border-neutral-700 dark:bg-white/[0.04] dark:text-neutral-400 dark:hover:border-neutral-500 dark:hover:text-neutral-200 ${className}`}
    >
      <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Zgłoś błąd w tropie / danych
    </button>
  );
}

function FeedbackDialog({ report, onClose }: { report: FeedbackReport; onClose: () => void }) {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number] | null>(null);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const dialogRef = useDialog(onClose);

  useEffect(() => {
    if (status !== "sent") return;
    const timer = window.setTimeout(onClose, 2000);
    return () => window.clearTimeout(timer);
  }, [status, onClose]);

  const ready = category != null && message.trim().length >= 10;
  const mailto = `mailto:${EMAIL}?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(
    `Zagadka: ${report.zagadka}\nKategoria: ${category ?? ""}\nWiadomość: ${message.trim()}`,
  )}`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || !category || status === "sending") return;
    setStatus("sending");
    try {
      const response = await fetch(`https://formsubmit.co/ajax/${EMAIL}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          _subject: SUBJECT,
          _template: "table",
          _captcha: "false",
          zagadka: report.zagadka,
          kategoria: category,
          wiadomosc: message.trim(),
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error(String(response.status));
      const payload = (await response.json()) as { success?: string | boolean };
      if (payload.success === false || payload.success === "false") throw new Error("odrzucone");
      setStatus("sent");
    } catch {
      setStatus("error");
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-stone-950/50 p-3 sm:items-center" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Zgłoś błąd w tropie lub danych"
        aria-labelledby="feedback-title"
        tabIndex={-1}
        className="sheet max-h-[85vh] w-full max-w-[540px] overflow-y-auto p-5 outline-none"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="feedback-title" className="font-display text-xl font-extrabold tracking-tight">
            Zgłoś błąd w tropie lub danych
          </h2>
          <button
            type="button"
            aria-label="Zamknij"
            onClick={onClose}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-stone-300 bg-stone-100 dark:border-slate-600 dark:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-3 rounded-md border border-stone-300 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-600 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-300">
          {report.label}
        </p>
        {status === "sent" ? (
          <p className="mt-4 text-sm font-semibold text-[#006837] dark:text-emerald-300">Dziękujemy! Twoje zgłoszenie zostało wysłane.</p>
        ) : (
          <form className="mt-4 space-y-4" onSubmit={submit}>
            <fieldset>
              <legend className="text-sm font-semibold">Kategoria zgłoszenia</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {CATEGORIES.map((item) => {
                  const selected = category === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setCategory(item)}
                      className={`rounded-md border px-2.5 py-1.5 text-left text-xs font-semibold ${
                        selected
                          ? "border-[#006837] bg-[#006837] text-white"
                          : "border-stone-300 bg-white text-stone-700 hover:border-stone-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <label className="block text-sm font-semibold">
              Opis problemu
              <textarea
                required
                minLength={10}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={4}
                placeholder="Opisz, co dokładnie wymaga poprawy."
                className="mt-2 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-normal text-stone-900 outline-none focus:border-[#006837] dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            <button
              type="submit"
              disabled={!ready || status === "sending"}
              className="flex h-11 w-full items-center justify-center rounded-lg bg-[#006837] text-sm font-semibold text-white disabled:opacity-50"
            >
              {status === "sending" ? "Wysyłanie..." : "Wyślij zgłoszenie"}
            </button>
            {status === "error" && (
              <p className="text-sm leading-relaxed text-stone-600 dark:text-slate-300">
                Nie udało się wysłać zgłoszenia z przeglądarki.{" "}
                <a href={mailto} className="font-semibold text-[#006837] underline underline-offset-2 dark:text-emerald-300">
                  Otwórz w programie pocztowym
                </a>
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
