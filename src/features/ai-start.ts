import { useLive, write } from "@/db/client";
import { kvDelete, kvGet, kvSet } from "@/db/kv";

const KEY = "aiMissed";
/** The store was silent in the first run: Home offers AI once more. */
export const missAi = (): void => write(() => kvSet(KEY, "1"));
export const closeMissed = (): void => write(() => kvDelete(KEY));
export const useMissed = (): boolean => useLive(() => kvGet(KEY) !== null);
