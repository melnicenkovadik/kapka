import { findNoteId } from "@/db/notes";

/** Links from outside: widgets, quick actions, the share sheet. */
export const redirectSystemPath = ({ path }: { path: string; initial: boolean }): string => {
  const route = path.replace(/^kapka:\/\/\/?/, "").replace(/^\//, "");
  if (route.includes("expo-sharing")) return "/shared";
  if (/^planner\/today/.test(route)) return `/planner?stamp=${Date.now()}`;
  // Apple Reminders shows the link as it is, so it carries only the start of the id.
  const short = /^note\/([^/?]{8})$/.exec(route)?.[1];
  if (short !== undefined) return `/note/${findNoteId(short) ?? short}`;
  return route === path ? path : `/${route}`;
};
