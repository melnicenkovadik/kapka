import type { Lang } from "@/i18n";
import { API_URL } from "@/services/api";

/** TODO[SITE]: the other five languages when the site has them, SPEC 24.22. */
export const legalUrl = (page: "privacy" | "terms" | "support", lang: Lang): string => `${API_URL}/${lang === "uk" ? "uk" : "en"}/${page}`;
/** The app is under the GPL: whoever has it must be able to find its source. */
export const SOURCE_URL = "https://github.com/melnicenkovadik/kapka";
