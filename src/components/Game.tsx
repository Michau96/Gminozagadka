import { useEffect, useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { POWIAT_MAPS } from "../data/powiatPaths";
import { powiatLabel, powiatyIn, POWIAT_BY_ID } from "../data/powiaty";
import { puzzleById } from "../data/zagadki";
import { VOIVODESHIPS, VOIVODESHIP_BY_ID } from "../data/wojewodztwa";
import { useGame } from "../hooks/useGame";
import { formatPuzzleNumber, polishDate, warsawDate } from "../lib/daily";
import { ATTEMPT_LIMITS, formatClock, isWin, revealedHintCount, scoreGame, shareText, type GameState, type ScoreBreakdown } from "../lib/game";
import { dailyField } from "../lib/ranking";
import { secondsUntilWarsawMidnight } from "../lib/daily";
import { closenessPercent, formatDistance, heatFill, heatWord, POWIAT_SPAN_KM, VOIVODESHIP_SPAN_KM } from "../lib/geo";
import type { HistoryEntry } from "../lib/storage";
import { ComboBox } from "./ComboBox";
import { PolandMap } from "./PolandMap";
import { PowiatMap } from "./PowiatMap";
import { ProfileCard } from "./ProfileCard";

interface GameProps {
  mode: "daily" | "archive" | "test";
  puzzleId?: string;
  date?: string;
  onBackToToday?: () => void;
}

export function Game({ mode, puzzleId, date, onBackToToday }: GameProps) {
  const game = useGame(mode, puzzleId, date);
  const puzzle = puzzleById(game.state.puzzleId);
  const voivodeship = VOIVODESHIP_BY_ID[puzzle.voivodeshipId];
  const powiat = POWIAT_BY_ID[puzzle.powiatId];
  const { state } = game;
  const score = scoreGame(state);
  const clock = useClock(state);
  const revealVoivodeship = state.voivodeshipSolved || state.review || state.stage !== 1;
  const revealed = revealedHintCount(state);
  const [hintToast, setHintToast] = useState(false);
  const seenHints = useRef(revealed);

  useEffect(() => {
    seenHints.current = revealed;
    setHintToast(false);
  }, [state.puzzleId]);

  useEffect(() => {
    if (revealed <= seenHints.current) return;
    const previous = seenHints.current;
    seenHints.current = revealed;
    setHintToast(true);
    const timer = window.setTimeout(() => setHintToast(false), 1700);
    return () => {
      window.clearTimeout(timer);
      seenHints.current = previous;
    };
  }, [revealed]);

  useEffect(() => {
    if (!state.review || (state.stage !== 1 && state.stage !== 2)) return;
    const timer = window.setTimeout(() => game.advance(), 1100);
    return () => window.clearTimeout(timer);
  }, [state.review, state.stage, game.advance]);

  return (
    <div className="space-y-4">
      {state.mode !== "test" && (
        <DayBanner
          archive={state.mode === "archive" || state.date !== warsawDate()}
          number={formatPuzzleNumber(state.puzzleNumber)}
          date={polishDate(state.date)}
          onBackToToday={onBackToToday}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {state.mode === "test" && <Badge>Runda testowa</Badge>}
        <Badge>Seria {game.streak.count}</Badge>
        <Badge>Punkty {score.total}</Badge>
        {state.stage !== "done" && <Badge>{clock}</Badge>}
        {state.stage !== "done" && (
          <Badge>
            Etap {state.stage}/3 · próby {attemptLabel(state)}
          </Badge>
        )}
      </div>

      {hintToast && (
        <p className="trop-in rounded-full bg-amber-400 px-3 py-1 text-center text-sm font-semibold text-amber-950">
          Nowy trop odblokowany!
        </p>
      )}

      <ProfileCard puzzle={puzzle} revealed={revealed} justUnlocked={hintToast} />

      {state.stage === "done" ? (
        <Result
          gmina={puzzle.gmina}
          voivodeship={voivodeship.name}
          powiat={powiatLabel(powiat)}
          summary={puzzle.summary}
          won={isWin(state)}
          score={score}
          text={shareText(state, game.streak.count)}
          history={mode === "test" ? [] : game.history}
          puzzleId={state.puzzleId}
          puzzleNumber={state.puzzleNumber}
        />
      ) : (
        <section className="rounded-3xl border border-stone-200/80 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          <h2 className="font-display text-xl font-bold tracking-tight">
            {state.stage === 1 && "Zgadnij województwo"}
            {state.stage === 2 && "Zgadnij powiat"}
            {state.stage === 3 && "Zgadnij gminę"}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-stone-600 dark:text-slate-300">
            {state.stage === 1 && "Wybierz na mapie albo z listy. Masz trzy próby. Im bliżej celu, tym cieplejszy kolor."}
            {state.stage === 2 && "Kliknij powiat na mapie albo wyszukaj go na liście. Czerwony kolor oznacza sąsiada celu."}
            {state.stage === 3 && "Jedna z czterech gmin jest celem. Masz dwie próby."}
          </p>

          {revealVoivodeship && state.stage !== 1 && (
            <p className="mt-3 rounded-2xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              Województwo {voivodeship.name}
              {(state.powiatSolved || state.stage === 3) && ` · ${powiatLabel(powiat)}`}
            </p>
          )}

          <div className="mt-4 space-y-4">
            {state.stage === 1 && (
              <>
                <PolandMap
                  guesses={state.voivodeshipGuesses}
                  targetId={puzzle.voivodeshipId}
                  revealTarget={state.review}
                  disabled={state.review}
                  onSelect={game.guessVoivodeship}
                />
                <ComboBox
                  label="Albo wyszukaj"
                  placeholder="Nazwa województwa"
                  disabled={state.review}
                  disabledIds={state.voivodeshipGuesses.map((guess) => guess.id)}
                  options={VOIVODESHIPS.map((item) => ({ id: item.id, label: item.name })).sort((a, b) =>
                    a.label.localeCompare(b.label, "pl"),
                  )}
                  onSelect={game.guessVoivodeship}
                />
                <GuessStack>
                  {state.voivodeshipGuesses.map((guess) => (
                    <HeatGuess
                      key={guess.id}
                      title={VOIVODESHIP_BY_ID[guess.id].name}
                      distance={guess.distance}
                      direction={guess.direction}
                      correct={guess.correct}
                      neighbor={voivodeship.neighbors.includes(guess.id)}
                      spanKm={VOIVODESHIP_SPAN_KM}
                    />
                  ))}
                </GuessStack>
              </>
            )}

            {state.stage === 2 && (
              <>
                <PowiatMap
                  voivodeshipId={puzzle.voivodeshipId}
                  targetId={puzzle.powiatId}
                  guesses={state.powiatGuesses}
                  revealTarget={state.review}
                  disabled={state.review}
                  onSelect={game.guessPowiat}
                />
                <ComboBox
                  label="Albo wyszukaj"
                  placeholder="Szukaj powiatu"
                  disabled={state.review}
                  disabledIds={state.powiatGuesses.map((guess) => guess.id)}
                  options={powiatyIn(puzzle.voivodeshipId).map((item) => ({ id: item.id, label: powiatLabel(item) }))}
                  onSelect={game.guessPowiat}
                />
                <GuessStack>
                  {state.powiatGuesses.map((guess) => (
                    <HeatGuess
                      key={guess.id}
                      title={powiatLabel(POWIAT_BY_ID[guess.id])}
                      distance={guess.distance}
                      direction={guess.direction}
                      correct={guess.correct}
                      neighbor={POWIAT_MAPS[puzzle.voivodeshipId]?.neighbors[puzzle.powiatId]?.includes(guess.id) ?? false}
                      spanKm={POWIAT_SPAN_KM}
                    />
                  ))}
                </GuessStack>
              </>
            )}

            {state.stage === 3 && (
              <div className="grid gap-2">
                {state.options.map((name, index) => {
                  const tried = state.gminaGuesses.includes(name);
                  const correct = name === puzzle.gmina;
                  const revealed = tried || (state.gminaGuesses.length >= ATTEMPT_LIMITS.gmina && correct);
                  return (
                    <button
                      key={name}
                      type="button"
                      disabled={tried || state.gminaGuesses.length >= ATTEMPT_LIMITS.gmina}
                      onClick={() => game.guessGmina(name)}
                      className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 text-left text-lg font-semibold transition active:scale-[0.99] disabled:active:scale-100 ${optionClass(revealed, correct, tried)}`}
                    >
                      <span className="num grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-900 text-sm text-white dark:bg-slate-100 dark:text-slate-900">
                        {String.fromCharCode(65 + index)}
                      </span>
                      {name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {state.review && (
            <p className="mt-4 text-sm font-medium">
              {state.stage === 1 &&
                (state.voivodeshipSolved
                  ? `Tak, to województwo ${voivodeship.name}.`
                  : `Poprawnie: województwo ${voivodeship.name}.`)}
              {state.stage === 2 &&
                (state.powiatSolved ? `Tak, to ${powiatLabel(powiat)}.` : `Poprawnie: ${powiatLabel(powiat)}.`)}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function Result({
  gmina,
  voivodeship,
  powiat,
  summary,
  won,
  score,
  text,
  history,
  puzzleId,
  puzzleNumber,
}: {
  gmina: string;
  voivodeship: string;
  powiat: string;
  summary: string;
  won: boolean;
  score: ScoreBreakdown;
  text: string;
  history: HistoryEntry[];
  puzzleId: string;
  puzzleNumber: number;
}) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState("");

  async function share() {
    try {
      await navigator.clipboard.writeText(text);
      setFallback("");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setFallback(text);
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-stone-200/80 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900 sm:p-5">
      <Countdown />
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">{won ? "Odgadnięte" : "Koniec rundy"}</p>
      <h2 className="font-display text-3xl font-extrabold tracking-tight">{gmina}</h2>
      <div className="rounded-2xl bg-stone-50 px-4 py-3 dark:bg-slate-800">
        <p className="num font-display text-4xl font-extrabold tracking-tight">
          {score.total}
          <span className="ml-1 text-lg font-semibold text-stone-500 dark:text-slate-400">/ {score.max} pkt</span>
        </p>
        <ul className="mt-3 divide-y divide-stone-200 dark:divide-slate-700">
          <ScoreRow
            label={`Województwo (${attemptPhrase(score.voivodeshipSolved, score.voivodeshipTries)}${score.voivodeshipNote ? ` · ${score.voivodeshipNote}` : ""})`}
            value={score.voivodeshipFormula}
          />
          <ScoreRow
            label={`Powiat (${attemptPhrase(score.powiatSolved, score.powiatTries)}${score.powiatNote ? ` · ${score.powiatNote}` : ""})`}
            value={score.powiatFormula}
          />
          <ScoreRow
            label={`Gmina (${attemptPhrase(score.gminaSolved, score.gminaTries)})`}
            value={`${score.gmina} / ${score.gminaMax} pkt`}
          />
          <ScoreRow
            label={`Czas gry (${score.timeSeconds == null ? "—" : formatClock(score.timeSeconds)}${score.timeLabel ? ` · ${score.timeLabel}` : ""})`}
            value={`+${score.timePoints} / ${score.timeMax} pkt`}
          />
        </ul>
      </div>
      <DailyRanking puzzleId={puzzleId} puzzleNumber={puzzleNumber} score={score.total} />
      <p className="text-sm text-stone-600 dark:text-slate-300">
        województwo {voivodeship} · {powiat}
      </p>
      <p className="text-base leading-relaxed">{summary}</p>
      <pre className="overflow-x-auto rounded-2xl bg-stone-50 p-3 text-sm leading-6 dark:bg-slate-800">{text}</pre>
      <button
        type="button"
        onClick={share}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-stone-900 text-base font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
      >
        <Share2 className="h-5 w-5" />
        {copied ? "Skopiowano" : "Udostępnij wynik"}
      </button>
      {fallback && (
        <textarea readOnly value={fallback} className="h-28 w-full rounded-2xl border border-stone-200 p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
      )}
      {history.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Ostatnie dni</p>
          {history.slice(0, 7).map((entry) => (
            <p key={entry.date} className="num text-sm">
              #{entry.puzzleNumber} {entry.score} pkt {entry.rows.join(" ")}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

function DayBanner({
  archive,
  number,
  date,
  onBackToToday,
}: {
  archive: boolean;
  number: string;
  date: string;
  onBackToToday?: () => void;
}) {
  return (
    <div
      className={`rounded-2xl px-4 py-3 ${
        archive
          ? "bg-amber-100 text-amber-950 dark:bg-amber-950/50 dark:text-amber-100"
          : "bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100"
      }`}
    >
      <p className="text-sm font-semibold">
        {archive ? `Tryb Archiwum · Zagadka #${number} (${date})` : `Dzisiejsza zagadka · #${number} (${date})`}
      </p>
      {archive && onBackToToday && (
        <button type="button" onClick={onBackToToday} className="mt-2 text-sm font-semibold underline-offset-2 hover:underline">
          ← Wróć do dzisiejszej zagadki
        </button>
      )}
    </div>
  );
}

function DailyRanking({ puzzleId, puzzleNumber, score }: { puzzleId: string; puzzleNumber: number; score: number }) {
  const field = dailyField(puzzleId, puzzleNumber, score);
  const tallest = Math.max(...field.buckets.map((bucket) => bucket.count), 1);
  return (
    <section className="rounded-2xl border border-stone-200 bg-white px-4 py-4 dark:border-slate-700 dark:bg-slate-950">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-500">Twój wynik na tle innych graczy</p>
      <p className="mt-2 font-display text-2xl font-extrabold tracking-tight">Lepszy niż {field.betterThanPercent}% graczy 🏆</p>
      <p className="mt-1 text-sm leading-relaxed text-stone-600 dark:text-slate-300">
        Średni wynik dla tej zagadki: {field.averageScore} pkt · Średni czas: {formatClock(field.averageSeconds)}
      </p>
      <div className="mt-4 flex items-end gap-1.5">
        {field.buckets.map((bucket) => (
          <div key={bucket.label} className="flex min-w-0 flex-1 flex-col items-center justify-end">
            <span className={`mb-1 text-[10px] font-bold ${bucket.yours ? "text-amber-700 dark:text-amber-300" : "text-transparent"}`}>Ty</span>
            <div
              className={`w-full rounded-t-lg ${bucket.yours ? "bg-amber-400" : "bg-stone-200 dark:bg-slate-700"}`}
              style={{ height: `${Math.max(8, Math.round((bucket.count / tallest) * 72))}px` }}
            />
            <span className="num mt-1 text-center text-[10px] leading-tight text-stone-500 dark:text-slate-400">{bucket.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function ScoreRow({ label, value }: { label: string; value: string }) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-2 text-sm">
      <span className="min-w-0 text-stone-700 dark:text-slate-200">{label}</span>
      <span className="num shrink-0 font-semibold">{value}</span>
    </li>
  );
}

function attemptPhrase(solved: boolean, tries: number): string {
  if (!solved || tries < 1) return "nieodgadnięte";
  return `${tries}. próba`;
}

function useClock(state: GameState): string {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (state.finishedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state.finishedAt, state.startedAt]);

  if (state.startedAt == null) return "0:00";
  const end = state.finishedAt ?? now;
  return formatClock(Math.max(0, Math.floor((end - state.startedAt) / 1000)));
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="num rounded-full border border-stone-200 bg-white px-3 py-1 text-sm font-semibold shadow-sm dark:border-slate-700 dark:bg-slate-900">
      {children}
    </span>
  );
}

function GuessStack({ children }: { children: React.ReactNode }) {
  return <ul className="space-y-2">{children}</ul>;
}

function HeatGuess({
  title,
  distance,
  direction,
  correct,
  neighbor,
  spanKm,
}: {
  title: string;
  distance: number;
  direction: string;
  correct: boolean;
  neighbor: boolean;
  spanKm: number;
}) {
  const percent = correct ? 100 : closenessPercent(distance, neighbor, spanKm);
  const detail = correct
    ? "Trafione"
    : neighbor
      ? `${formatDistance(distance, direction)} (Gorąco! Sąsiadujesz z celem)`
      : `${formatDistance(distance, direction)} · ${heatWord(percent)}`;
  return (
    <li className={`rounded-2xl px-3 py-3 ${correct ? "bg-emerald-50 dark:bg-emerald-950/40" : "bg-stone-50 dark:bg-slate-800"}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-semibold">{title}</p>
        <p className="num text-sm font-semibold">{percent}%</p>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-stone-200 dark:bg-slate-700">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${percent}%`, background: correct ? "#15803d" : heatFill(percent) }}
        />
      </div>
      <p className="num mt-2 text-sm font-medium text-stone-700 dark:text-slate-200">
        {correct ? "Trafione" : `${percent}% blisko celu${percent >= 68 ? " 🔥" : ""}`}
      </p>
      {!correct && <p className="num mt-1 text-sm text-stone-600 dark:text-slate-300">{detail}</p>}
    </li>
  );
}

function optionClass(revealed: boolean, correct: boolean, tried: boolean): string {
  if (revealed && correct) return "border-emerald-600 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100";
  if (tried) return "border-amber-400 bg-amber-50 text-stone-800 dark:bg-amber-950/30 dark:text-amber-50";
  return "border-stone-200 bg-stone-50 hover:border-stone-400 dark:border-slate-700 dark:bg-slate-800";
}

function attemptLabel(state: { stage: 1 | 2 | 3 | "done"; voivodeshipGuesses: unknown[]; powiatGuesses: unknown[]; gminaGuesses: unknown[] }): string {
  if (state.stage === 1) return `${state.voivodeshipGuesses.length}/${ATTEMPT_LIMITS.voivodeship}`;
  if (state.stage === 2) return `${state.powiatGuesses.length}/${ATTEMPT_LIMITS.powiat}`;
  if (state.stage === 3) return `${state.gminaGuesses.length}/${ATTEMPT_LIMITS.gmina}`;
  return "";
}

function Countdown() {
  const [label, setLabel] = useState(() => clock(secondsUntilWarsawMidnight()));

  useEffect(() => {
    const timer = window.setInterval(() => setLabel(clock(secondsUntilWarsawMidnight())), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="rounded-2xl bg-stone-900 px-4 py-3 text-center text-white dark:bg-slate-100 dark:text-slate-900">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/70 dark:text-slate-500">Następna Gminozgadka za</p>
      <p className="num mt-1 font-display text-3xl font-extrabold tracking-tight">{label}</p>
    </div>
  );
}

function clock(total: number): string {
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

