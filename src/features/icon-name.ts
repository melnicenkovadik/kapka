import icons from "@/assets/app-icons.json";
import { nameIn, type Lang, type NameKey } from "@/i18n/langs";

/** WHY the key: the list of icons is a file, and its ids are plain strings for TypeScript. */
export const iconName = (id: string, lang: Lang): string => { const icon = icons.find((item) => item.id === id); return icon === undefined ? "" : nameIn(lang, icon.name, `icon_${id}` as NameKey); };
