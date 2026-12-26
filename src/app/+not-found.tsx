import { router } from "expo-router";
import { useI18n } from "@/i18n";
import { Empty, Screen } from "@/ui/kit";

export default function NotFound() {
  const { t } = useI18n();
  return <Screen style={{ justifyContent: "center" }}><Empty title={t("pageGone")} action={t("goHome")} onAction={() => router.replace("/")} /></Screen>;
}
