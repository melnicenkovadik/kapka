import { useEffect, useState } from "react";
import { AppState } from "react-native";

/** The current minute. Moves on by itself and right after the app comes back to the front. */
export const useNow = (): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 30_000);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") update(); });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);
  return now;
};
