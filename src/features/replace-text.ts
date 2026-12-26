import { swapBody } from "@/db/notes";
import { i18n } from "@/i18n";
import { toast } from "@/ui/toast";

/** Puts another text into a note, with Undo. What the person has written since is never thrown away, by either of the two. */
export const replaceText = (id: string, was: string, now: string, title: string): void => {
  const { t } = i18n();
  if (!swapBody(id, was, now)) return toast(t("textMoved"));
  toast(title, t("undo"), () => { if (!swapBody(id, now, was)) toast(t("laterKept")); });
};
