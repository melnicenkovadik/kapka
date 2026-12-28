import { useCallback } from "react";
import { View } from "react-native";
import { useLive, write } from "@/db/client";
import { kvSet } from "@/db/kv";
import { useI18n } from "@/i18n";
import { planAction, type Offer } from "@/lib/actions";
import { runActions } from "@/services/actions";
import { bringOfferBack, dropOffer, freshOffers } from "@/services/pipeline";
import { tap } from "@/services/plans";
import { List, Mini, Row, Section } from "@/ui/kit";
import { SwipeRow } from "@/ui/swipe-row";
import { toast } from "@/ui/toast";

/** Plans of a note that nobody was sure of. They wait here for "Add" or for a swipe. */
export const OfferRows = ({ noteId, now }: { noteId: string; now: number }) => {
  const { t, planTime } = useI18n();
  const offers = useLive(useCallback(() => freshOffers(noteId, now), [noteId, now]));
  if (offers.length === 0) return null;
  const add = (offer: Offer) => () => { tap(); runActions([planAction(noteId, offer)]); write(() => kvSet("offersKnown", "1")); };
  const drop = (offer: Offer) => () => { dropOffer(noteId, offer); toast(t(offer.kind === "event" ? "eventDeleted" : "reminderDeleted"), t("undo"), () => bringOfferBack(noteId, offer)); };
  return (
    <View>
      <Section title={t("offersTitle", { n: offers.length })} />
      <List>
        {offers.map((offer) => (
          <SwipeRow key={`${offer.title} ${offer.dueAt}`} left={[]} right={[{ icon: "trash", label: t("delete"), color: "danger", run: drop(offer) }]}>
            <Row wrap hasButtons icon={offer.kind === "event" ? "calendar" : "bell"} title={offer.title} trail={<Mini solid title={t("add")} onPress={add(offer)} />}
              sub={[offer.dueAt === null ? t("noDate") : planTime(offer.dueAt, offer.allDay), ...(offer.repeat === null ? [] : [t(`repeat_${offer.repeat}`)])].join(", ")} />
          </SwipeRow>
        ))}
      </List>
    </View>
  );
};
