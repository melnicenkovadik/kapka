import { View } from "react-native";
import { useLive } from "@/db/client";
import { listFolders } from "@/db/folders";
import { countNotes, countOpen } from "@/db/notes";
import { useI18n } from "@/i18n";
import { canSuggest, startSuggest, useSuggest } from "@/services/suggest";
import { useLastTidy, useTidy } from "@/services/tidy";
import { Chip, Chips } from "@/ui/kit";
import { showProblem } from "@/ui/toast";
import { openTidy } from "./pro";
import { SuggestBanner } from "./suggest-banner";
import { TidyBanner } from "./tidy-banner";

/** Fewer notes do not show what other folders a person needs. The first folders are asked for from the second note. */
const SUGGEST_FROM = { some: 5, none: 2 };

/** "Sort 3 notes", then how far it is and what it came to. WHY from the first note: the button used to wait for five, and three notes without a folder looked as if nothing could sort them. */
export const Sorting = () => {
  const { t } = useI18n();
  const hasFolders = useLive(listFolders).length > 0;
  const total = useLive(countNotes);
  const isAble = useLive(canSuggest);
  const [last, tidy, suggested] = [useLastTidy(), useTidy(), useSuggest()];
  const waiting = useLive(() => countOpen());
  // What the last sorting came to stays until it is closed, and must not hide the button from notes written since.
  const hasNew = useLive(() => last === null || countOpen(last.at) > 0);
  const isSuggesting = isAble && total >= SUGGEST_FROM[hasFolders ? "some" : "none"];
  // With a key only "Suggest folders" makes new ones, so without any folder there is nothing to sort into.
  const isSorting = waiting > 0 && (hasFolders || !isAble);
  return (
    <>
      {suggested === null ? <TidyBanner /> : <SuggestBanner />}
      {tidy !== null || !hasNew || suggested !== null || (!isSorting && !isSuggesting) ? null : (
        <View style={{ paddingBottom: 14 }}>
          <Chips wrap>
            {isSorting ? <Chip icon="broom" title={t("sortNotes", { n: waiting })} onPress={openTidy} /> : null}
            {isSuggesting ? <Chip icon="folder" title={t("suggestFolders")} onPress={() => { startSuggest().catch(showProblem); }} /> : null}
          </Chips>
        </View>
      )}
    </>
  );
};
