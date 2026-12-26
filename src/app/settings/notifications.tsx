import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { updateSettings, useSettings } from "@/db/settings";
import { openSettings } from "@/features/pictures";
import { SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { askNotifications, notificationsAllowed, sendTestNotification } from "@/services/notifications";
import { Banner, Button, Chip, Chips, List, Row, Section } from "@/ui/kit";
import { toast } from "@/ui/toast";

const HOURS = [7, 8, 9, 10, 12];

export default function NotificationSettings() {
  const { t, time } = useI18n();
  const { notifications, morningDigest, allDayHour } = useSettings();
  const [isAllowed, setAllowed] = useState<boolean | null>(null);
  const check = useCallback(() => { notificationsAllowed().then(setAllowed, (error: unknown) => console.warn("notifications", error)); }, []);
  useEffect(() => {
    check();
    const subscription = AppState.addEventListener("change", check);
    return () => subscription.remove();
  }, [check]);
  const allow = async (): Promise<boolean> => {
    const { granted, canAskAgain } = await askNotifications();
    setAllowed(granted);
    if (!granted && !canAskAgain) openSettings(t("notificationsOff"), t("notificationsOffText"));
    // Asking changes nothing in the database, so give the schedule a push.
    if (granted) updateSettings({ notifications: true });
    return granted;
  };
  const flip = async () => {
    if (notifications && isAllowed === true) updateSettings({ notifications: false });
    else if (await allow()) updateSettings({ notifications: true });
  };
  const test = async () => {
    if (isAllowed !== true && !(await allow())) return;
    await sendTestNotification();
    toast(t("testSent"));
  };
  const isOn = notifications && isAllowed === true;
  const report = (error: unknown) => { console.warn("notifications", error); toast(t("failed")); };
  return (
    <SettingsPage title={t("notifications")}>
      {isAllowed === false && notifications ? <Banner icon="alert" title={t("notificationsOff")} text={t("notificationsWhy")} action={t("allow")} onAction={() => { allow().catch(report); }} /> : null}
      <List>
        <Row icon="bell" title={t("remindMe")} isOn={isOn} onPress={() => { flip().catch(report); }} />
        <Row icon="home" title={t("digest")} isOn={morningDigest && isOn} disabled={!isOn} onPress={() => updateSettings({ morningDigest: !morningDigest })} />
      </List>
      <Section title={t("allDayTime")} />
      <Chips>{HOURS.map((hour) => <Chip key={hour} title={time(new Date().setHours(hour, 0, 0, 0))} isOn={hour === allDayHour} onPress={() => updateSettings({ allDayHour: hour })} />)}</Chips>
      <Button slim kind="ghost" title={t("testNotification")} onPress={() => { test().catch(report); }} style={{ margin: 16 }} />
    </SettingsPage>
  );
}
