import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import {
  advance,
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
import { loadHistory, loadStreak, rememberDay, saveDay, settleStreak, type HistoryEntry, type Streak } from "../lib/storage";

export function useGame(mode: "daily" | "archive" | "test", puzzleId?: string, date?: string) {
  const [state, setState] = useState<GameState>(() => (mode === "test" ? createGame("test", puzzleId) : loadDayGame(date ?? warsawDate())));
  const [streak, setStreak] = useState<Streak>(() => loadStreak());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());

  useEffect(() => {
    if (state.mode === "test") return;
    saveDay(state.date, state);
  }, [state]);

  useLayoutEffect(() => {
    if (state.stage !== "done" || state.mode === "test") return;
    if (state.mode === "daily" && state.date === warsawDate()) {
      setStreak(settleStreak(state.date, state.puzzleId, isWin(state)));
    }
    setHistory(
      rememberDay({
        date: state.date,
        puzzleNumber: state.puzzleNumber,
        won: isWin(state),
        score: scoreGame(state).total,
        rows: resultRows(state),
      }),
    );
  }, [state]);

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
