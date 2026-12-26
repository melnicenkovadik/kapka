import { useState } from "react";
import { useLive } from "@/db/client";
import { updateSettings, useSettings } from "@/db/settings";
import { connectCalendar, connectReminders } from "@/features/connect";
import { openSettings } from "@/features/pictures";
import { Options, SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { removeAppleList } from "@/services/apple-reminders";
import { removeCalendar } from "@/services/calendar";
import { syncNow, syncProblem } from "@/services/sync";
import { Banner, List, Note, Row, Section } from "@/ui/kit";
import { toast } from "@/ui/toast";

const calendarProblem = () => syncProblem("calendar");
const remindersProblem = () => syncProblem("appleReminders");

export default function CalendarSettings() {
  const { t } = useI18n();
  const { calendarSync, remindersSync, whoRings } = useSettings();
  const calendar = useLive(calendarProblem);
  const reminders = useLive(remindersProblem);
  const [isBusy, setBusy] = useState(false);
  const flipCalendar = async () => {
    if (calendarSync) {
      updateSettings({ calendarSync: false });
      // A copying that is under way would put everything back.
      await syncNow();
      toast(t((await removeCalendar()) ? "calendarRemoved" : "ownEntriesStay"));
      return;
    }
    if (!(await connectCalendar())) openSettings(t("noCalendar"), t("noCalendarText"));
  };
  const flipReminders = async () => {
    if (remindersSync) {
      updateSettings({ remindersSync: false });
      await syncNow();
      toast(t((await removeAppleList()) ? "remindersRemoved" : "ownEntriesStay"));
      return;
    }
    if (!(await connectReminders())) openSettings(t("noReminders"), t("noRemindersText"));
  };
  const press = (flip: () => Promise<void>) => () => {
    setBusy(true);
    flip().catch((error: unknown) => { console.warn("calendar", error); toast(t("failed")); }).finally(() => setBusy(false));
  };
  const retry = () => void syncNow();
  return (
    <SettingsPage title={t("calendarAndReminders")}>
      {calendarSync && calendar !== null ? <Banner icon="alert" title={t("calendarProblem")} text={calendar} action={t("retry")} onAction={retry} /> : null}
      {remindersSync && reminders !== null ? <Banner icon="alert" title={t("remindersProblem")} text={reminders} action={t("retry")} onAction={retry} /> : null}
      <Section title={t("appleCalendar")} />
      <List><Row icon="calendar" title={t("calendarSync")} isOn={calendarSync} disabled={isBusy} onPress={press(flipCalendar)} /></List>
      <Section title={t("appleReminders")} />
      <List><Row icon="check" title={t("remindersSync")} isOn={remindersSync} disabled={isBusy} onPress={press(flipReminders)} /></List>
      <Note>{t("remindersHint")}</Note>
      {remindersSync ? (
        <>
          <Section title={t("whoRings")} />
          <Options value={whoRings} onChange={(value) => updateSettings({ whoRings: value })} options={[
            { value: "kapka", title: t("whoRings_kapka") }, { value: "apple", title: t("whoRings_apple") },
          ]} />
        </>
      ) : null}
    </SettingsPage>
  );
}
