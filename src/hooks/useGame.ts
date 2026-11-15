import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import {
  advance,
  createGame,
  guessGmina,
  guessPowiat,
  guessVoivodeship,
  isWin,
  loadDailyGame,
  resultRows,
  scoreGame,
  type GameState,
} from "../lib/game";
import { loadHistory, loadStreak, rememberDay, saveDaily, settleStreak, type HistoryEntry, type Streak } from "../lib/storage";

export function useGame(mode: "daily" | "test", puzzleId?: string) {
  const [state, setState] = useState<GameState>(() => (mode === "daily" ? loadDailyGame() : createGame("test", puzzleId)));
  const [streak, setStreak] = useState<Streak>(() => loadStreak());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());

  useEffect(() => {
    if (state.mode === "daily") saveDaily(state);
  }, [state]);

  useLayoutEffect(() => {
    if (state.stage !== "done" || state.mode !== "daily") return;
    const nextStreak = settleStreak(state.date, state.puzzleId, isWin(state));
    const nextHistory = rememberDay({
      date: state.date,
      puzzleNumber: state.puzzleNumber,
      won: isWin(state),
      score: scoreGame(state).total,
      rows: resultRows(state),
    });
    setStreak(nextStreak);
    setHistory(nextHistory);
  }, [state]);

  return {
    state,
    streak,
    history,
    guessVoivodeship: (id: string) => setState((current) => guessVoivodeship(current, id)),
    guessPowiat: (id: string) => setState((current) => guessPowiat(current, id)),
    guessGmina: (name: string) => setState((current) => guessGmina(current, name)),
    advance: useCallback(() => setState((current) => advance(current)), []),
  };
}
