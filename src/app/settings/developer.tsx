import { Redirect } from "expo-router";
import type { ComponentType } from "react";

// WHY the condition stands here in full: the bundler cuts the branch out only when it sees constants. A build for people has no such page, see src/qa/README.md.
const Page: ComponentType = __DEV__ || process.env.EXPO_PUBLIC_QA === "1"
  ? (require("@/qa/developer") as typeof import("@/qa/developer")).DeveloperOnly
  : () => <Redirect href="/settings" />;
export default Page;
