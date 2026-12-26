/** Words that hold a phrase together. Under the marker they only hide the ones that matter. */
const SMALL = new Set(("в у на з із зі до від для про по за під над при без і й та а або чи що як не це с со из к ко от о об обо и или что не это " +
  "the a an of in on at to for from with by and or is it my i di del della il la lo le gli un una e in con per da el los las de y en por para der die das den dem ein eine und im am zu mit von für du des et les au aux dans sur pour avec").split(" "));
const escape = (word: string): string => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * What of a query goes under the marker, or null. It has one group, so `split` keeps the marked parts.
 * WHY only from the beginning of a word: the search looks there too, and to "buy in the shop" every single letter of "in" was yellow all over the text.
 */
export const marksOf = (query: string): RegExp | null => {
  const words = query.match(/[\p{L}\p{N}]+/gu) ?? [];
  const telling = words.filter((word) => !SMALL.has(word.toLowerCase()) && !/^\p{L}$/u.test(word));
  return telling.length === 0 ? null : new RegExp(`(?<![\\p{L}\\p{N}])(${telling.map(escape).join("|")})`, "giu");
};
