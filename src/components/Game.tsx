import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bell, Share2 } from "lucide-react";
import { POWIAT_MAPS } from "../data/powiatPaths";
import { gminasFor, puzzleGmina } from "../data/gus";
import { POWIAT_BY_ID, powiatLabel, powiatyIn } from "../data/powiaty";
import { VOIVODESHIPS, VOIVODESHIP_BY_ID } from "../data/wojewodztwa";
import { puzzleById } from "../data/zagadki";
import { dedupePersonFacts, enrichmentFor, personIdentity, personNameKey, type Enrichment } from "../data/enrichment";
import { wikiForPuzzle, type WikiEntry } from "../data/wiki";
import { useGame } from "../hooks/useGame";
import { trackEvent } from "../utils/analytics";
import { addDays, formatPuzzleNumber, polishDate, puzzleNumberFor, secondsUntilWarsawMidnight, warsawDate } from "../lib/daily";
import { ATTEMPT_LIMITS, attemptCount, formatClock, isWin, revealedHintCount, scoreGame, sessionDay, shareHost, shareText, type GameState, type ScoreBreakdown } from "../lib/game";
import { dailyField } from "../lib/ranking";
import { closenessPercent, formatDistance, GMINA_SPAN_KM, heatFill, heatWord, POWIAT_SPAN_KM, TARGET_FILL, VOIVODESHIP_SPAN_KM } from "../lib/geo";
import type { HistoryEntry } from "../lib/storage";
import { ComboBox } from "./ComboBox";
import { ReportButton, useFeedback } from "./Feedback";
import { GminaStamp, LocalitySign, PlaceOnMap, StageFunnel } from "./cartography";
import { GminaMap } from "./GminaMap";
import { PolandMap } from "./PolandMap";
import { PowiatMap } from "./PowiatMap";
import { PolandCompare } from "./PolandCompare";
import { ProfileCard } from "./ProfileCard";

interface GameProps {
  mode: "daily" | "archive" | "test";
  puzzleId?: string;
  date?: string;
  onBackToToday?: () => void;
}

