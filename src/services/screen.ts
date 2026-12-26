import { AppState } from "react-native";

/** How many times the app went to the background: work that was broken by it says nothing about the engine. */
let leaves = 0;
AppState.addEventListener("change", (state) => { if (state === "background") leaves += 1; });
export const countLeaves = (): number => leaves;

export const isOnScreen = (): boolean => AppState.currentState !== "background";
export const onScreen = (): Promise<void> => new Promise((resolve) => {
  if (isOnScreen()) return resolve();
  const watcher = AppState.addEventListener("change", (state) => { if (state !== "background") { watcher.remove(); resolve(); } });
});
