import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import {
  advance,
  attemptCount,
  createGame,
  revealStage,
  guessGmina,
  guessPowiat,
  guessVoivodeship,
  isWin,
  loadDayGame,
  resultRows,
  scoreGame,
  type GameState,
} from "../lib/game";
import { warsawDate } from "../lib/daily";
import { recordPassport } from "../lib/passport";
import { dateFromDayKey, isDaySettled, isGameStorageKey, loadHistory, loadStreak, rememberDay, saveDay, settleStreak, subscribeProgress, type HistoryEntry, type Streak } from "../lib/storage";
import { trackEvent } from "../utils/analytics";

export function useGame(mode: "daily" | "archive" | "test", puzzleId?: string, date?: string) {
  const [state, setState] = useState<GameState>(() => (mode === "test" ? createGame("test", puzzleId) : loadDayGame(date ?? warsawDate())));
  const [streak, setStreak] = useState<Streak>(() => loadStreak());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());

  useEffect(() => {
    if (mode !== "daily" || state.stage === "done" || attemptCount(state) > 0) return;
    const key = `gz-started-${state.date}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* Jedno odświeżenie więcej nie jest warte błędu w trybie prywatnym. */
    }
    trackEvent("game_started", { day: state.puzzleNumber });
  }, [mode, state.date, state.puzzleNumber, state.stage, state.voivodeshipGuesses.length, state.powiatGuesses.length, state.gminaGuesses.length]);

  useEffect(() => {
    if (state.mode === "test") return;
    saveDay(state.date, state);
  }, [state]);

  useLayoutEffect(() => {
    if (state.stage !== "done" || state.mode === "test") return;
    const entry: HistoryEntry = {
      date: state.date,
      puzzleNumber: state.sessionDayNumber || state.puzzleNumber,
      won: isWin(state),
      score: scoreGame(state).total,
      rows: resultRows(state),
    };
    const alreadyRecorded = loadHistory().some((item) => item.date === state.date);
    if (state.mode === "daily") {
      const alreadySettled = isDaySettled(state.date, state.puzzleId);
      if (alreadySettled) {
        recordPassport(state);
        setStreak(loadStreak());
        setHistory(loadHistory());
        return;
      }
      setHistory(rememberDay(entry));
      setStreak(settleStreak(state.date, state.puzzleId, isWin(state)));
    } else {
      setHistory(rememberDay(entry));
    }
    recordPassport(state);
    if (!alreadyRecorded) {
      trackEvent("game_completed", { mode: state.mode, score: entry.score, won: entry.won ? 1 : 0, stage: "done" });
    }
  }, [state]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (!isGameStorageKey(event.key)) return;
      setStreak(loadStreak());
      setHistory(loadHistory());
      const date = dateFromDayKey(event.key);
      if (!date) return;
      setState((current) => {
        if (current.mode === "test" || current.date !== date || current.stage === "done") return current;
        const saved = loadDayGame(date);
        if (saved.stage !== "done" || saved.puzzleId !== current.puzzleId) return current;
        return saved;
      });
    }

    function onReturn() {
      if (document.visibilityState === "hidden") return;
      setStreak(loadStreak());
      setHistory(loadHistory());
      setState((current) => {
        if (current.mode !== "daily") return current;
        const today = warsawDate();
        if (today === current.date || attemptCount(current) > 0) return current;
        return loadDayGame(today);
      });
    }

    const unsubscribe = subscribeProgress(() => {
      setStreak(loadStreak());
      setHistory(loadHistory());
    });
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      unsubscribe();
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, []);

  return {
    state,
    streak,
    history,
    guessVoivodeship: (id: string) => setState((current) => guessVoivodeship(current, id)),
    guessPowiat: (id: string) => setState((current) => guessPowiat(current, id)),
    guessGmina: (name: string) => setState((current) => guessGmina(current, name)),
    advance: useCallback(() => setState((current) => advance(current)), []),
    revealStage: useCallback(() => setState((current) => revealStage(current)), []),
    reloadToday: useCallback(() => {
      setState(loadDayGame(warsawDate()));
      setStreak(loadStreak());
      setHistory(loadHistory());
    }, []),
  };
}
