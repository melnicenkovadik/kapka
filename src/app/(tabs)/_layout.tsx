import { Tabs } from "expo-router/js-tabs";
import { TabBar } from "@/features/bars";

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="planner" />
      <Tabs.Screen name="folders" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}
