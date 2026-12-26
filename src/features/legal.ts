import type { Lang } from "@/i18n";
import { API_URL } from "@/services/api";

/** TODO[SITE]: the other five languages when the site has them, SPEC 24.22. */
export const legalUrl = (page: "privacy" | "terms" | "support", lang: Lang): string => `${API_URL}/${lang === "uk" ? "uk" : "en"}/${page}`;
