import { useSettings } from "@/db/settings";

/** Until the person names the slime, it is called Kapka. */
export const useSlimeName = (): string => useSettings().slimeName ?? "Kapka";