export function Game({ mode, puzzleId, date, onBackToToday }: GameProps) {
  const game = useGame(mode, puzzleId, date);
  const { setReport } = useFeedback();
  const puzzle = puzzleById(game.state.puzzleId);
  const voivodeship = VOIVODESHIP_BY_ID[puzzle.voivodeshipId];
  const powiat = POWIAT_BY_ID[puzzle.powiatId];
  const { state } = game;
  const score = scoreGame(state);
  const clock = useClock(state);
  const revealVoivodeship = state.voivodeshipSolved || state.review || state.stage !== 1;
  const revealed = revealedHintCount(state);
  const [hintToast, setHintToast] = useState(false);
  const [armedVoivodeship, setArmedVoivodeship] = useState<string | null>(null);
  const [armedPowiat, setArmedPowiat] = useState<string | null>(null);
  const [armedGmina, setArmedGmina] = useState<string | null>(null);
  const seenHints = useRef(revealed);

  useEffect(() => {
    seenHints.current = revealed;
    setHintToast(false);
    setArmedVoivodeship(null);
    setArmedPowiat(null);
    setArmedGmina(null);
  }, [state.puzzleId]);

  useEffect(() => {
    if (armedVoivodeship && state.voivodeshipGuesses.some((guess) => guess.id === armedVoivodeship)) setArmedVoivodeship(null);
  }, [armedVoivodeship, state.voivodeshipGuesses]);

  useEffect(() => {
    if (armedPowiat && state.powiatGuesses.some((guess) => guess.id === armedPowiat)) setArmedPowiat(null);
  }, [armedPowiat, state.powiatGuesses]);

  useEffect(() => {
    if (armedGmina && state.gminaGuesses.some((guess) => guess.id === armedGmina)) setArmedGmina(null);
  }, [armedGmina, state.gminaGuesses]);

  useEffect(() => {
    const number = formatPuzzleNumber(state.puzzleNumber);
    const when = polishDate(state.date);
    const stageName = state.stage === 1 ? "województwo" : state.stage === 2 ? "powiat" : "gmina";
    if (state.stage === "done") {
      const teryt = wikiForPuzzle(state.puzzleId)?.teryt;
      setReport({
        label: `Dotyczy: zagadka #${number} (${when})${teryt ? ` · TERYT ${teryt}` : ""}`,
        zagadka: `#${number} (${when})${teryt ? `, TERYT ${teryt}` : ""}, gmina ${puzzle.gmina}`,
      });
    } else {
      setReport({
        label: `Dotyczy: zagadka #${number} (${when}) · etap ${stageName}`,
        zagadka: `#${number} (${when}), etap ${stageName}`,
      });
    }
    return () => setReport({ label: "Dotyczy: aplikacja, bez otwartej zagadki", zagadka: "brak aktywnej zagadki" });
  }, [puzzle.gmina, setReport, state.date, state.puzzleId, state.puzzleNumber, state.stage]);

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
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Enter" || event.repeat) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
      if (document.querySelector("[role='dialog']")) return;
      if (state.review || state.stage === "done") return;
      const armed = state.stage === 1 ? armedVoivodeship : state.stage === 2 ? armedPowiat : armedGmina;
      if (!armed) return;
      event.preventDefault();
      if (state.stage === 1) game.guessVoivodeship(armed);
      else if (state.stage === 2) game.guessPowiat(armed);
      else game.guessGmina(armed);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [armedGmina, armedPowiat, armedVoivodeship, game, state.review, state.stage]);

  useEffect(() => {
    if (!state.review || (state.stage !== 1 && state.stage !== 2)) return;
    const timer = window.setTimeout(() => game.advance(), 1100);
    return () => window.clearTimeout(timer);
  }, [state.review, state.stage, game.advance]);

  const boardRef = useRef<HTMLDivElement>(null);
  const [shake, setShake] = useState<{ token: number; id: string } | null>(null);
  const guessCounts = useRef({ v: state.voivodeshipGuesses.length, p: state.powiatGuesses.length, g: state.gminaGuesses.length });
  const celebrate = useRef(!state.gminaSolved);

  useEffect(() => {
    const next = { v: state.voivodeshipGuesses.length, p: state.powiatGuesses.length, g: state.gminaGuesses.length };
    const prev = guessCounts.current;
    if (next.v > prev.v && !state.voivodeshipGuesses[next.v - 1]?.correct) {
      setShake({ token: next.v + next.p + next.g, id: "voivodeship" });
    } else if (next.p > prev.p && !state.powiatGuesses[next.p - 1]?.correct) {
      setShake({ token: next.v + next.p + next.g, id: "powiat" });
    } else if (next.g > prev.g && !state.gminaGuesses[next.g - 1]?.correct) {
      setShake({ token: next.v + next.p + next.g, id: state.gminaGuesses[next.g - 1].id });
    }
    guessCounts.current = next;
  }, [state.voivodeshipGuesses, state.powiatGuesses, state.gminaGuesses, puzzle.gmina]);

  useLayoutEffect(() => {
    celebrate.current = !state.gminaSolved;
    guessCounts.current = { v: state.voivodeshipGuesses.length, p: state.powiatGuesses.length, g: state.gminaGuesses.length };
  }, [state.puzzleId]);

  useEffect(() => {
    if (!state.gminaSolved || !celebrate.current) return;
    celebrate.current = false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    void import("canvas-confetti").then(({ default: confetti }) => {
      const burst = (colors: string[]) =>
        confetti({
          particleCount: 46,
          spread: 66,
          startVelocity: 32,
          ticks: 80,
          scalar: 0.85,
          origin: { y: 0.62 },
          colors,
          disableForReducedMotion: true,
        });
      burst(["#ffffff", "#e11d2e"]);
      window.setTimeout(() => burst(["#ffffff", "#006837"]), 140);
    });
  }, [state.gminaSolved, state.puzzleId]);

  useEffect(() => {
    if (!shake) return;
    const node = boardRef.current?.querySelector<HTMLElement>(`[data-shake="${CSS.escape(shake.id)}"]`);
    if (!node) return;
    node.classList.remove("shake");
    void node.offsetWidth;
    node.classList.add("shake");
  }, [shake]);

  return (
    <div className="space-y-4">
      {state.mode !== "test" && (
        <DayBanner
          archive={state.mode === "archive" || (state.mode === "daily" && state.date !== warsawDate() && attemptCount(state) === 0)}
          held={state.mode === "daily" && state.date !== warsawDate() && attemptCount(state) > 0}
          number={formatPuzzleNumber(state.puzzleNumber)}
          date={polishDate(state.date)}
          onBackToToday={state.mode === "archive" || attemptCount(state) === 0 ? onBackToToday : undefined}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {state.mode === "test" && <Badge>Runda testowa</Badge>}
        <Badge>Seria {game.streak.count}</Badge>
        <Badge>Punkty {score.total}</Badge>
        {state.stage !== "done" && <Badge>{clock}</Badge>}
        {state.stage !== "done" && <Badge>{attemptLabel(state)}</Badge>}
      </div>

      <StageFunnel
        stage={state.stage}
        review={state.review}
        voivodeshipSolved={state.voivodeshipSolved}
        powiatSolved={state.powiatSolved}
        gminaSolved={state.gminaSolved}
        voivodeshipName={voivodeship.name}
        powiatName={powiatLabel(powiat)}
        gminaName={state.gminaSolved || state.stage === "done" ? puzzle.gmina : "Gmina"}
      />

      {hintToast && (
        <p className="trop-in rounded-md bg-amber-400 px-3 py-1 text-center text-sm font-semibold text-amber-950">
          Nowy trop odblokowany!
        </p>
      )}

      {state.stage === "done" ? (
        <>
        <ProfileCard puzzle={puzzle} revealed={revealed} justUnlocked={hintToast} />
        <Result
          gmina={puzzle.gmina}
          voivodeship={voivodeship.name}
          voivodeshipId={puzzle.voivodeshipId}
          lat={puzzle.lat}
          lng={puzzle.lng}
          date={polishDate(state.date)}
          powiat={powiatLabel(powiat)}
          summary={puzzle.summary}
          wiki={wikiForPuzzle(puzzle.id)}
          enrichment={enrichmentFor(puzzle.id)}
          population={puzzle.population}
          revealed={revealed}
          won={isWin(state)}
          score={score}
          text={shareText(state, game.streak.count)}
          history={mode === "test" ? [] : game.history}
          puzzleId={state.puzzleId}
          puzzleNumber={state.puzzleNumber}
          mode={state.mode}
          puzzleDate={state.date}
          sessionDayNumber={sessionDay(state)}
          onPlayNext={game.reloadToday}
        />
        </>
      ) : (
        <div className="space-y-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0">
        <div className="lg:sticky lg:top-4 lg:col-span-5 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
          <ProfileCard puzzle={puzzle} revealed={revealed} justUnlocked={hintToast} />
        </div>
        <section ref={boardRef} className="sheet p-4 sm:p-5 lg:col-span-7">
          <h2 className="font-display text-xl font-bold tracking-tight">
            {state.stage === 1 && "Zgadnij województwo"}
            {state.stage === 2 && "Zgadnij powiat"}
            {state.stage === 3 && "Zgadnij gminę"}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-stone-600 dark:text-slate-300">
            {state.stage === 1 && "Wybierz województwo na mapie albo z listy, potem potwierdź strzał. Punktowanych prób jest pięć. Im bliżej celu, tym bardziej zielony kolor."}
            {state.stage === 2 && "Wybierz powiat na mapie albo z listy, potem potwierdź strzał. Punktowanych prób jest pięć. Im bliżej celu, tym bardziej zielony kolor."}
            {state.stage === 3 && "Wybierz gminę na mapie powiatu albo z listy, potem potwierdź strzał. Punktowanych prób jest pięć. Im bliżej celu, tym bardziej zielony kolor."}
          </p>

          {revealVoivodeship && state.stage !== 1 && (
            <div className="mt-3">
              <LocalitySign
                mini
                name={state.stage === 3 || state.powiatSolved ? powiatLabel(powiat) : voivodeship.name}
                detail={state.stage === 3 ? `${powiatLabel(powiat)} · woj. ${voivodeship.name}` : undefined}
              />
            </div>
          )}

          <div className="mt-4 space-y-4">
            {state.stage === 1 && (
              <>
                {state.voivodeshipGuesses.length >= ATTEMPT_LIMITS.voivodeship && !state.voivodeshipSolved && !state.review && (
                  <LimitBanner onReveal={game.revealStage} />
                )}
                <div data-shake="voivodeship">
                  <PolandMap
                  guesses={state.voivodeshipGuesses}
                  targetId={puzzle.voivodeshipId}
                  revealTarget={state.review}
                  disabled={state.review}
                  pendingId={armedVoivodeship}
                  onPending={setArmedVoivodeship}
                  onSelect={game.guessVoivodeship}
                />
                </div>
                <ComboBox
                  label="Albo wyszukaj"
                  placeholder="Nazwa województwa"
                  disabled={state.review}
                  disabledIds={state.voivodeshipGuesses.map((guess) => guess.id)}
                  options={VOIVODESHIPS.map((item) => ({ id: item.id, label: item.name })).sort((a, b) =>
                    a.label.localeCompare(b.label, "pl"),
                  )}
                  onSelect={setArmedVoivodeship}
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
                {state.powiatGuesses.length >= ATTEMPT_LIMITS.powiat && !state.powiatSolved && !state.review && (
                  <LimitBanner onReveal={game.revealStage} />
                )}
                <div data-shake="powiat">
                  <PowiatMap
                  voivodeshipId={puzzle.voivodeshipId}
                  targetId={puzzle.powiatId}
                  guesses={state.powiatGuesses}
                  revealTarget={state.review}
                  disabled={state.review}
                  pendingId={armedPowiat}
                  onPending={setArmedPowiat}
                  onSelect={game.guessPowiat}
                />
                </div>
                <ComboBox
                  label="Albo wyszukaj"
                  placeholder="Szukaj powiatu"
                  disabled={state.review}
                  disabledIds={state.powiatGuesses.map((guess) => guess.id)}
                  options={powiatyIn(puzzle.voivodeshipId).map((item) => ({ id: item.id, label: powiatLabel(item) }))}
                  onSelect={setArmedPowiat}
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
              <>
                {state.gminaGuesses.length >= ATTEMPT_LIMITS.gmina && !state.gminaSolved && (
                  <LimitBanner onReveal={game.revealStage} />
                )}
                <GminaMap
                  powiatId={puzzle.powiatId}
                  voivodeshipId={puzzle.voivodeshipId}
                  targetId={puzzleGmina(puzzle)?.bdlId ?? ""}
                  guesses={state.gminaGuesses}
                  revealTarget={false}
                  disabled={false}
                  pendingId={armedGmina}
                  onPending={setArmedGmina}
                  onSelect={game.guessGmina}
                />
                <GuessStack>
                  {state.gminaGuesses.map((guess) => {
                    const gmina = gminasFor(puzzle).find((item) => item.bdlId === guess.id);
                    return (
                      <HeatGuess
                        key={guess.id}
                        title={gmina?.name ?? "Gmina"}
                        distance={guess.distance}
                        direction={guess.direction}
                        correct={guess.correct}
                        neighbor={false}
                        spanKm={GMINA_SPAN_KM}
                      />
                    );
                  })}
                </GuessStack>
              </>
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
        </div>
      )}
    </div>
  );
}

function Result({
  gmina,
  voivodeship,
  voivodeshipId,
  lat,
  lng,
  date,
  powiat,
  summary,
  wiki,
  enrichment,
  population,
  revealed,
  won,
  score,
  text,
  history,
  puzzleId,
  puzzleNumber,
  mode,
  puzzleDate,
  sessionDayNumber,
  onPlayNext,
}: {
  gmina: string;
  voivodeship: string;
  voivodeshipId: string;
  lat: number;
  lng: number;
  date: string;
  powiat: string;
  summary: string;
  wiki: WikiEntry | null;
  enrichment: Enrichment | null;
  population: number;
  revealed: number;
  won: boolean;
  score: ScoreBreakdown;
  text: string;
  history: HistoryEntry[];
  puzzleId: string;
  puzzleNumber: number;
  mode: GameState["mode"];
  puzzleDate: string;
  sessionDayNumber: number;
  onPlayNext: () => void;
}) {
  const [now, setNow] = useState(() => new Date());
  const [nextPuzzle] = useState(() =>
    mode === "daily" && puzzleDate === warsawDate() ? { date: puzzleDate, number: puzzleNumber } : null,
  );
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState("");
  const currentDay = puzzleNumberFor(warsawDate(now));
  const rolledOver = mode === "daily" && currentDay > sessionDayNumber;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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
    <section className="sheet flex flex-col gap-4 p-4 sm:p-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
      <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-4">
        <p className="order-2 text-xs font-medium text-stone-500 lg:order-none">{won ? "Odgadnięte" : "Koniec rundy"}</p>
        <div className="relative order-3 lg:order-none">
          <div className="mx-auto flex w-full max-w-sm flex-col items-center lg:mx-0 lg:max-w-none lg:items-stretch">
            <LocalitySign name={gmina} detail={`${powiat} · woj. ${voivodeship}`} />
            <span className="h-3 w-2 rounded-b-sm bg-stone-500 dark:bg-slate-400" aria-hidden="true" />
          </div>
          {won && <GminaStamp name={gmina} date={date} />}
        </div>
        <div className="order-5 rounded-lg bg-stone-50 px-4 py-3 dark:bg-slate-800 lg:order-none">
          <p className="num font-display text-4xl font-extrabold tracking-tight">
            {score.total}
            <span className="ml-1 text-lg font-semibold text-stone-500 dark:text-slate-400">/ {score.max} pkt</span>
          </p>
          <ul className="mt-3 divide-y divide-stone-200 dark:divide-slate-700">
            <ScoreRow
              label={`Województwo (${attemptPhrase(score.voivodeshipSolved, score.voivodeshipTries, ATTEMPT_LIMITS.voivodeship)})`}
              value={`${score.voivodeship} / ${score.voivodeshipMax} pkt`}
            />
            <ScoreRow
              label={`Powiat (${attemptPhrase(score.powiatSolved, score.powiatTries, ATTEMPT_LIMITS.powiat)})`}
              value={`${score.powiat} / ${score.powiatMax} pkt`}
            />
            <ScoreRow
              label={`Gmina (${attemptPhrase(score.gminaSolved, score.gminaTries, ATTEMPT_LIMITS.gmina)})`}
              value={`${score.gmina} / ${score.gminaMax} pkt`}
            />
            <ScoreRow
              label={`Czas gry (${score.timeSeconds == null ? "-" : formatClock(score.timeSeconds)}${score.timeLabel ? ` · ${score.timeLabel}` : ""})`}
              value={`+${score.timePoints} / ${score.timeMax} pkt`}
            />
          </ul>
        </div>
        <p className="order-7 text-sm text-stone-600 dark:text-slate-300 lg:order-none">
          województwo {voivodeship} · {powiat}
        </p>
        <div className="order-4 lg:order-none">
          <PlaceOnMap voivodeshipId={voivodeshipId} lat={lat} lng={lng} label={`${gmina}, ${voivodeship}`} />
        </div>
        {(rolledOver || nextPuzzle) && (
          <div className="order-1 lg:order-none">
            {rolledOver ? (
              <RolloverNotice sessionDayNumber={sessionDayNumber} currentDayNumber={currentDay} onPlay={onPlayNext} />
            ) : (
              nextPuzzle && <NextPuzzle puzzleDate={nextPuzzle.date} puzzleNumber={nextPuzzle.number} onPlay={onPlayNext} />
            )}
          </div>
        )}
        <div className="order-11 flex justify-center lg:order-none lg:justify-start">
          <ReportButton />
        </div>
        <div className="order-12 space-y-4 lg:order-none">
          <pre className="overflow-x-auto rounded-lg bg-stone-50 p-3 text-sm leading-6 dark:bg-slate-800">{text}</pre>
          <button
            type="button"
            onClick={() => {
              trackEvent("result_shared", { day: puzzleNumber, score: score.total });
              void share();
            }}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-stone-900 text-base font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
          >
            <Share2 className="h-5 w-5" />
            {copied ? "Skopiowano" : "Udostępnij wynik"}
          </button>
          {fallback && (
            <textarea readOnly value={fallback} className="h-28 w-full rounded-lg border border-stone-200 p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
          )}
          {history.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-stone-500">Ostatnie dni</p>
              {history.slice(0, 7).map((entry) => (
                <p key={entry.date} className="num text-sm">
                  #{entry.puzzleNumber} {entry.score} pkt {entry.rows.join(" ")}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:gap-4">
        <div className="order-6 lg:order-none">
          <DailyRanking puzzleId={puzzleId} puzzleNumber={puzzleNumber} score={score.total} />
        </div>
        <div className="order-10 lg:order-none">
          <PolandCompare population={population} teryt={enrichment?.teryt} />
        </div>
        <p className="order-8 text-base leading-relaxed lg:order-none">{summary.replace(/[—–]/g, "-")}</p>
        {(wiki || enrichment) && (
          <div className="order-9 lg:order-none">
            <Compendium wiki={wiki} enrichment={enrichment} revealed={revealed} />
          </div>
        )}
      </div>
    </section>
  );
}

function Compendium({ wiki, enrichment, revealed }: { wiki: WikiEntry | null; enrichment: Enrichment | null; revealed: number }) {
  const played = dedupePersonFacts(enrichment?.hints ?? []);
  const known = new Set(played.map((line) => personNameKey(line)).filter((key): key is string => Boolean(key)));
  const extras = dedupePersonFacts(enrichment?.extras ?? []).filter((line) => {
    const key = personNameKey(line);
    return !played.includes(line) && !(key && known.has(key));
  });
  const missed = [...played.slice(revealed), ...extras];
  const seenPeople = new Set<string>();
  const people = (wiki?.people ?? []).filter((person) => {
    const key = personIdentity(person.name);
    if (!key || seenPeople.has(key)) return false;
    seenPeople.add(key);
    if (known.has(key) || missed.some((line) => personNameKey(line) === key || line.includes(person.name))) return false;
    return true;
  });
  return (
    <section className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/80">
      <h3 className="text-sm font-semibold">Kompendium wiedzy</h3>
      {wiki && <p className="text-sm leading-relaxed">{wiki.extract.replace(/[—–]/g, "-")}</p>}
      {missed.length > 0 && (
        <ul className="space-y-1 text-sm leading-relaxed">
          {missed.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {people.length > 0 && (
        <ul className="space-y-1 text-sm">
          {people.map((person) => (
            <li key={personIdentity(person.name) || person.name}>
              <span className="font-semibold">{person.name}</span>
              {person.description ? ` · ${person.description.replace(/[—–]/g, "-")}` : ""}
            </li>
          ))}
        </ul>
      )}
      {wiki && (
        <a
          href={wiki.page}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex text-sm font-semibold text-[#006837] underline-offset-2 hover:underline dark:text-emerald-300"
        >
          Czytaj pełny artykuł na Wikipedii ↗
        </a>
      )}
      {enrichment && enrichment.sources.length > 0 && (
        <p className="text-xs leading-relaxed text-stone-500 dark:text-slate-400">Źródła danych: {enrichment.sources.join(" · ")}</p>
      )}
    </section>
  );
}

function DayBanner({
  archive,
  held,
  number,
  date,
  onBackToToday,
}: {
  archive: boolean;
  held: boolean;
  number: string;
  date: string;
  onBackToToday?: () => void;
}) {
  return (
    <div
      className={`rounded-lg border px-4 py-3 ${
        archive
          ? "border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
          : "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
      }`}
    >
      <p className="text-sm font-semibold">
        {archive
          ? `Tryb Archiwum · Zagadka #${number} (${date})`
          : held
            ? `Zagadka #${number} (${date})`
            : `Dzisiejsza zagadka · #${number} (${date})`}
      </p>
      {archive && onBackToToday && (
        <button type="button" onClick={onBackToToday} className="mt-2 text-sm font-semibold underline-offset-2 hover:underline">
          ← Wróć do dzisiejszej zagadki
        </button>
      )}
    </div>
  );
}

function RolloverNotice({
  sessionDayNumber,
  currentDayNumber,
  onPlay,
}: {
  sessionDayNumber: number;
  currentDayNumber: number;
  onPlay: () => void;
}) {
  return (
    <section className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">
      <p className="text-sm font-semibold leading-relaxed">
        Zakończyłeś zagadkę z Dnia {sessionDayNumber}. Nowa zagadka na Dzień {currentDayNumber} jest już dostępna!
      </p>
      <button
        type="button"
        onClick={onPlay}
        className="mt-3 flex min-h-11 w-full items-center justify-center rounded-lg border border-[#006837] bg-[#006837] px-3 text-sm font-semibold leading-snug text-white"
      >
        Przejdź do dzisiejszej zagadki (Dzień {currentDayNumber})
      </button>
    </section>
  );
}

function DailyRanking({ puzzleId, puzzleNumber, score }: { puzzleId: string; puzzleNumber: number; score: number }) {
  const field = dailyField(puzzleId, puzzleNumber, score);
  const tallest = Math.max(...field.buckets.map((bucket) => bucket.count), 1);
  return (
    <section className="rounded-lg border border-stone-200 bg-white px-4 py-4 dark:border-slate-700 dark:bg-slate-950">
      <p className="text-xs font-medium text-stone-500">Wynik na tle innych graczy</p>
      <p className="mt-2 font-display text-2xl font-extrabold tracking-tight">Lepszy niż {field.betterThanPercent}% graczy</p>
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

function attemptPhrase(solved: boolean, tries: number, limit: number): string {
  if (solved && tries > limit) return "odgadnięte po limicie prób";
  if (!solved && limit > 2) return "odsłonięte";
  if (!solved || tries < 1) return "nieodgadnięte";
  return `${tries}. próba`;
}

function LimitBanner({ onReveal }: { onReveal: () => void }) {
  return (
    <div className="rounded-lg border border-amber-500 bg-amber-100 px-3 py-3 text-amber-950 dark:border-amber-500 dark:bg-amber-950/80 dark:text-amber-50" role="status">
      <p className="text-sm font-bold">Wykorzystałeś wszystkie 5 punktowanych szans!</p>
      <p className="mt-1 text-sm leading-relaxed">
        Za ten etap otrzymasz 0 pkt, ale możesz zgadywać dalej dla samej satysfakcji lub od razu odsłonić poprawną odpowiedź.
      </p>
      <button
        type="button"
        onClick={onReveal}
        className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-amber-950 px-3 text-sm font-semibold text-amber-50 dark:bg-amber-200 dark:text-amber-950"
      >
        Pokaż odpowiedź i przejdź dalej
      </button>
    </div>
  );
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
    <span className="num rounded-md border border-stone-300 bg-white px-3 py-1 text-sm font-semibold dark:border-slate-600 dark:bg-slate-900">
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
      ? `${formatDistance(distance, direction)} · Sąsiadujesz z celem`
      : `${formatDistance(distance, direction)} · ${heatWord(percent)}`;
  return (
    <li className={`rounded-lg px-3 py-3 ${correct ? "bg-emerald-50 dark:bg-emerald-950/40" : "bg-stone-50 dark:bg-slate-800"}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-semibold">{title}</p>
        <p className="num text-sm font-semibold">{percent}%</p>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-stone-200 dark:bg-slate-700">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${percent}%`, background: correct ? TARGET_FILL : heatFill(percent) }}
        />
      </div>
      <p className="num mt-2 text-sm font-medium text-stone-700 dark:text-slate-200">
        {correct ? "Trafione" : `${percent}% blisko celu`}
      </p>
      {!correct && <p className="num mt-1 text-sm text-stone-600 dark:text-slate-300">{detail}</p>}
    </li>
  );
}

function attemptLabel(state: { stage: 1 | 2 | 3 | "done"; review: boolean; voivodeshipGuesses: unknown[]; powiatGuesses: unknown[]; gminaGuesses: unknown[] }): string {
  if (state.stage === 1) return attemptCounter(state.voivodeshipGuesses.length, ATTEMPT_LIMITS.voivodeship, state.review);
  if (state.stage === 2) return attemptCounter(state.powiatGuesses.length, ATTEMPT_LIMITS.powiat, state.review);
  if (state.stage === 3) return attemptCounter(state.gminaGuesses.length, ATTEMPT_LIMITS.gmina, false);
  return "";
}

function attemptCounter(count: number, limit: number, reviewing: boolean): string {
  const current = reviewing ? Math.max(count, 1) : count + 1;
  return `Próba ${current} z ${limit}`;
}

function NextPuzzle({ puzzleDate, puzzleNumber, onPlay }: { puzzleDate: string; puzzleNumber: number; onPlay: () => void }) {
  const [now, setNow] = useState(() => new Date());
  const [saved, setSaved] = useState(false);
  const nextNumber = formatPuzzleNumber(puzzleNumber + 1);
  const ready = warsawDate(now) !== puzzleDate;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 3000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  function remind() {
    const day = addDays(puzzleDate, 1);
    const title = `Gminozgadka · Dzień #${nextNumber}`;
    const host = shareHost();
    const description = `Utrzymaj serię w Gminozgadce. Nowa zagadka czeka: https://${host}`;
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Gminozgadka//PL",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:gminozgadka-${nextNumber}@${host}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsStamp(day, 9, 0)}`,
      `DTEND:${icsStamp(day, 9, 15)}`,
      `SUMMARY:${icsText(title)}`,
      `DESCRIPTION:${icsText(description)}`,
      `URL:https://${host}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "gminozgadka-przypomnienie.ics";
    link.click();
    URL.revokeObjectURL(url);
    setSaved(true);
  }

  return (
    <section className="rounded-lg border border-stone-300 bg-white/80 px-3 py-3 text-center dark:border-slate-600 dark:bg-slate-950/50">
      {ready ? (
        <button
          type="button"
          onClick={onPlay}
          className="flex min-h-11 w-full items-center justify-center rounded-lg bg-[#006837] px-3 text-sm font-semibold leading-snug text-white"
        >
          Nowa zagadka jest już dostępna! Zagraj teraz
        </button>
      ) : (
        <>
          <p className="text-xs font-semibold text-stone-600 dark:text-slate-300">Następna zagadka (Dzień #{nextNumber}) za:</p>
          <p className="num mt-1 font-display text-3xl font-extrabold tracking-tight">{clock(secondsUntilWarsawMidnight(now))}</p>
        </>
      )}
      <button
        type="button"
        onClick={remind}
        className="mx-auto mt-3 inline-flex max-w-full items-center justify-center gap-1.5 rounded-md border border-neutral-300/80 bg-black/[0.03] px-3 py-1.5 text-xs text-neutral-500 transition-colors hover:border-neutral-400 hover:text-neutral-800 dark:border-neutral-700 dark:bg-white/[0.04] dark:text-neutral-400 dark:hover:border-neutral-500 dark:hover:text-neutral-200"
      >
        <Bell className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {saved ? "Gotowe! Zapisano przypomnienie ✓" : "Dodaj przypomnienie do kalendarza"}
      </button>
    </section>
  );
}

function icsStamp(isoDate: string, hours: number, minutes: number): string {
  const [year, month, day] = isoDate.split("-");
  return `${year}${month}${day}T${String(hours).padStart(2, "0")}${String(minutes).padStart(2, "0")}00`;
}

function icsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function clock(total: number): string {
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

